import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ACTIVITY_OCCASIONS_CTA_FR,
  airportSelectionLabel,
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
  type Airport,
} from '@waypop/shared'
import type { DealOccasionChip, TravelDeal } from '../types'
import { getApiClient } from '../utils/apiClient'
import { loadAirportsOnce, peekAirports } from '../hooks/useAirports'
import { getCurrentUser } from '../lib/supabase'
import { DealCard } from './DealCard'
import { DealDetailModal } from './DealDetailModal'
import { OriginAlertSignup } from './OriginAlertSignup'
import { OccasionRail } from './OccasionRail'
import { ActivitySurfaceBanner } from './ActivitySurfaceBanner'
import { PassengerStepper } from './PassengerStepper'
import { CityAirportSelect } from './CityAirportSelect'
import { useI18n } from '../contexts/I18nContext'
import { Toast } from './Toast'
import { openSearchFromDeals } from '../utils/searchPrefill'
import { useShellReady } from '../hooks/useShellReady'
import { FwKicker } from './ui/FwKicker'
import {
  migrateSessionToDurable,
  readDurableJson,
  writeDurableJson,
} from '../utils/durableStore'

const springConfig = {
  type: 'spring' as const,
  stiffness: 300,
  damping: 20,
  mass: 0.5,
}

const ORIGIN_LS_KEY = 'fw_deals_origin'
type DurationTab = 'weekend' | 'short' | 'week'

const DEALS_CACHE_KEY = 'fw_deals_wall_v1'

function readDealsCache(): TravelDeal[] {
  const migrated = migrateSessionToDurable<TravelDeal[]>(DEALS_CACHE_KEY)
  const parsed = migrated || readDurableJson<TravelDeal[]>(DEALS_CACHE_KEY)
  return Array.isArray(parsed) ? parsed : []
}

function writeDealsCache(list: TravelDeal[]) {
  writeDurableJson(DEALS_CACHE_KEY, list.slice(0, 48))
}

function readStoredOrigin(): string {
  try {
    return sanitizeDepartureAirports(
      (localStorage.getItem(ORIGIN_LS_KEY) || '').trim(),
    )
  } catch {
    return ''
  }
}

function writeStoredOrigin(value: string) {
  try {
    if (value) localStorage.setItem(ORIGIN_LS_KEY, value)
    else localStorage.removeItem(ORIGIN_LS_KEY)
  } catch {
    /* ignore */
  }
}

function shortOriginLabel(encoded: string, airports: Airport[]): string {
  if (!encoded) return ''
  const groups = groupAirportsByCity(airports)
  const full = airportSelectionLabel(encoded, groups)
  if (!full) return encoded.split(',')[0] || ''
  return full.split(' · ')[0] || full
}

/** Prefer city metro hubs (CDG/ORY/BVA) over a single stored IATA like BVA. */
function expandOriginToCity(encoded: string, airports: Airport[]): string {
  const codes = parseAirportCodes(sanitizeDepartureAirports(encoded))
  if (!codes.length || !airports.length) return encoded
  const groups = groupAirportsByCity(airports)
  const group = findCityGroupByCodes(groups, codes)
  if (!group || group.airports.length <= 1) return encoded
  const defaults = defaultAirportCodesForCity(
    group.airports.map((a) => a.code),
  )
  if (codes.length === 1) {
    return encodeAirportCodes(defaults) || encoded
  }
  // Legacy lists may still include removed airports — keep city hubs only.
  const withoutFar = codes.filter((c) => defaults.includes(c) || !defaults.length)
  const hadFarOnlyExtra =
    codes.some((c) => !defaults.includes(c)) &&
    defaults.every((d) => codes.includes(d))
  if (hadFarOnlyExtra) return encodeAirportCodes(defaults) || encoded
  if (withoutFar.length && withoutFar.length < codes.length) {
    return encodeAirportCodes(withoutFar) || encoded
  }
  return encoded
}

const DEALS_PAGE = 36
const DEALS_MAX = 96

