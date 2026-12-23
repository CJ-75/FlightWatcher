import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Pressable,
  ScrollView,
} from 'react-native'
import {
  useFocusEffect,
  useNavigation,
  useScrollToTop,
} from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Airport, DealOccasionChip, TravelDeal } from '@waypop/shared'
import {
  airportSelectionLabel,
  applyDealOccasionCountsFromWall,
  DEAL_INSPIRE_HIDDEN,
  DEAL_INSPIRE_SEED,
  dealStartStillUpcoming,
  dedupeDealsByHotelTitle,
  defaultAirportCodesForCity,
  encodeAirportCodes,
  findCityGroupByCodes,
  groupAirportsByCity,
  mergeDealOccasionChips,
  parseAirportCodes,
  sanitizeDepartureAirports,
} from '@waypop/shared'
import { useI18n } from '../context/I18nContext'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { peekCachedAirports, subscribeAirports } from '../lib/airportsCache'
import { apiBase, getApi } from '../lib/client'
import {
  prefetchDealDetail,
  rememberDealPreview,
  rememberDealPreviews,
} from '../lib/dealDetailCache'
import { useAuth } from '../context/AuthContext'
import { DealCard } from '../components/DealCard'
import { OccasionIcon } from '../components/OccasionIcon'
import { CityAirportPicker } from '../components/CityAirportPicker'
import { GuestAuthLanding } from '../components/GuestAuthLanding'
import { PassengerStepper } from '../components/PassengerStepper'
import { useLikedDeals } from '../hooks/useLikedDeals'
import { ScreenBackground } from '../components/ScreenBackground'
import { FwKicker } from '../components/FwKicker'
import { tabScreenHeaderStyles } from '../components/TabScreenHeader'
import type { RootStackParamList } from '../navigation/types'
import { colors, fonts, radius, shadow, spacing } from '../theme'

const STALE_MS = 90_000
const ORIGIN_LS_KEY = 'fw_deals_origin'
const DEALS_CACHE_KEY = 'fw_deals_wall_v1'
const OCCASIONS_CACHE_KEY = 'fw_deals_occasions_v1'
const DEALS_PAGE = 36
const DEALS_MAX = 96
type DurationTab = 'weekend' | 'short' | 'week'

type DealsListItem =
  | { kind: 'deal'; deal: TravelDeal }
  | { kind: 'filler_header' }
  | { kind: 'skeleton'; id: string }

/** Instant remount paint (hub tab switch). */
let dealsMemoryCache: TravelDeal[] | null = null
let occasionsMemoryCache: DealOccasionChip[] | null = null

function chipsHaveCounts(chips: DealOccasionChip[]): boolean {
  return chips.some((c) => typeof c.count === 'number' && c.count > 0)
}

function initialOccasionChips(): DealOccasionChip[] {
  if (occasionsMemoryCache && chipsHaveCounts(occasionsMemoryCache)) {
    return occasionsMemoryCache
  }
  if (dealsMemoryCache?.length) {
    const fromWall = applyDealOccasionCountsFromWall(
      [...DEAL_INSPIRE_SEED],
      dealsMemoryCache,
    )
    if (chipsHaveCounts(fromWall)) {
      occasionsMemoryCache = fromWall
      return fromWall
    }
  }
  return [...DEAL_INSPIRE_SEED]
}

function persistOccasionChips(chips: DealOccasionChip[]) {
  if (!chipsHaveCounts(chips)) return
  occasionsMemoryCache = chips
  void AsyncStorage.setItem(OCCASIONS_CACHE_KEY, JSON.stringify(chips)).catch(
    () => undefined,
  )
}

export function DealsScreen({
  embedded = false,
  listRef: listRefProp,
}: {
  embedded?: boolean
  /** Ref externe (hub Explorer) pour scroll-to-top onglet. */
  listRef?: React.RefObject<FlatList<DealsListItem> | null>
}) {
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>()
  const { viewUser, signInWithGoogle } = useAuth()
  const { t } = useI18n()
  const [loginLoading, setLoginLoading] = useState(false)
  const { isLiked, toggleLike, refresh: refreshLikes } = useLikedDeals()
  const [deals, setDeals] = useState<TravelDeal[]>(() => dealsMemoryCache ?? [])
  const [loading, setLoading] = useState(() => !dealsMemoryCache?.length)
  const [loadingMore, setLoadingMore] = useState(false)
  const [fetchLimit, setFetchLimit] = useState(DEALS_PAGE)
  const [hasMore, setHasMore] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Affiner = départ (+ voyageurs). Arrivée = job Recherche. */
  const [origin, setOrigin] = useState('')
  const [adults, setAdults] = useState(2)
  const [queryOrigin, setQueryOrigin] = useState('')
  const [queryAdults, setQueryAdults] = useState(2)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [durationTab, setDurationTab] = useState<DurationTab>('weekend')
  const [occasion, setOccasion] = useState<string | null>(null)
  const [occasionChips, setOccasionChips] = useState<DealOccasionChip[]>(
    initialOccasionChips,
  )
  const [occasionCountsPending, setOccasionCountsPending] = useState(
    () => !chipsHaveCounts(initialOccasionChips()),
  )
  const occasionChipsRef = useRef(occasionChips)
  occasionChipsRef.current = occasionChips
  const [sort, setSort] = useState<'recommended' | 'price_asc' | 'price_desc'>('recommended')
  const [airports, setAirports] = useState<Airport[]>(() => peekCachedAirports())
  const [uiEnabled, setUiEnabled] = useState(true)
  const [readonlyBanner, setReadonlyBanner] = useState(false)
  /** Wait for Paris/stored origin before first /api/deals (avoid empty→Paris double fetch). */
  const [originReady, setOriginReady] = useState(false)
  const configLoadedRef = useRef(false)
  const lastFetchAtRef = useRef(0)
  const localListRef = useRef<FlatList<DealsListItem>>(null)
  const listRef = listRefProp ?? localListRef
  // Hub Explorer gère le scroll-to-top quand embedded
  useScrollToTop(
    useRef({
      scrollToTop: () => {
        if (embedded) return
        listRef.current?.scrollToOffset({ offset: 0, animated: true })
      },
    }),
  )
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const originHydratedRef = useRef(false)
  const dealsRef = useRef(deals)
  dealsRef.current = deals

  const setOriginPersist = useCallback((value: string) => {
    setOrigin(value)
    void AsyncStorage.setItem(ORIGIN_LS_KEY, value || '').catch(() => undefined)
  }, [])

  useEffect(() => subscribeAirports(setAirports), [])

  // Disk cache → paint deals + chip counts before network when memory was cold
  useEffect(() => {
    let cancelled = false
    if (!dealsMemoryCache?.length) {
      void AsyncStorage.getItem(DEALS_CACHE_KEY)
        .then((raw) => {
          if (cancelled || !raw) return
          const parsed = JSON.parse(raw) as TravelDeal[]
          if (!Array.isArray(parsed) || !parsed.length) return
          if (dealsRef.current.length) return
          dealsMemoryCache = parsed
          rememberDealPreviews(parsed)
          setDeals(parsed)
          setLoading(false)
          // Counts from cached wall — instant chips, no skeleton.
          setOccasionChips((prev) => {
            const next = applyDealOccasionCountsFromWall(
              prev.length ? prev : [...DEAL_INSPIRE_SEED],
              parsed,
            )
            if (chipsHaveCounts(next)) {
              persistOccasionChips(next)
              setOccasionCountsPending(false)
            }
            return next
          })
        })
        .catch(() => undefined)
    }
    if (!occasionsMemoryCache || !chipsHaveCounts(occasionsMemoryCache)) {
      void AsyncStorage.getItem(OCCASIONS_CACHE_KEY)
        .then((raw) => {
          if (cancelled || !raw) return
          if (chipsHaveCounts(occasionChipsRef.current)) return
          const parsed = JSON.parse(raw) as DealOccasionChip[]
          if (!Array.isArray(parsed) || !chipsHaveCounts(parsed)) return
          occasionsMemoryCache = parsed
          setOccasionChips(parsed)
          setOccasionCountsPending(false)
        })
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (originHydratedRef.current || !airports.length) return
    originHydratedRef.current = true
    const groups = groupAirportsByCity(airports)
    const encodeCityDefaults = (group: { airports: { code: string }[] }) =>
      encodeAirportCodes(
        defaultAirportCodesForCity(group.airports.map((a) => a.code)),
      )
    const expandToCity = (encoded: string) => {
      const codes = parseAirportCodes(encoded)
      if (!codes.length) return encoded
      const group = findCityGroupByCodes(groups, codes)
      if (!group || group.airports.length <= 1) return encoded
      return encodeCityDefaults(group) || encoded
    }
    void (async () => {
      try {
        const stored = sanitizeDepartureAirports(
          ((await AsyncStorage.getItem(ORIGIN_LS_KEY)) || '').trim(),
        )
        if (stored) {
          const expanded = expandToCity(stored)
          setOrigin(expanded)
          setQueryOrigin(expanded)
          if (expanded !== stored) {
            void AsyncStorage.setItem(ORIGIN_LS_KEY, expanded).catch(() => undefined)
          }
          setOriginReady(true)
          return
        }
      } catch {
        /* ignore */
      }
      const paris = groups.find((g) => g.city.toLowerCase() === 'paris')
      if (paris) {
        const encoded = encodeCityDefaults(paris)
        if (encoded) {
          setOrigin(encoded)
          setQueryOrigin(encoded)
          void AsyncStorage.setItem(ORIGIN_LS_KEY, encoded).catch(() => undefined)
        }
      }
      setOriginReady(true)
    })()
  }, [airports])

  useEffect(() => {
    // Config once (not on every deals load)
    void fetch(`${apiBase}/api/config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!cfg) return
        configLoadedRef.current = true
        setUiEnabled(cfg?.ui_enabled !== false)
        setReadonlyBanner(
          Boolean(cfg?.prod_readonly) || cfg?.booking_enabled === false,
        )
      })
      .catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, [])

  const applyAffiner = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    setQueryOrigin(origin)
    setQueryAdults(adults)
    setFiltersOpen(false)
  }, [origin, adults])

  const loadOccasions = useCallback(
    async (opts?: { silent?: boolean }) => {
      // Never flash skeletons if we already show numbers (cache / wall).
      const already = chipsHaveCounts(occasionChipsRef.current)
      if (!opts?.silent && !already) setOccasionCountsPending(true)
      try {
        const res = await getApi().getDealOccasions({
          origin: queryOrigin || undefined,
          adults: queryAdults,
          duration: durationTab,
        })
        const seen = new Set<string>()
        const all: DealOccasionChip[] = []
        for (const c of [...(res?.main || []), ...(res?.more || [])]) {
          if (!c?.slug || seen.has(c.slug) || DEAL_INSPIRE_HIDDEN.has(c.slug))
            continue
          if (typeof c.count === 'number' && c.count <= 0) continue
          seen.add(c.slug)
          all.push(c)
        }
        const ordered = applyDealOccasionCountsFromWall(
          mergeDealOccasionChips(all),
          dealsRef.current,
        )
        setOccasionChips(ordered)
        persistOccasionChips(ordered)
        setOccasion((prev) => {
          if (!prev) return null
          return ordered.some((c) => c.slug === prev) ? prev : null
        })
      } catch {
        // Keep seed chips — fill counts from the wall when possible.
        setOccasionChips((prev) => {
          const next = applyDealOccasionCountsFromWall(
            prev.length ? prev : [...DEAL_INSPIRE_SEED],
            dealsRef.current,
          )
          persistOccasionChips(next)
          return next
        })
      } finally {
        setOccasionCountsPending(false)
      }
    },
    [queryOrigin, queryAdults, durationTab],
  )

  const load = useCallback(
    async (opts?: {
      refresh?: boolean
      force?: boolean
      more?: boolean
      limit?: number
    }) => {
      const isRefresh = Boolean(opts?.refresh)
      const force = Boolean(opts?.force)
      const more = Boolean(opts?.more)
      const limit = Math.min(
        Math.max(opts?.limit ?? DEALS_PAGE, DEALS_PAGE),
        DEALS_MAX,
      )
      if (!force && !isRefresh && !more && lastFetchAtRef.current > 0) {
        const age = Date.now() - lastFetchAtRef.current
        if (age < STALE_MS) return
      }
      if (more) setLoadingMore(true)
      else if (isRefresh) setRefreshing(true)
      else if (dealsRef.current.length === 0) setLoading(true)
      setError(null)
      try {
        if (uiEnabled === false) {
          setDeals([])
          setHasMore(false)
          return
        }
        if (!more) void refreshLikes()
        const list = await getApi().getDeals({
          origin: queryOrigin || undefined,
          adults: queryAdults,
          occasion: occasion || undefined,
          duration: durationTab,
          limit,
        })
        const raw = Array.isArray(list) ? list : []
        const withHotelPhoto = raw.filter((d) => {
          if (!d.hotel?.photo && !(d.image_url && String(d.image_url).trim()))
            return false
          return dealStartStillUpcoming(d)
        })
        setDeals(withHotelPhoto)
        dealsMemoryCache = withHotelPhoto
        rememberDealPreviews(withHotelPhoto)
        // Instant counts from the wall — don't wait for /occasions.
        if (!more) {
          setOccasionChips((prev) => {
            const next = applyDealOccasionCountsFromWall(prev, withHotelPhoto)
            if (chipsHaveCounts(next)) {
              persistOccasionChips(next)
              setOccasionCountsPending(false)
            }
            return next
          })
        }
        void AsyncStorage.setItem(
          DEALS_CACHE_KEY,
          JSON.stringify(withHotelPhoto.slice(0, 48)),
        ).catch(() => undefined)
        setFetchLimit(limit)
        setHasMore(raw.length >= limit && limit < DEALS_MAX)
        lastFetchAtRef.current = Date.now()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Impossible de charger les deals')
        if (!more && dealsRef.current.length === 0) {
          setDeals([])
          setHasMore(false)
        }
      } finally {
        setLoading(false)
        setRefreshing(false)
        setLoadingMore(false)
      }
    },
    [refreshLikes, queryOrigin, queryAdults, occasion, durationTab, uiEnabled],
  )

  // Wall + chips in parallel as soon as origin is ready.
  useEffect(() => {
    if (!originReady) return
    setFetchLimit(DEALS_PAGE)
    setHasMore(false)
    let cancelled = false
    const timer = setTimeout(() => {
      if (cancelled) return
      void load({ force: true, limit: DEALS_PAGE })
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- query* + occasion + duration
  }, [originReady, queryOrigin, queryAdults, occasion, durationTab])

  // Occasions independent of chip selection — silent when counts already painted.
  useEffect(() => {
    if (!originReady) return
    let cancelled = false
    const silent = chipsHaveCounts(occasionChipsRef.current)
    const timer = setTimeout(() => {
      if (!cancelled) void loadOccasions({ silent })
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [originReady, queryOrigin, queryAdults, durationTab, loadOccasions])

  const loadMore = useCallback(() => {
    if (loadingMore || loading || !hasMore) return
    const next = Math.min(fetchLimit + DEALS_PAGE, DEALS_MAX)
    if (next <= fetchLimit) return
    void load({ force: true, more: true, limit: next })
  }, [loadingMore, loading, hasMore, fetchLimit, load])

  // Tab focus → refetch only if stale (skip first mount: filter effect owns it)
  useFocusEffect(
    useCallback(() => {
      if (lastFetchAtRef.current === 0) return
      void load()
    }, [load]),
  )

  const originCityLabel = useMemo(() => {
    if (!origin) return ''
    const groups = groupAirportsByCity(airports)
    const full = airportSelectionLabel(origin, groups)
    return (full.split(' · ')[0] || full || origin.split(',')[0] || '').trim()
  }, [origin, airports])

  const filterSummary = (() => {
    const parts: string[] = []
    if (originCityLabel) parts.push(`de ${originCityLabel}`)
    if (adults !== 2) parts.push(`${adults} ad.`)
    return parts.join(' · ')
  })()

  const hasWallFilter = Boolean(queryOrigin)
  // Duration applied server-side (≥30 floor) — do not re-strip here
  const matchedDeals = useMemo(() => {
    let list = deals
    if (hasWallFilter) {
      list = list.filter((d) => {
        if (queryOrigin && d.flags?.match_origin === false) return false
        return true
      })
    }
    return list
  }, [deals, queryOrigin, hasWallFilter])
  const matchedGrid = useMemo(() => {
    const sorted =
      sort === 'recommended'
        ? matchedDeals
        : [...matchedDeals].sort((a, b) => {
            const dir = sort === 'price_asc' ? 1 : -1
            return dir * ((a.price_per_person || 0) - (b.price_per_person || 0))
          })
    return dedupeDealsByHotelTitle(sorted)
  }, [sort, matchedDeals])
  const fillerDeals = useMemo(() => {
    if (!hasWallFilter) return []
    const raw = deals.filter((d) => {
      if (queryOrigin && d.flags?.match_origin === false) return true
      return false
    })
    const occupied = new Set<string>()
    dedupeDealsByHotelTitle(matchedGrid, occupied)
    return dedupeDealsByHotelTitle(raw, occupied)
  }, [deals, queryOrigin, hasWallFilter, matchedGrid])

  const originSoftFallback =
    Boolean(queryOrigin) && matchedGrid.length === 0 && deals.length > 0
  const gridDeals = originSoftFallback ? fillerDeals : matchedGrid
  const secondaryFillers = originSoftFallback ? [] : fillerDeals

  const showSkeleton =
    (loading || !originReady) && deals.length === 0 && !error && !refreshing

  const listData: DealsListItem[] = showSkeleton
    ? Array.from({ length: 4 }, (_, i) => ({
        kind: 'skeleton' as const,
        id: `sk-${i}`,
      }))
    : originSoftFallback
      ? [
          { kind: 'filler_header' as const },
          ...gridDeals.map((d) => ({ kind: 'deal' as const, deal: d })),
        ]
      : secondaryFillers.length > 0
        ? [
            ...gridDeals.map((d) => ({ kind: 'deal' as const, deal: d })),
            { kind: 'filler_header' as const },
            ...secondaryFillers.map((d) => ({ kind: 'deal' as const, deal: d })),
          ]
        : gridDeals.map((d) => ({ kind: 'deal' as const, deal: d }))

  if (!viewUser) {
    return (
      <GuestAuthLanding
        insetsTop={insets.top}
        insetsBottom={insets.bottom}
        kicker={t('deals.kicker').toUpperCase()}
        title={t('deals.guest.title')}
        lead={t('deals.guest.lead')}
        steps={[
          { title: t('deals.guest.step1'), detail: t('deals.guest.step1.detail') },
          { title: t('deals.guest.step2'), detail: t('deals.guest.step2.detail') },
          { title: t('deals.guest.step3'), detail: t('deals.guest.step3.detail') },
        ]}
        ctaLabel={t('deals.guest.cta')}
        hint={t('deals.guest.hint')}
        loginLoading={loginLoading}
        onLogin={() => {
          void (async () => {
            setLoginLoading(true)
            const { error } = await signInWithGoogle()
            if (error && __DEV__) console.warn('[auth] signIn', error.message)
            setLoginLoading(false)
          })()
        }}
      />
    )
  }

  return (
    <View style={[styles.root, embedded && styles.rootEmbedded]}>
      {!embedded ? <ScreenBackground /> : null}

      <FlatList
          ref={listRef}
          data={listData}
          keyExtractor={(item, i) => {
            if (item.kind === 'skeleton') return item.id
            if (item.kind === 'filler_header') return 'filler-header'
            return item.deal.id || String(i)
          }}
          keyboardShouldPersistTaps="handled"
          style={embedded ? styles.listTransparent : undefined}
          contentContainerStyle={{
            paddingHorizontal: embedded ? 0 : spacing.xl,
            paddingTop: embedded ? 8 : insets.top + 12,
            paddingBottom: insets.bottom + 100,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load({ refresh: true, force: true })}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={styles.header}>
              {!embedded ? (
                <>
                  <FwKicker>{t('deals.kicker').toUpperCase()}</FwKicker>
                  <Text style={styles.title}>{t('deals.titleSell')}</Text>
                  <Text style={styles.subtitle}>{t('deals.subtitleSell')}</Text>
                </>
              ) : null}
              {!uiEnabled ? (
                <Text style={styles.subtitle}>
                  {t('deals.disabledCalibration')}
                </Text>
              ) : null}
              {readonlyBanner && uiEnabled ? (
                <Text style={[styles.subtitle, { color: colors.primary }]}>
                  {t('deals.readonlyShort')}
                </Text>
              ) : null}

              <View style={styles.chipRow}>
                {(
                  [
                    ['weekend', t('deals.durationWeekend')],
                    ['short', t('deals.durationShort')],
                    ['week', t('deals.durationWeek')],
                  ] as const
                ).map(([id, label]) => (
                  <Pressable
                    key={id}
                    onPress={() => setDurationTab(id)}
                    android_ripple={{ color: colors.primaryMuted }}
                    style={({ pressed }) => [
                      styles.chip,
                      durationTab === id && styles.chipActive,
                      pressed && durationTab !== id && styles.chipPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        durationTab === id && styles.chipTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.occasionBlock}>
                <View style={styles.occasionHeader}>
                  <View>
                    <Text style={styles.occasionKicker}>
                      {t('deals.occasionsKicker').toUpperCase()}
                    </Text>
                    <Text style={styles.occasionTitle}>
                      {t('deals.occasionsTitle')}
                    </Text>
                  </View>
                  {occasion ? (
                    <Pressable onPress={() => setOccasion(null)} hitSlop={8}>
                      <Text style={styles.occasionClear}>
                        {t('deals.occasionsClear')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.occasionRail}
                >
                  {occasionChips.map((f) => {
                    const on = occasion === f.slug
                    const count = f.count
                    const hasCount = typeof count === 'number' && count > 0
                    return (
                      <Pressable
                        key={f.slug}
                        onPress={() =>
                          setOccasion((prev) => (prev === f.slug ? null : f.slug))
                        }
                        android_ripple={{ color: colors.primaryMuted }}
                        style={({ pressed }) => [
                          styles.occasionCard,
                          on && styles.occasionCardOn,
                          pressed && !on && styles.occasionCardPressed,
                        ]}
                      >
                        <View
                          style={[styles.occasionIcon, on && styles.occasionIconOn]}
                        >
                          <OccasionIcon
                            icon={f.icon}
                            slug={f.slug}
                            size={18}
                            color={on ? colors.white : colors.primary}
                          />
                        </View>
                        <Text
                          style={[styles.occasionLabel, on && styles.occasionLabelOn]}
                          numberOfLines={2}
                        >
                          {f.label || f.slug}
                        </Text>
                        {hasCount ? (
                          <Text
                            style={[styles.occasionCount, on && styles.occasionCountOn]}
                          >
                            {count}{' '}
                            {count > 1
                              ? t('deals.occasionsDeals')
                              : t('deals.occasionsDeal')}
                          </Text>
                        ) : occasionCountsPending ? (
                          <View
                            style={[
                              styles.occasionCountSk,
                              on && styles.occasionCountSkOn,
                            ]}
                          />
                        ) : null}
                      </Pressable>
                    )
                  })}
                </ScrollView>
                {occasion
                  ? (() => {
                      const active = occasionChips.find((c) => c.slug === occasion)
                      return active?.explain ? (
                        <View style={styles.occasionExplain}>
                          <Text style={styles.occasionExplainTitle}>{active.label}</Text>
                          <Text style={styles.occasionExplainBody}>{active.explain}</Text>
                        </View>
                      ) : null
                    })()
                  : null}
              </View>

              <View style={[styles.card, shadow.soft]}>
                <Pressable
                  onPress={() => setFiltersOpen((o) => !o)}
                  style={styles.filterToggle}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: filtersOpen }}
                >
                  <View style={styles.filterToggleText}>
                    <Text style={styles.filterToggleTitle}>
                      {t('deals.refine')}
                    </Text>
                    <Text style={styles.filterToggleHint} numberOfLines={1}>
                      {filterSummary || t('deals.filterSummaryDefaultMobile')}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.filterChevron,
                      filtersOpen && styles.filterChevronOpen,
                    ]}
                  >
                    ▾
                  </Text>
                </Pressable>

                {filtersOpen ? (
                  <View style={styles.filterBody}>
                    <View style={styles.originRow}>
                      <Text style={styles.label}>{t('deals.filterOrigin')}</Text>
                      {origin ? (
                        <Pressable onPress={() => setOriginPersist('')} hitSlop={8}>
                          <Text style={styles.clearOrigin}>
                            {t('deals.clearOrigin')}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                    <CityAirportPicker
                      airports={airports}
                      value={origin}
                      onChange={setOriginPersist}
                    />

                    <View style={styles.divider} />

                    <PassengerStepper value={adults} onChange={setAdults} />

                    <Pressable
                      onPress={applyAffiner}
                      style={({ pressed }) => [
                        styles.searchBtn,
                        pressed && { opacity: 0.92 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={t('deals.filterSearch')}
                    >
                      <Text style={styles.searchBtnText}>
                        {t('deals.filterSearch')}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>

              {!loading && !error && deals.length > 0 ? (
                <View style={styles.countRow}>
                  <Text style={styles.count}>
                    {gridDeals.length} offre{gridDeals.length > 1 ? 's' : ''}
                    {filterSummary ? ` · ${filterSummary}` : ''}
                  </Text>
                  <View style={styles.sortRowCompact}>
                    {(
                      [
                        ['recommended', t('deals.sortRecommendedShort')],
                        ['price_asc', t('deals.sortPriceAscShort')],
                        ['price_desc', t('deals.sortPriceDescShort')],
                      ] as const
                    ).map(([id, label]) => (
                      <Pressable
                        key={id}
                        onPress={() => setSort(id)}
                        style={[
                          styles.sortChipSm,
                          sort === id && styles.sortChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.sortChipTextSm,
                            sort === id && styles.sortChipTextActive,
                          ]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            showSkeleton ? null : (
              <View style={[styles.emptyCard, shadow.soft]}>
                {error ? (
                  <>
                    <Text style={styles.emptyTitle}>
                      {t('deals.errorTitle')}
                    </Text>
                    <Text style={styles.emptyBody} numberOfLines={3}>
                      {error}
                    </Text>
                    <Pressable
                      onPress={() => void load({ force: true, limit: DEALS_PAGE })}
                      style={styles.retryBtn}
                    >
                      <Text style={styles.retryText}>{t('deals.retry')}</Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Text style={styles.emptyTitle}>
                      {t('deals.emptyTitle')}
                    </Text>
                    <Text style={styles.emptyBody}>
                      {origin
                        ? t('deals.emptyBody', { origin })
                        : t('deals.emptyBodyAll')}
                    </Text>
                    <Pressable
                      onPress={() =>
                        (navigation as { navigate: (a: string) => void }).navigate(
                          'Search',
                        )
                      }
                      style={styles.retryBtn}
                    >
                      <Text style={styles.retryText}>
                        {t('deals.openSearch')}
                      </Text>
                    </Pressable>
                  </>
                )}
              </View>
            )
          }
          renderItem={({ item }) => {
            if (item.kind === 'skeleton') {
              return (
                <View style={[styles.skeletonCard, shadow.soft]}>
                  <View style={styles.skeletonImage} />
                  <View style={styles.skeletonBody}>
                    <View style={[styles.skeletonLine, { width: '70%' }]} />
                    <View style={[styles.skeletonLine, { width: '45%' }]} />
                    <View
                      style={[styles.skeletonLine, { width: '30%', height: 22 }]}
                    />
                  </View>
                </View>
              )
            }
            if (item.kind === 'filler_header') {
              return (
                <View style={styles.fillerHeader}>
                  <Text style={styles.fillerTitle}>
                    {originSoftFallback
                      ? t('deals.softFallback.title', {
                          origin: originCityLabel || origin,
                        })
                      : t('deals.filler.otherOrigins')}
                  </Text>
                  <Text style={styles.fillerSub}>
                    {originSoftFallback
                      ? t('deals.softFallback.body')
                      : t('deals.filler.hint')}
                  </Text>
                  {originSoftFallback ? (
                    <Pressable
                      onPress={() =>
                        (navigation as { navigate: (a: string) => void }).navigate(
                          'Search',
                        )
                      }
                      style={styles.retryBtn}
                    >
                      <Text style={styles.retryText}>
                        {t('deals.softFallback.cta', {
                          origin: originCityLabel || origin,
                        })}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )
            }
            const deal = item.deal
            const dealId = String(deal.deal_key || deal.id || '')
            return (
              <DealCard
                deal={deal}
                liked={isLiked(deal.id)}
                onToggleLike={() => void toggleLike(deal)}
                onPressIn={() => prefetchDealDetail(dealId, deal)}
                onPress={() => {
                  rememberDealPreview(deal)
                  navigation.navigate('DealDetail', {
                    dealId,
                    preview: deal,
                  })
                }}
              />
            )
          }}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (!showSkeleton && hasMore) loadMore()
          }}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.moreFooter}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : (
              <View style={styles.moreFooterSpacer} />
            )
          }
          showsVerticalScrollIndicator={false}
        />

    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  rootEmbedded: { backgroundColor: 'transparent' },
  listTransparent: { backgroundColor: 'transparent' },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  loadingText: {
    marginTop: 14,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.muted,
  },
  header: {
    marginBottom: spacing.lg,
    gap: 4,
  },
  title: {
    ...tabScreenHeaderStyles.title,
  },
  subtitle: {
    ...tabScreenHeaderStyles.subtitle,
    marginBottom: 12,
  },
  occasionBlock: {
    marginTop: 4,
    marginBottom: 14,
  },
  occasionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  occasionKicker: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 1.2,
    color: colors.primary,
    marginBottom: 2,
  },
  occasionTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 16,
    color: colors.ink,
    letterSpacing: -0.3,
  },
  occasionClear: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.primary,
  },
  occasionRail: {
    gap: 8,
    paddingRight: 8,
  },
  occasionCard: {
    width: 124,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
    overflow: 'hidden',
  },
  occasionCardOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  occasionCardPressed: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryMuted,
  },
  occasionIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  occasionIconOn: {
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  occasionLabel: {
    fontFamily: fonts.extrabold,
    fontSize: 12,
    color: colors.ink,
    lineHeight: 15,
  },
  occasionLabelOn: {
    color: colors.white,
  },
  occasionCount: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    color: colors.muted,
  },
  occasionCountOn: {
    color: 'rgba(255,255,255,0.88)',
  },
  occasionCountSk: {
    marginTop: 2,
    height: 8,
    width: 52,
    borderRadius: 4,
    backgroundColor: colors.primaryMuted,
  },
  occasionCountSkOn: {
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  occasionExplain: {
    marginTop: 10,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryMuted,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  occasionExplainTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 12,
    color: colors.ink,
  },
  occasionExplainBody: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.inkSoft,
    lineHeight: 16,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  chip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipPressed: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryMuted,
  },
  chipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.muted,
  },
  chipTextActive: {
    color: colors.white,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    marginBottom: spacing.md,
    overflow: 'hidden',
  },
  filterToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    gap: 12,
  },
  filterToggleText: {
    flex: 1,
    minWidth: 0,
  },
  filterToggleTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.ink,
    includeFontPadding: false,
  },
  filterToggleHint: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
  },
  filterChevron: {
    fontSize: 16,
    color: colors.muted,
    transform: [{ rotate: '0deg' }],
  },
  filterChevronOpen: {
    transform: [{ rotate: '180deg' }],
  },
  filterBody: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: 14,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginVertical: 14,
  },
  originRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    minHeight: 20,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.ink,
    includeFontPadding: false,
  },
  clearOrigin: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.primary,
  },
  searchBtn: {
    marginTop: 4,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  searchBtnText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.white,
  },
  count: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.muted,
    flexShrink: 1,
  },
  countRow: {
    marginTop: 4,
    gap: 10,
  },
  sortRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  sortRowCompact: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  sortChip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
  },
  sortChipSm: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  sortChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  sortChipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.ink,
  },
  sortChipTextSm: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.muted,
  },
  sortChipTextActive: {
    color: colors.white,
  },
  moreFooter: {
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreFooterSpacer: {
    height: 12,
  },
  skeletonCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  skeletonImage: {
    width: '100%',
    aspectRatio: 16 / 10,
    backgroundColor: colors.primarySoft,
  },
  skeletonBody: {
    padding: spacing.md,
    gap: 10,
  },
  skeletonLine: {
    height: 14,
    borderRadius: 8,
    backgroundColor: colors.primarySoft,
  },
  fillerHeader: {
    marginTop: 8,
    marginBottom: 12,
  },
  fillerTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.ink,
    includeFontPadding: false,
  },
  fillerSub: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
  },
  emptyCard: {
    backgroundColor: colors.white,
    borderRadius: 22,
    padding: 24,
    marginTop: 8,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.ink,
    marginBottom: 8,
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 22,
    color: colors.muted,
  },
  retryBtn: {
    marginTop: 16,
    alignSelf: 'flex-start',
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.white,
  },
})