export function DealsTab({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n()
  const [deals, setDeals] = useState<TravelDeal[]>(() => readDealsCache())
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set())
  const shellReady = useShellReady()
  const [loading, setLoading] = useState(() => readDealsCache().length === 0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [fetchLimit, setFetchLimit] = useState(DEALS_PAGE)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<TravelDeal | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  /** Arrival city first (hotel axis); origin optional for flight priority. */
  const [destination, setDestination] = useState('')
  const [origin, setOrigin] = useState(() => readStoredOrigin())
  const [adults, setAdults] = useState(2)
  const [readonlyBanner, setReadonlyBanner] = useState(false)
  const [queryDestination, setQueryDestination] = useState('')
  const [queryOrigin, setQueryOrigin] = useState(() => readStoredOrigin())
  const [queryAdults, setQueryAdults] = useState(2)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [durationTab, setDurationTab] = useState<DurationTab>('weekend')
  const [occasion, setOccasion] = useState<string | null>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('occasion')
      return q ? q.trim().toLowerCase() : null
    } catch {
      return null
    }
  })
  const [occasionChips, setOccasionChips] = useState<DealOccasionChip[]>(() => [
    ...DEAL_INSPIRE_SEED,
  ])
  const [occasionCountsPending, setOccasionCountsPending] = useState(true)
  const [sort, setSort] = useState<'recommended' | 'price_asc' | 'price_desc'>('recommended')
  const [airports, setAirports] = useState<Airport[]>(() => peekAirports())
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const originDefaultedRef = useRef(false)

  const toggleOccasion = (slug: string) => {
    setOccasion((prev) => (prev === slug ? null : slug))
  }

  useEffect(() => {
    void import('../utils/configCache')
      .then(({ getAppConfig }) => getAppConfig())
      .then((cfg) => {
        if (!cfg) return
        setReadonlyBanner(Boolean(cfg.prod_readonly) || cfg.booking_enabled === false)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    let cancelled = false
    void loadAirportsOnce()
      .then((list) => {
        if (cancelled) return
        setAirports(list)
        if (originDefaultedRef.current) return
        const stored = readStoredOrigin()
        if (stored) {
          const expanded = expandOriginToCity(stored, list)
          originDefaultedRef.current = true
          if (expanded !== stored) {
            setOrigin(expanded)
            setQueryOrigin(expanded)
            writeStoredOrigin(expanded)
          }
          return
        }
        const groups = groupAirportsByCity(list)
        const paris = groups.find((g) => g.city.toLowerCase() === 'paris')
        if (!paris) return
        const encoded = encodeAirportCodes(
          defaultAirportCodesForCity(paris.airports.map((a) => a.code)),
        )
        if (!encoded) return
        originDefaultedRef.current = true
        setOrigin(encoded)
        setQueryOrigin(encoded)
        writeStoredOrigin(encoded)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const setOriginPersist = useCallback((value: string) => {
    setOrigin(value)
    writeStoredOrigin(value)
  }, [])

  const applyAffiner = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    setQueryDestination(destination)
    setQueryOrigin(origin)
    setQueryAdults(adults)
    setFiltersOpen(false)
  }, [destination, origin, adults])

  const goSearch = (opts?: { destination?: string; city?: string }) => {
    openSearchFromDeals({
      origin: origin || undefined,
      destination: opts?.destination || destination || undefined,
      city: opts?.city,
      adults,
    })
  }

  const loadLikes = useCallback(async () => {
    try {
      const user = await getCurrentUser()
      if (!user) {
        setLikedIds(new Set())
        return
      }
      const ids = await getApiClient().getLikedDealIds()
      setLikedIds(new Set(Array.isArray(ids) ? ids : []))
    } catch {
      setLikedIds(new Set())
    }
  }, [])

  const loadOccasions = useCallback(async () => {
    setOccasionCountsPending(true)
    try {
      const res = await getApiClient().getDealOccasions({
        origin: queryOrigin || undefined,
        destination: queryDestination || undefined,
        adults: queryAdults,
        duration: durationTab,
      })
      const seen = new Set<string>()
      const all: DealOccasionChip[] = []
      for (const c of [...(res?.main || []), ...(res?.more || [])]) {
        if (!c?.slug || seen.has(c.slug) || DEAL_INSPIRE_HIDDEN.has(c.slug)) continue
        if (typeof c.count === 'number' && c.count <= 0) continue
        seen.add(c.slug)
        all.push(c)
      }
      const ordered = mergeDealOccasionChips(all)
      setOccasionChips(ordered)
      setOccasion((prev) => {
        if (!prev) return null
        return ordered.some((c) => c.slug === prev) ? prev : null
      })
    } catch {
      setOccasionChips((prev) => (prev.length ? prev : [...DEAL_INSPIRE_SEED]))
    } finally {
      setOccasionCountsPending(false)
    }
  }, [queryOrigin, queryDestination, queryAdults, durationTab])

  const dealsRef = useRef(deals)
  dealsRef.current = deals

  const load = useCallback(
    async (opts?: { limit?: number; more?: boolean }) => {
      // Phase 3 — SWR: skeleton only when empty; keep cards while refetching
      const limit = Math.min(
        Math.max(opts?.limit ?? DEALS_PAGE, DEALS_PAGE),
        DEALS_MAX,
      )
      const more = Boolean(opts?.more)
      setError(null)
      const empty = dealsRef.current.length === 0
      if (more) setLoadingMore(true)
      else if (empty) setLoading(true)
      try {
        const listPromise = getApiClient().getDeals({
          origin: queryOrigin || undefined,
          destination: queryDestination || undefined,
          adults: queryAdults,
          occasion: occasion || undefined,
          duration: durationTab,
          limit,
        })
        if (!more) {
          void loadLikes()
          void loadOccasions()
        }
        const list = await listPromise
        const raw = Array.isArray(list) ? list : []
        // Deals = hôtel photo only; hide when Paris outbound start is past.
        const withHotelPhoto = raw.filter((d) => {
          if (!d.hotel?.photo && !(d.image_url && String(d.image_url).trim()))
            return false
          return dealStartStillUpcoming(d)
        })
        setDeals(withHotelPhoto)
        writeDealsCache(withHotelPhoto)
        setFetchLimit(limit)
        setHasMore(raw.length >= limit && limit < DEALS_MAX)
      } catch (e) {
        setError(e instanceof Error ? e.message : t('app.error'))
        if (dealsRef.current.length === 0) setDeals([])
        if (!more) setHasMore(false)
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [
      t,
      loadLikes,
      loadOccasions,
      queryOrigin,
      queryDestination,
      queryAdults,
      occasion,
      durationTab,
    ],
  )

  // First paint: header + skeleton, then kick off API
  useEffect(() => {
    if (!shellReady) return
    setFetchLimit(DEALS_PAGE)
    setHasMore(false)
    void load({ limit: DEALS_PAGE })
  }, [shellReady, load])

  const loadMore = useCallback(() => {
    if (loadingMore || loading || !hasMore) return
    const next = Math.min(fetchLimit + DEALS_PAGE, DEALS_MAX)
    if (next <= fetchLimit) return
    void load({ limit: next, more: true })
  }, [loadingMore, loading, hasMore, fetchLimit, load])

  const loadMoreRef = useRef(loadMore)
  loadMoreRef.current = loadMore
  const scrollSentinelRef = useRef<HTMLDivElement | null>(null)

  // Infinite scroll — load next page when sentinel enters viewport
  useEffect(() => {
    const el = scrollSentinelRef.current
    if (!el || !hasMore) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadMoreRef.current()
        }
      },
      { root: null, rootMargin: '320px 0px', threshold: 0 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, fetchLimit, deals.length])

  // Lot F — deep link from Mon voyage hôtel CTA (?deal=&book_hotel=1)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search)
      const dealKey = params.get('deal')
      if (!dealKey || deals.length === 0) return
      const found = deals.find((d) => d.id === dealKey || d.deal_key === dealKey)
      if (found) {
        setSelected(found)
        if (params.get('book_hotel') === '1') {
          sessionStorage.setItem(
            'fw_book_hotel',
            JSON.stringify({
              deal_key: dealKey,
              checkin: params.get('checkin'),
              checkout: params.get('checkout'),
            }),
          )
        }
        window.history.replaceState({}, '', window.location.pathname)
      }
    } catch {
      /* ignore */
    }
  }, [deals])

  const toggleLike = async (deal: TravelDeal) => {
    const user = await getCurrentUser()
    if (!user) {
      setToast(t('deals.loginRequired'))
      return
    }

    const wasLiked = likedIds.has(deal.id)
    setLikedIds((prev) => {
      const next = new Set(prev)
      if (wasLiked) next.delete(deal.id)
      else next.add(deal.id)
      return next
    })

    try {
      if (wasLiked) {
        await getApiClient().unlikeDeal(deal.id)
        setToast(t('deals.unliked'))
      } else {
        await getApiClient().likeDeal(deal)
        setToast(t('deals.liked'))
      }
    } catch {
      setLikedIds((prev) => {
        const next = new Set(prev)
        if (wasLiked) next.add(deal.id)
        else next.delete(deal.id)
        return next
      })
      setToast(t('app.error'))
    }
  }

  const originCityLabel = useMemo(
    () => shortOriginLabel(origin, airports),
    [origin, airports],
  )

  const filterLabel = useMemo(() => {
    const from = originCityLabel || null
    const to = destination ? destination.split(',')[0] || destination : null
    const parts: string[] = []
    if (from && to) parts.push(`${from} → ${to}`)
    else if (from) parts.push(`de ${from}`)
    else if (to) parts.push(`→ ${to}`)
    if (adults === 1) parts.push('solo')
    else if (adults !== 2) parts.push(`${adults} ad.`)
    return parts.join(' · ')
  }, [destination, originCityLabel, adults])

  const hasWallFilter = Boolean(queryOrigin || queryDestination)

  // Duration is applied server-side (with ≥30 floor + weekend backfill).
  // Do not re-strip midweek fillers here — that would recreate a thin wall.
  const matchedDeals = useMemo(() => {
    let list = deals
    if (hasWallFilter) {
      list = list.filter((d) => {
        if (queryOrigin && d.flags?.match_origin === false) return false
        if (queryDestination && d.flags?.match_destination === false) return false
        return true
      })
    }
    return list
  }, [deals, queryOrigin, queryDestination, hasWallFilter])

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

  /** Soft-fallback: when no deal from selected origin, surface other airports as primary. */
  const originSoftFallback =
    Boolean(queryOrigin) && matchedGrid.length === 0 && deals.length > 0

  /** Always separate — never mix into price sort (credibility). */
  const fillerDeals = useMemo(() => {
    if (!hasWallFilter) return []
    const raw = deals.filter((d) => {
      if (queryOrigin && d.flags?.match_origin === false) return true
      if (queryDestination && d.flags?.match_destination === false) return true
      return false
    })
    const occupied = new Set<string>()
    dedupeDealsByHotelTitle(matchedGrid, occupied)
    return dedupeDealsByHotelTitle(raw, occupied)
  }, [deals, queryOrigin, queryDestination, hasWallFilter, matchedGrid])

  const gridDeals = originSoftFallback ? fillerDeals : matchedGrid
  const secondaryFillers = originSoftFallback ? [] : fillerDeals

  const durationTabs: { id: DurationTab; label: string }[] = [
    { id: 'weekend', label: t('deals.durationWeekend') },
    { id: 'short', label: t('deals.durationShort') },
    { id: 'week', label: t('deals.durationWeek') },
  ]

  return (
    <div className="w-full">
      {!embedded ? (
        <div className="mb-5 sm:mb-6 lg:mb-8">
          <div className="mb-1.5">
            <FwKicker>{t('deals.kicker')}</FwKicker>
          </div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-ink tracking-tight">
            {t('deals.titleSell')}
          </h2>
          <p className="app-subtitle mt-1 max-w-xl lg:max-w-2xl">
            {t('deals.subtitleSell')}
          </p>
          {readonlyBanner ? (
            <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 mt-2 max-w-xl">
              {t('deals.readonlyBanner')}
            </p>
          ) : null}
        </div>
      ) : readonlyBanner ? (
        <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 mb-4 max-w-xl">
          {t('deals.readonlyBanner')}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 mb-3">
        {durationTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setDurationTab(tab.id)}
            className={`rounded-full px-3.5 py-2 text-sm font-bold border transition-colors ${
              durationTab === tab.id
                ? 'bg-[color:var(--fw-primary,#1D1B19)] text-[color:var(--fw-primary-fg,#F5EFEA)] border-[color:var(--fw-primary,#1D1B19)]'
                : 'bg-white text-muted border-line hover:border-[color:var(--fw-accent,#FF6B35)]/40 hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <OccasionRail
        chips={occasionChips}
        countsPending={occasionCountsPending}
        selected={occasion}
        onToggle={toggleOccasion}
        onClear={() => setOccasion(null)}
      />

      {occasion ? (
        <div className="mb-4">
          <ActivitySurfaceBanner
            surface="occasions"
            title={ACTIVITY_OCCASIONS_CTA_FR}
            subtitle={t('deals.promo.activitiesSubtitle')}
          />
        </div>
      ) : null}

      <div
        className={`w-full app-card mb-5 sm:mb-6 ${
          filtersOpen ? 'overflow-visible' : 'overflow-hidden'
        }`}
      >
        <button
          type="button"
          onClick={() => setFiltersOpen((o) => !o)}
          aria-expanded={filtersOpen}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-3.5 text-left hover:bg-canvas/60 transition-colors"
        >
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">{t('deals.refine')}</p>
            <p className="text-xs text-muted truncate mt-0.5">
              {filterLabel || t('deals.filterSummaryDefault')}
            </p>
          </div>
          <span
            className={`shrink-0 text-muted text-lg leading-none transition-transform ${
              filtersOpen ? 'rotate-180' : ''
            }`}
            aria-hidden
          >
            ▾
          </span>
        </button>
        {filtersOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={springConfig}
            className="px-4 pb-4 sm:px-5 sm:pb-5 border-t border-line overflow-visible"
          >
            <div className="pt-4 mb-4 sm:mb-5">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 sm:gap-2 sm:items-start">
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-2 h-7">
                    <label className="text-sm font-bold text-ink">
                      {t('deals.filterOrigin')}
                    </label>
                    {origin ? (
                      <button
                        type="button"
                        onClick={() => setOriginPersist('')}
                        className="text-xs font-semibold text-primary-600 hover:underline shrink-0"
                      >
                        {t('deals.clearOrigin')}
                      </button>
                    ) : (
                      <span className="w-12 shrink-0" aria-hidden />
                    )}
                  </div>
                  <CityAirportSelect value={origin} onChange={setOriginPersist} />
                </div>

                <div
                  className="hidden sm:flex items-center justify-center pt-9 px-1 text-muted"
                  aria-hidden
                >
                  <span className="text-lg font-semibold leading-none">→</span>
                </div>
                <div
                  className="flex sm:hidden items-center justify-center -my-0.5 text-muted"
                  aria-hidden
                >
                  <span className="text-sm font-semibold">↓</span>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-2 h-7">
                    <label className="text-sm font-bold text-ink">
                      {t('deals.filterDestination')}
                    </label>
                    {destination ? (
                      <button
                        type="button"
                        onClick={() => setDestination('')}
                        className="text-xs font-semibold text-primary-600 hover:underline shrink-0"
                      >
                        {t('deals.clearDestination')}
                      </button>
                    ) : (
                      <span className="w-12 shrink-0" aria-hidden />
                    )}
                  </div>
                  <CityAirportSelect value={destination} onChange={setDestination} />
                </div>
              </div>
            </div>

            <PassengerStepper value={adults} onChange={setAdults} min={1} max={6} />

            <button
              type="button"
              onClick={applyAffiner}
              className="mt-2 w-full min-h-[48px] rounded-2xl bg-primary-500 px-4 text-base font-bold text-white hover:bg-primary-600 transition-colors"
            >
              {t('deals.filterSearch')}
            </button>
          </motion.div>
        ) : null}
      </div>

      {!loading && !error && deals.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <p className="text-sm font-semibold text-muted">
            {gridDeals.length} offre{gridDeals.length > 1 ? 's' : ''}
            {filterLabel ? ` · ${filterLabel}` : ''}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['recommended', t('deals.sortRecommendedShort')],
                ['price_asc', t('deals.sortPriceAscShort')],
                ['price_desc', t('deals.sortPriceDescShort')],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSort(id)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-bold border transition-colors ${
                  sort === id
                    ? 'bg-primary-500 text-white border-primary-500'
                    : 'bg-white text-muted border-line hover:border-primary-200 hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {loading && deals.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 lg:gap-7">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="rounded-3xl border border-line bg-white overflow-hidden shadow-soft"
            >
              <div className="aspect-[16/10] bg-primary-50" />
              <div className="p-5 space-y-3">
                <div className="h-5 w-2/3 bg-primary-50 rounded" />
                <div className="h-6 w-40 bg-primary-50 rounded-xl" />
                <div className="h-8 w-24 bg-primary-50 rounded-lg" />
                <div className="h-4 w-full bg-primary-50 rounded" />
                <div className="h-11 w-full bg-primary-50 rounded-2xl mt-2" />
              </div>
            </div>
          ))}
        </div>
      ) : error && deals.length === 0 ? (
        <div className="app-card p-8 text-center max-w-md mx-auto">
          <p className="font-bold text-ink mb-2">{t('deals.errorTitle')}</p>
          <p className="text-sm text-muted mb-4 line-clamp-3">{error}</p>
          <button
            type="button"
            onClick={() => void load({ limit: DEALS_PAGE })}
            className="app-btn-primary rounded-2xl px-5 py-2.5 text-sm"
          >
            {t('deals.retry')}
          </button>
        </div>
      ) : deals.length === 0 || (gridDeals.length === 0 && secondaryFillers.length === 0) ? (
        <div className="app-card p-8 text-center max-w-md mx-auto">
          <p className="font-bold text-ink mb-2">{t('deals.emptyTitle')}</p>
          <p className="text-sm text-muted mb-4">
            {deals.length > 0
              ? t('deals.emptyDuration')
              : destination || origin
                ? t('deals.emptyBody', {
                    origin: filterLabel || origin || destination,
                  })
                : t('deals.emptyBodyAll')}
          </p>
          <button
            type="button"
            onClick={() => goSearch()}
            className="app-btn-primary rounded-2xl px-5 py-2.5 text-sm"
          >
            {t('deals.openSearch')}
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {originSoftFallback ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="text-sm font-bold text-amber-950">
                {t('deals.softFallback.title', {
                  origin: originCityLabel || origin,
                })}
              </p>
              <p className="text-xs text-amber-900/80 mt-1">
                {t('deals.softFallback.body')}
              </p>
              <button
                type="button"
                onClick={() => goSearch()}
                className="mt-2 text-xs font-bold text-[#FF385C] underline-offset-2 hover:underline"
              >
                {t('deals.softFallback.cta', {
                  origin: originCityLabel || origin,
                })}
              </button>
            </div>
          ) : null}
          <motion.div
            layout
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 lg:gap-7"
          >
            {gridDeals.flatMap((deal, i) => {
              const card = (
                <DealCard
                  key={deal.id}
                  deal={deal}
                  liked={likedIds.has(deal.id)}
                  onToggleLike={() => void toggleLike(deal)}
                  onClick={() => setSelected(deal)}
                />
              )
              if (i === 5 && origin) {
                return [
                  card,
                  <OriginAlertSignup
                    key="origin-alert"
                    originIata={origin}
                    originLabel={originCityLabel || origin}
                  />,
                ]
              }
              return [card]
            })}
          </motion.div>
          {secondaryFillers.length > 0 ? (
            <div>
              <p className="text-sm font-bold text-ink mb-1">
                {queryDestination && !queryOrigin
                  ? t('deals.filler.otherDestinations')
                  : queryOrigin && !queryDestination
                    ? t('deals.filler.otherOrigins')
                    : t('deals.filler.otherRoutes')}
              </p>
              <p className="text-xs text-muted mb-4">
                {t('deals.filler.hint')}
              </p>
              <motion.div
                layout
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 lg:gap-7"
              >
                {secondaryFillers.map((deal) => (
                  <DealCard
                    key={deal.id}
                    deal={deal}
                    liked={likedIds.has(deal.id)}
                    onToggleLike={() => void toggleLike(deal)}
                    onClick={() => setSelected(deal)}
                  />
                ))}
              </motion.div>
            </div>
          ) : null}
          {hasMore ? (
            <div
              ref={scrollSentinelRef}
              className="flex justify-center py-6 min-h-[48px]"
              aria-hidden
            >
              {loadingMore ? (
                <span className="text-sm font-semibold text-muted">
                  {t('app.loading')}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      {selected ? (
        <DealDetailModal
          deal={selected}
          liked={likedIds.has(selected.id)}
          onToggleLike={() => void toggleLike(selected)}
          onClose={() => setSelected(null)}
          onOtherDates={() => {
            setSelected(null)
            goSearch({
              destination: selected.destination,
              city: selected.city,
            })
          }}
        />
      ) : null}

      {toast ? (
        <Toast message={toast} isVisible onClose={() => setToast(null)} />
      ) : null}
    </div>
  )
}
