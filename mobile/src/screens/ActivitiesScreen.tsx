import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  Modal,
  AppState,
  type AppStateStatus,
  Platform,
  RefreshControl,
  ScrollView,
  TextInput,
  ImageBackground,
  Animated,
  Dimensions,
  Easing,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  useFocusEffect,
  useNavigation,
  useRoute,
  useScrollToTop,
} from '@react-navigation/native'
import type { RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import {
  ACTIVITY_ADDED_TO_PLANNER_FR,
  ACTIVITY_ADD_TO_PLANNER_FR,
  ACTIVITY_BOOKED_PROMPT_FR,
  ACTIVITY_CATEGORY_TAGS_FR,
  ACTIVITY_CHOOSE_TRIP_ACCENT_FR,
  ACTIVITY_CHOOSE_TRIP_FR,
  ACTIVITY_CITY_OPTIONS_FR,
  ACTIVITY_EMPTY_BODY_FR,
  ACTIVITY_EMPTY_CHANGE_CITY_FR,
  ACTIVITY_EMPTY_CLEAR_FILTERS_FR,
  ACTIVITY_EMPTY_FILTERS_BODY_FR,
  ACTIVITY_EMPTY_FILTERS_TITLE_FR,
  ACTIVITY_EMPTY_KICKER_FR,
  ACTIVITY_EMPTY_RETRY_FR,
  ACTIVITY_EMPTY_SEE_SEJOURS_FR,
  ACTIVITY_EMPTY_TITLE_FR,
  tripItemsErrorLabelFr,
  ACTIVITY_EMPTY_UNKNOWN_CITY_BODY_FR,
  ACTIVITY_EMPTY_UNKNOWN_CITY_TITLE_FR,
  ACTIVITY_KEEP_ADDING_FR,
  ACTIVITY_NO_PLANNER_TO_ADD_FR,
  ACTIVITY_SEARCH_PLACEHOLDER_CITY_FR,
  ACTIVITY_SEE_PLANNER_FR,
  ACTIVITY_SORT_LABEL_FR,
  ACTIVITY_SWITCH_TRIP_HINT_FR,
  canonicalViatorProductUrl,
  cityDisplayNameFr,
  cityImageUrl,
  pickActivitySwitcherWorkspace,
  isActivityTripDatesActive,
  phaseFromPlannedTripStatus,
  parseAirportCodes,
  resolveActivityCitySlug,
  activityDestinationLabelFr,
  activityMatchesCategories,
  activityMatchesSearchQuery,
  hasTripItemOwner,
  pickTripItemOwner,
  toActivityCardModel,
  toggleActivityCategory,
  type ActivityCardModel,
  type PlannedTrip,
  type TravelWorkspace,
} from '@waypop/shared'
import { useAuth } from '../context/AuthContext'
import { useI18n } from '../context/I18nContext'
import { getGuestTrip, listGuestTrips } from '../dev/guestPreview'
import { auth, getApi } from '../lib/client'
import {
  getCityActivitiesCached,
  hydrateCityActivities,
  peekCityActivities,
  setLastCitySlug,
} from '../lib/activitiesCache'
import { fetchCityActivitiesPublic } from '../lib/activitiesCatalogFetch'
import { peekWarmedActivityCity } from '../lib/activitiesWarmup'
import {
  hydrateTravelWorkspacesCache,
  listTravelWorkspacesCached,
  peekTravelWorkspacesCache,
} from '../lib/workspacesCache'
import {
  getPlannedTripCached,
  hydratePlannedTrip,
  peekPlannedTrip,
} from '../lib/plannedTripCache'
import { openInAppBrowser } from '../lib/openInApp'
import { listRememberedTrips, rememberTrip } from '../lib/tripRecovery'
import { TabScreenHeader } from '../components/TabScreenHeader'
import { ActivityCard } from '../components/ActivityCard'
import { ActivityCityPicker } from '../components/ActivityCityPicker'
import { ActivityDetailSheet } from '../components/ActivityDetailSheet'
import {
  ActivityPlannerPicker,
  type ActivityPlannerTarget,
} from '../components/ActivityPlannerPicker'
import { ActivityTripHero } from '../components/ActivityTripHero'
import { ScreenBackground } from '../components/ScreenBackground'
import { useLikedActivities } from '../hooks/useLikedActivities'
import type { MainTabParamList, RootStackParamList } from '../navigation/types'
import { colors, fonts, radius, shadow, spacing } from '../theme'

function eventPlatform(): 'ios' | 'android' {
  return Platform.OS === 'ios' ? 'ios' : 'android'
}

const SKELETON_HERO_H = Math.min(
  220,
  Math.round(Dimensions.get('window').width * 0.52),
)

const LOAD_HINTS = [
  'On aligne ton séjour…',
  'On déniche les meilleures activités…',
  'Encore une seconde…',
]

/** Image-led placeholders — same rhythm as ActivityCard, no bare spinner. */
function ActivitiesCatalogSkeleton({
  status,
}: {
  status: string
}) {
  const pulse = useRef(new Animated.Value(0.45)).current
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [pulse])

  return (
    <View style={styles.skeletonBlock} accessibilityLabel={status}>
      <Text style={styles.loadingKicker}>CHARGEMENT</Text>
      <Text style={styles.loadingStatus}>{status}</Text>
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          style={[styles.skeletonCard, shadow.soft, { opacity: pulse }]}
        >
          <View style={styles.skeletonHero} />
          <View style={styles.skeletonBody}>
            <View style={[styles.skeletonLine, { width: '78%' }]} />
            <View style={[styles.skeletonLine, { width: '48%' }]} />
            <View style={styles.skeletonMetaRow}>
              <View style={[styles.skeletonChip, { width: 72 }]} />
              <View style={[styles.skeletonChip, { width: 56 }]} />
            </View>
            <View style={styles.skeletonCta} />
          </View>
        </Animated.View>
      ))}
    </View>
  )
}

function tripAsWorkspace(trip: PlannedTrip): TravelWorkspace {
  const dest = parseAirportCodes(trip.arrival_airport)[0] || null
  const phase = phaseFromPlannedTripStatus(trip.status)
  return {
    workspace_id: `planner:${trip.id}`,
    planned_trip_id: trip.id,
    proposal_id: trip.accepted_proposal?.id || null,
    scope: 'collaborative',
    phase,
    title: trip.name,
    city: dest ? cityDisplayNameFr(dest) : 'Destination libre',
    origin_iata: trip.departure_airport,
    dest_iata: trip.arrival_airport,
    out_date: trip.dates_depart?.[0]?.date || null,
    ret_date: trip.dates_retour?.[trip.dates_retour.length - 1]?.date || null,
    is_organizer: true,
    capabilities: {
      can_scan: phase === 'planning',
      can_choose_flight: phase === 'planning',
      can_compose_hotel: phase === 'flight_selected',
      can_view_confirmation: false,
    },
    pipeline: {
      flight: phase === 'flight_selected' ? 'selected' : 'none',
      hotel: 'none',
    },
    planned_trip: trip,
    updated_at: trip.updated_at || trip.created_at,
  }
}

function rememberedAsWorkspace(row: {
  draft_token: string
  city?: string | null
  at: number
}): TravelWorkspace {
  const city = String(row.city || '').trim() || 'Séjour'
  return {
    workspace_id: `draft:${row.draft_token}`,
    draft_token: row.draft_token,
    scope: 'personal',
    phase: 'composing',
    title: city,
    city,
    is_organizer: true,
    capabilities: {
      can_scan: false,
      can_choose_flight: false,
      can_compose_hotel: true,
      can_view_confirmation: true,
    },
    pipeline: { flight: 'none', hotel: 'none' },
    updated_at: new Date(row.at).toISOString(),
  }
}

function cityFromWorkspace(ws: TravelWorkspace): {
  slug: string
  label: string
  destIata: string | null
} {
  const destIata = parseAirportCodes(ws.dest_iata)[0] || null
  const rawCity = String(ws.city || '').trim() || null
  const cityLabel =
    (destIata
      ? cityDisplayNameFr(destIata, rawCity)
      : cityDisplayNameFr(null, rawCity)) ||
    rawCity
  const slug = resolveActivityCitySlug({
    citySlug: cityLabel,
    cityLabel,
    destIata,
  })
  const known = ACTIVITY_CITY_OPTIONS_FR.find((c) => c.slug === slug)
  return {
    slug,
    label: String(
      known?.label || cityLabel || activityDestinationLabelFr(slug),
    ),
    destIata,
  }
}

type ActiveTripHero = {
  draftToken?: string
  plannedTripId?: string
  slug: string
  label: string
  outDate?: string | null
  retDate?: string | null
}

/** Hero chrome from hub card — no getPlannedTrip / getMyTrip round-trip. */
function activeTripFromWorkspace(ws: TravelWorkspace): ActiveTripHero {
  const { slug, label } = cityFromWorkspace(ws)
  return {
    draftToken: ws.draft_token ? String(ws.draft_token) : undefined,
    plannedTripId: ws.planned_trip_id ? String(ws.planned_trip_id) : undefined,
    slug,
    label,
    outDate: String(ws.out_date || '').slice(0, 10) || null,
    retDate: String(ws.ret_date || '').slice(0, 10) || null,
  }
}

function refineActiveTripFromPlanned(
  base: ActiveTripHero,
  trip: PlannedTrip,
): ActiveTripHero {
  const arrival = parseAirportCodes(trip.arrival_airport)[0] || ''
  const cityLabel = arrival
    ? cityDisplayNameFr(arrival)
    : String(trip.name || '').replace(/^Weekend\s+/i, '').trim() || null
  const slug = resolveActivityCitySlug({
    citySlug: cityLabel,
    cityLabel,
    destIata: arrival || null,
  })
  const known = ACTIVITY_CITY_OPTIONS_FR.find((c) => c.slug === slug)
  return {
    ...base,
    plannedTripId: String(trip.id || base.plannedTripId || '') || base.plannedTripId,
    slug,
    label: String(
      known?.label || cityLabel || activityDestinationLabelFr(slug),
    ),
    outDate:
      String(trip.dates_depart?.[0]?.date || '').slice(0, 10) ||
      base.outDate ||
      null,
    retDate:
      String(
        trip.dates_retour?.[trip.dates_retour.length - 1]?.date || '',
      ).slice(0, 10) ||
      base.retDate ||
      null,
  }
}

export function ActivitiesScreen() {
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>()
  const route = useRoute<RouteProp<MainTabParamList, 'Activities'>>()
  const { viewUser, signInWithGoogle, user, session, isGuest, loading: authLoading } =
    useAuth()
  const [loginLoading, setLoginLoading] = useState(false)
  // Default Paris (parcours + catalogue) — don't wait on planner arrival.
  // Route city (depuis le planner) overrides; Sync ramène au séjour.
  // browse=true (depuis un séjour deal) → hero neutre, pas de ville forcée.
  const browseMode = route.params?.browse === true
  const routeCityInit = browseMode
    ? ''
    : route.params?.city?.trim().toLowerCase() || ''
  const seedCity = routeCityInit || peekWarmedActivityCity() || 'paris'
  const [citySlug, setCitySlug] = useState(() => seedCity)
  const cityConfirmed = useRef(true)
  const [tripReady, setTripReady] = useState(false)
  const loadGen = useRef(0)
  const authKey =
    user?.id ||
    (isGuest ? 'guest' : '') ||
    (session?.access_token ? 'session' : '')

  useEffect(() => {
    if (route.params?.browse === true) return
    const raw = route.params?.city?.trim()
    if (!raw) return
    const fromRoute = resolveActivityCitySlug({
      citySlug: raw,
      cityLabel: raw,
    })
    if (fromRoute && fromRoute !== citySlug) {
      cityConfirmed.current = true
      setCitySlug(fromRoute)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.city, route.params?.browse])

  const [adults] = useState(2)
  const [loadHintIdx, setLoadHintIdx] = useState(0)
  const warmBoot = peekCityActivities(seedCity, 2)
  const [loading, setLoading] = useState(() => !warmBoot?.items?.length)

  useEffect(() => {
    if (!loading || refreshing) return
    const t = setInterval(() => {
      setLoadHintIdx((i) => (i + 1) % LOAD_HINTS.length)
    }, 2200)
    return () => clearInterval(t)
  }, [loading, refreshing])
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Ville hors catalogue Viator — empty teaser, pas une erreur. */
  const [citySoon, setCitySoon] = useState(false)
  const [items, setItems] = useState<Record<string, unknown>[]>(
    () => warmBoot?.items || [],
  )
  const [header, setHeader] = useState<string | null>(null)
  const [fallbackHint, setFallbackHint] = useState<string | null>(null)
  const [sort, setSort] = useState<'recommended' | 'price' | 'rating'>('recommended')
  const [categories, setCategories] = useState<string[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [detail, setDetail] = useState<ActivityCardModel | null>(null)
  const [pendingBook, setPendingBook] = useState<ActivityCardModel | null>(null)
  const [askBooked, setAskBooked] = useState(false)
  const pendingRef = useRef<ActivityCardModel | null>(null)
  const draftFromRoute = route.params?.draftToken?.trim() || ''
  const plannedFromRoute = route.params?.plannedTripId?.trim() || ''
  const [activeTrip, setActiveTrip] = useState<{
    draftToken?: string
    plannedTripId?: string
    slug: string
    label: string
    outDate?: string | null
    retDate?: string | null
  } | null>(null)
  const [plannerCount, setPlannerCount] = useState(0)
  const [addedCodes, setAddedCodes] = useState<Set<string>>(new Set())
  const [addBusy, setAddBusy] = useState(false)
  const [addNotice, setAddNotice] = useState<string | null>(null)
  const [pendingAdd, setPendingAdd] = useState<ActivityCardModel | null>(null)
  const [tripPickerOpen, setTripPickerOpen] = useState(false)
  const didAutoCity = useRef(false)
  const listRef = useRef<FlatList<ActivityCardModel>>(null)
  useScrollToTop(listRef)
  const { isLiked, toggleLike, refresh: refreshLikes } = useLikedActivities()

  useEffect(() => {
    void refreshLikes()
  }, [refreshLikes])

  useEffect(() => {
    if (authLoading) return
    // Non connecté / aperçu logged-out : catalogue public + hero Paris (pas de séjour).
    if (!viewUser) {
      setActiveTrip(null)
      setPlannerCount(0)
      setAddedCodes(new Set())
      setTripReady(true)
      return
    }
    // Depuis un séjour deal (« Que faire ») : hero neutre, ne pas accrocher le planner.
    if (route.params?.browse === true) {
      setActiveTrip(null)
      setPlannerCount(0)
      setAddedCodes(new Set())
      setTripReady(true)
      didAutoCity.current = true
      cityConfirmed.current = true
      return
    }
    let cancelled = false
    didAutoCity.current = false
    setTripReady(false)
    const routeCity = route.params?.city?.trim().toLowerCase() || ''
    void (async () => {
      try {
        const applyItems = (items: unknown[] | null | undefined) => {
          const codes = new Set<string>()
          let n = 0
          for (const raw of items || []) {
            const it = raw as {
              item_type?: string
              status?: string
              meta?: { product_code?: string }
            }
            if (it.item_type && it.item_type !== 'activity') continue
            if (it.status === 'skipped') continue
            n += 1
            const code = it.meta?.product_code ? String(it.meta.product_code) : ''
            if (code) codes.add(code)
          }
          setPlannerCount(n)
          setAddedCodes(codes)
        }

        const lockCity = (slug: string) => {
          if (!slug) {
            didAutoCity.current = true
            cityConfirmed.current = true
            return
          }
          didAutoCity.current = true
          cityConfirmed.current = true
          setLastCitySlug(slug)
          setCitySlug((prev) => (prev === slug ? prev : slug))
        }

        // Redirect planner → Activités : params route font foi (voyage + ville).
        if (plannedFromRoute || draftFromRoute) {
          let draftToken = draftFromRoute || undefined
          let plannedTripId = plannedFromRoute || undefined

          // Paint hero immediately from route + caches (no network gate).
          const wsHit =
            (peekTravelWorkspacesCache() || []).find((w) => {
              if (
                plannedTripId &&
                String(w.planned_trip_id || '') === plannedTripId
              )
                return true
              if (draftToken && String(w.draft_token || '') === draftToken)
                return true
              return false
            }) || null
          let outDate: string | null = wsHit
            ? String(wsHit.out_date || '').slice(0, 10) || null
            : null
          let retDate: string | null = wsHit
            ? String(wsHit.ret_date || '').slice(0, 10) || null
            : null
          let destIata = parseAirportCodes(wsHit?.dest_iata)[0] || null
          let cityLabel: string | null =
            routeCity ||
            (wsHit?.city ? String(wsHit.city).trim() : null) ||
            null
          let citySlugHint: string | null = cityLabel

          let plannedStatus: string | null = null
          if (plannedTripId) {
            const cached =
              peekPlannedTrip(plannedTripId) ||
              (await hydratePlannedTrip(plannedTripId))
            if (cached) {
              plannedStatus = String(cached.status || '') || null
              const arrival = parseAirportCodes(cached.arrival_airport)[0] || ''
              destIata = destIata || arrival || null
              outDate =
                outDate ||
                String(cached.dates_depart?.[0]?.date || '').slice(0, 10) ||
                null
              retDate =
                retDate ||
                String(
                  cached.dates_retour?.[cached.dates_retour.length - 1]
                    ?.date || '',
                ).slice(0, 10) ||
                null
              if (!routeCity && !cityLabel) {
                cityLabel = arrival
                  ? cityDisplayNameFr(arrival)
                  : String(cached.name || '')
                      .replace(/^Weekend\s+/i, '')
                      .trim() || null
                citySlugHint = cityLabel
              }
            }
          }

          const routeTripPast =
            wsHit?.phase === 'past' ||
            plannedStatus === 'completed' ||
            plannedStatus === 'archived' ||
            !isActivityTripDatesActive(outDate, retDate)

          if (routeTripPast) {
            // Séjour terminé : ne pas forcer le hero — bascule sur un séjour actif.
          } else {
          const earlySlug = resolveActivityCitySlug({
            citySlug: routeCity || citySlugHint || cityLabel,
            cityLabel: cityLabel || routeCity || null,
            destIata: routeCity ? null : destIata,
          })
          const earlyKnown = ACTIVITY_CITY_OPTIONS_FR.find(
            (c) => c.slug === earlySlug,
          )
          const earlyLabel = String(
            earlyKnown?.label ||
              cityLabel ||
              (routeCity ? activityDestinationLabelFr(routeCity) : null) ||
              activityDestinationLabelFr(earlySlug),
          )
          if (cancelled) return
          setActiveTrip({
            draftToken,
            plannedTripId,
            slug: earlySlug,
            label: earlyLabel,
            outDate,
            retDate,
          })
          lockCity(earlySlug)
          setTripReady(true)

          // Refine network + items in parallel after hero paint.
          const isDevTrip =
            Boolean(plannedTripId) &&
            __DEV__ &&
            String(plannedTripId).startsWith('dev-trip-')

          const refine = async () => {
            let next: ActiveTripHero = {
              draftToken,
              plannedTripId,
              slug: earlySlug,
              label: earlyLabel,
              outDate,
              retDate,
            }
            if (plannedTripId && !isDevTrip) {
              try {
                const trip = await getPlannedTripCached(plannedTripId)
                next = refineActiveTripFromPlanned(next, trip)
              } catch {
                /* keep early hero */
              }
            } else if (plannedTripId && isDevTrip) {
              const guest = getGuestTrip(plannedTripId)
              if (guest) next = refineActiveTripFromPlanned(next, guest)
            }

            if (draftToken) {
              const remembered = await listRememberedTrips()
              const rememberedHit = remembered.find(
                (t) => t.draft_token === draftToken,
              )
              if (!routeCity && rememberedHit?.city && !next.slug) {
                const city = String(rememberedHit.city).trim()
                next = {
                  ...next,
                  slug: resolveActivityCitySlug({
                    citySlug: city,
                    cityLabel: city,
                    destIata: null,
                  }),
                  label: city,
                }
              }
              if (!next.outDate || !next.retDate || !next.plannedTripId) {
                const row = await getApi()
                  .getMyTrip(draftToken)
                  .catch(() => null)
                if (row) {
                  const pl = (row.payload || {}) as Record<string, unknown>
                  const fl = (pl.flight || {}) as Record<string, unknown>
                  next = {
                    ...next,
                    plannedTripId:
                      next.plannedTripId ||
                      (row.source_planned_trip_id
                        ? String(row.source_planned_trip_id)
                        : undefined),
                    outDate:
                      next.outDate ||
                      String(row.out_date || '').slice(0, 10) ||
                      null,
                    retDate:
                      next.retDate ||
                      String(row.ret_date || '').slice(0, 10) ||
                      null,
                  }
                  if (!routeCity && !plannedFromRoute) {
                    const cityLabel2 =
                      String(
                        row.city_name || pl.city || next.label || '',
                      ).trim() || null
                    const dest =
                      String(
                        fl.destination_iata ||
                          pl.destination ||
                          pl.dest_iata ||
                          row.dest_iata ||
                          '',
                      ).trim() || null
                    const slug2 = resolveActivityCitySlug({
                      citySlug:
                        typeof pl.city_slug === 'string'
                          ? pl.city_slug
                          : cityLabel2,
                      cityLabel: cityLabel2,
                      destIata: dest,
                    })
                    const known2 = ACTIVITY_CITY_OPTIONS_FR.find(
                      (c) => c.slug === slug2,
                    )
                    next = {
                      ...next,
                      slug: slug2,
                      label: String(
                        known2?.label ||
                          cityLabel2 ||
                          activityDestinationLabelFr(slug2),
                      ),
                    }
                  }
                }
              }
            }
            return next
          }

          const [refined] = await Promise.all([
            refine(),
            (async () => {
              const owner = pickTripItemOwner({
                draftToken,
                plannedTripId,
              })
              if (
                hasTripItemOwner(owner) &&
                !(
                  plannedTripId &&
                  String(plannedTripId).startsWith('dev-trip-')
                )
              ) {
                const itemsRes = await getApi()
                  .listTripItems(owner)
                  .catch(() => null)
                if (!cancelled) applyItems(itemsRes?.items)
              } else if (!cancelled) {
                setPlannerCount(0)
                setAddedCodes(new Set())
              }
            })(),
            draftToken
              ? rememberTrip({
                  draft_token: draftToken,
                  city: earlySlug,
                }).catch(() => undefined)
              : Promise.resolve(),
          ])
          if (cancelled) return
          if (!isActivityTripDatesActive(refined.outDate, refined.retDate)) {
            setActiveTrip(null)
            // Fall through → prochain séjour actif
          } else {
            setActiveTrip(refined)
            if (refined.slug) lockCity(refined.slug)
            return
          }
          } // end !routeTripPast
        }

        // Ouverture libre : reprendre le planner actif + sa ville d’arrivée.
        const local: TravelWorkspace[] = []
        if (__DEV__) {
          local.push(...listGuestTrips().map(tripAsWorkspace))
        }
        const [remembered, diskWs] = await Promise.all([
          listRememberedTrips(),
          hydrateTravelWorkspacesCache(),
        ])
        if (cancelled) return
        local.push(...remembered.map(rememberedAsWorkspace))

        // Hero ASAP depuis disque / mémoire (dernier planner) — zéro réseau.
        const earlyRemote =
          peekTravelWorkspacesCache() ||
          (Array.isArray(diskWs) ? diskWs : null) ||
          []
        const earlyTop = pickActivitySwitcherWorkspace([
          ...earlyRemote,
          ...local,
        ])
        if (earlyTop) {
          const earlyHero = activeTripFromWorkspace(earlyTop)
          if (earlyHero.slug) lockCity(earlyHero.slug)
          setActiveTrip(earlyHero)
          // Compteur / refine peuvent attendre — le chrome hero est déjà là.
          setTripReady(true)
        }

        let remote: TravelWorkspace[] = []
        const loadRemote = async () => {
          try {
            const rows = await listTravelWorkspacesCached()
            return Array.isArray(rows) ? rows : []
          } catch (e) {
            const msg = e instanceof Error ? e.message : ''
            if (/401|403|auth|UNAUTHORIZED/i.test(msg)) {
              await auth.refreshAccessToken()
              try {
                const rows = await listTravelWorkspacesCached({ force: true })
                return Array.isArray(rows) ? rows : []
              } catch {
                /* fall through */
              }
            }
            try {
              const legacy = await getApi().listPlannedTrips()
              return (Array.isArray(legacy) ? legacy : []).map(tripAsWorkspace)
            } catch {
              return []
            }
          }
        }
        remote = await loadRemote()
        if (cancelled) return

        const top = pickActivitySwitcherWorkspace([
          ...remote,
          ...earlyRemote,
          ...local,
        ])
        if (top) {
          let hero = activeTripFromWorkspace(top)
          if (hero.slug) lockCity(hero.slug)
          setActiveTrip(hero)
          setTripReady(true)

          const draftToken = hero.draftToken
          let plannedTripId = hero.plannedTripId

          // Refine + items en parallèle — n’bloque plus le hero.
          const isDevTrip =
            Boolean(plannedTripId) &&
            __DEV__ &&
            String(plannedTripId).startsWith('dev-trip-')

          const refineTrip = async () => {
            if (!plannedTripId || isDevTrip) {
              if (isDevTrip && plannedTripId) {
                const guest = getGuestTrip(plannedTripId)
                if (guest) return refineActiveTripFromPlanned(hero, guest)
              }
              // Draft seul sans dates hub → un getMyTrip léger.
              if (draftToken && (!hero.outDate || !hero.retDate || !plannedTripId)) {
                const row = await getApi().getMyTrip(draftToken).catch(() => null)
                if (!row) return hero
                plannedTripId =
                  plannedTripId ||
                  (row.source_planned_trip_id
                    ? String(row.source_planned_trip_id)
                    : undefined)
                const pl = (row.payload || {}) as Record<string, unknown>
                const fl = (pl.flight || {}) as Record<string, unknown>
                if (!plannedTripId) {
                  const cityLabel =
                    String(row.city_name || pl.city || top.city || '').trim() ||
                    null
                  const citySlugHint =
                    typeof pl.city_slug === 'string' ? pl.city_slug : cityLabel
                  const destIata =
                    String(
                      fl.destination_iata ||
                        pl.destination ||
                        pl.dest_iata ||
                        row.dest_iata ||
                        '',
                    ).trim() || null
                  const slug = resolveActivityCitySlug({
                    citySlug: citySlugHint || cityLabel,
                    cityLabel,
                    destIata,
                  })
                  const known = ACTIVITY_CITY_OPTIONS_FR.find(
                    (c) => c.slug === slug,
                  )
                  return {
                    ...hero,
                    draftToken,
                    plannedTripId,
                    slug,
                    label: String(
                      known?.label ||
                        cityLabel ||
                        activityDestinationLabelFr(slug),
                    ),
                    outDate:
                      String(row.out_date || '').slice(0, 10) ||
                      hero.outDate ||
                      null,
                    retDate:
                      String(row.ret_date || '').slice(0, 10) ||
                      hero.retDate ||
                      null,
                  }
                }
                return {
                  ...hero,
                  plannedTripId,
                  outDate:
                    String(row.out_date || '').slice(0, 10) ||
                    hero.outDate ||
                    null,
                  retDate:
                    String(row.ret_date || '').slice(0, 10) ||
                    hero.retDate ||
                    null,
                }
              }
              return hero
            }

            const cached =
              peekPlannedTrip(plannedTripId) ||
              (await hydratePlannedTrip(plannedTripId))
            if (cached) {
              hero = refineActiveTripFromPlanned(hero, cached)
            }
            try {
              const trip = await getPlannedTripCached(plannedTripId)
              return refineActiveTripFromPlanned(hero, trip)
            } catch {
              return hero
            }
          }

          const loadItems = async (tripHero: ActiveTripHero) => {
            const owner = pickTripItemOwner({
              draftToken: tripHero.draftToken,
              plannedTripId: tripHero.plannedTripId,
            })
            if (
              hasTripItemOwner(owner) &&
              !(
                tripHero.plannedTripId &&
                String(tripHero.plannedTripId).startsWith('dev-trip-')
              )
            ) {
              const itemsRes = await getApi()
                .listTripItems(owner)
                .catch(() => null)
              if (!cancelled) applyItems(itemsRes?.items)
            } else if (!cancelled) {
              setPlannerCount(0)
              setAddedCodes(new Set())
            }
          }

          const [refined] = await Promise.all([
            refineTrip(),
            loadItems(hero),
            draftToken
              ? rememberTrip({
                  draft_token: draftToken,
                  city: hero.slug,
                }).catch(() => undefined)
              : Promise.resolve(),
          ])
          if (cancelled) return
          if (!isActivityTripDatesActive(refined.outDate, refined.retDate)) {
            setActiveTrip(null)
            setPlannerCount(0)
            setAddedCodes(new Set())
          } else if (
            refined.slug !== hero.slug ||
            refined.label !== hero.label ||
            refined.outDate !== hero.outDate ||
            refined.retDate !== hero.retDate ||
            refined.plannedTripId !== hero.plannedTripId
          ) {
            setActiveTrip(refined)
            if (refined.slug) lockCity(refined.slug)
          }
        } else if (!cancelled) {
          setActiveTrip(null)
          setPlannerCount(0)
          setAddedCodes(new Set())
        }
      } finally {
        if (!cancelled) setTripReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    draftFromRoute,
    plannedFromRoute,
    route.params?.city,
    authKey,
    authLoading,
    viewUser,
  ])

  useEffect(() => {
    setSearchQuery('')
  }, [citySlug])

  const cards = useMemo(() => {
    const matched = items.filter(
      (r) =>
        activityMatchesCategories(r, categories) &&
        activityMatchesSearchQuery(r, searchQuery),
    )
    let list = matched.map((r) => toActivityCardModel(r, adults))
    if (sort === 'price') {
      list = [...list].sort((a, b) => {
        const pa = a.priceLabel ? parseInt(a.priceLabel.replace(/\D/g, ''), 10) : 9999
        const pb = b.priceLabel ? parseInt(b.priceLabel.replace(/\D/g, ''), 10) : 9999
        return pa - pb
      })
    } else if (sort === 'rating') {
      list = [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0))
    }
    return list
  }, [items, adults, sort, categories, searchQuery])

  const loadCity = useCallback(
    async (slug: string, opts?: { silent?: boolean }) => {
      if (!slug) return
      const gen = ++loadGen.current
      setLastCitySlug(slug)
      let warm = peekCityActivities(slug, adults)
      if (!warm?.items?.length) {
        warm = (await hydrateCityActivities(slug, adults)) || null
        if (gen !== loadGen.current) return
      }
      if (warm?.ok && Array.isArray(warm.items) && warm.items.length) {
        setItems(warm.items)
        setLoading(false)
      } else if (!opts?.silent) {
        setLoading(true)
      }
      setError(null)
      setCitySoon(false)
      setHeader(null)
      setFallbackHint(null)
      try {
        const res = await getCityActivitiesCached(slug, adults, () =>
          fetchCityActivitiesPublic(slug, adults),
        )
        if (gen !== loadGen.current) return
        if (!res.ok) {
          if (res.error === 'unknown_city') {
            setItems([])
            setCitySoon(true)
            setError(null)
            return
          }
          const msg =
            String(res.error || '').includes('401') ||
            String(res.error || '').includes('UNAUTHORIZED')
              ? 'Catalogue activités indisponible'
              : tripItemsErrorLabelFr(res.error) || 'Chargement impossible'
          throw new Error(msg)
        }
        setCitySoon(false)
        setItems(Array.isArray(res.items) ? res.items : [])
      } catch (e) {
        if (gen !== loadGen.current) return
        setError(tripItemsErrorLabelFr(e instanceof Error ? e.message : 'Erreur'))
        if (!warm?.items?.length) setItems([])
      } finally {
        if (gen === loadGen.current) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [adults],
  )

  // Paris (or route city) loads immediately — don't wait on tripReady/planner.
  useEffect(() => {
    const slug = citySlug || 'paris'
    if (!citySlug) {
      cityConfirmed.current = true
      setCitySlug('paris')
      return
    }
    void loadCity(slug)
  }, [citySlug, loadCity])

  useEffect(() => {
    pendingRef.current = pendingBook
  }, [pendingBook])

  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state === 'active' && pendingRef.current) setAskBooked(true)
    }
    const sub = AppState.addEventListener('change', onChange)
    return () => sub.remove()
  }, [])

  const track = (event: string, card?: ActivityCardModel | null) => {
    void getApi()
      .trackActivityEvent({
        domain: 'activity',
        event,
        surface: 'tab',
        platform: eventPlatform(),
        meta: card ? { product_code: card.productCode } : undefined,
      })
      .catch(() => undefined)
  }

  const onBook = (card: ActivityCardModel) => {
    const url = canonicalViatorProductUrl(card.productUrl, {
      productCode: card.productCode,
    })
    if (!url) return
    setPendingBook(card)
    track('book_click', card)
    openInAppBrowser(navigation, url, card.title)
  }

  const bindActiveTrip = async (target: ActivityPlannerTarget) => {
    if (!isActivityTripDatesActive(target.outDate, target.retDate)) {
      setActiveTrip(null)
      return
    }
    const tripSlug = resolveActivityCitySlug({
      citySlug: target.city || null,
      cityLabel: target.city || target.label,
      destIata: target.destIata || null,
    })
    const known = ACTIVITY_CITY_OPTIONS_FR.find((c) => c.slug === tripSlug)
    const label =
      target.label ||
      String(known?.label || target.city || activityDestinationLabelFr(tripSlug))
    setActiveTrip({
      draftToken: target.draftToken,
      plannedTripId: target.plannedTripId,
      slug: tripSlug || citySlug || 'voyage',
      label,
      outDate: target.outDate || null,
      retDate: target.retDate || null,
    })
    if (target.draftToken) {
      await rememberTrip({
        draft_token: target.draftToken,
        city: tripSlug || citySlug || null,
      })
    }
    if (tripSlug && tripSlug !== citySlug) {
      setCitySlug(tripSlug)
    }
    try {
      const res = await getApi().listTripItems(
        pickTripItemOwner({
          draftToken: target.draftToken,
          plannedTripId: target.plannedTripId,
        }),
      )
      const codes = new Set<string>()
      let count = 0
      for (const raw of res.items || []) {
        const it = raw as {
          item_type?: string
          status?: string
          meta?: { product_code?: string }
        }
        if (it.item_type && it.item_type !== 'activity') continue
        if (it.status === 'skipped') continue
        count += 1
        const code = it.meta?.product_code ? String(it.meta.product_code) : ''
        if (code) codes.add(code)
      }
      setPlannerCount(count)
      setAddedCodes(codes)
    } catch {
      setPlannerCount(0)
      setAddedCodes(new Set())
    }
  }

  const promptLogin = useCallback(async () => {
    setLoginLoading(true)
    const { error } = await signInWithGoogle()
    if (error && __DEV__) console.warn('[auth] signIn', error.message)
    setLoginLoading(false)
  }, [signInWithGoogle])

  const networkErrorFr = (e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e || '')
    if (/fetch failed|network request failed|failed to fetch|networkerror/i.test(msg)) {
      return 'Connexion impossible. Vérifie le réseau / le backend, puis réessaie.'
    }
    return msg || 'Ajout impossible'
  }

  const confirmAddToTarget = async (
    target: ActivityPlannerTarget,
    cardOverride?: ActivityCardModel | null,
  ) => {
    const card = cardOverride || pendingAdd
    if (!card) return
    const owner = pickTripItemOwner({
      draftToken: target.draftToken,
      plannedTripId: target.plannedTripId,
    })
    if (!hasTripItemOwner(owner)) {
      setAddNotice(ACTIVITY_NO_PLANNER_TO_ADD_FR)
      return
    }
    setAddBusy(true)
    try {
      await getApi().addTripItem({
        product_code: card.productCode,
        title: card.title,
        product_url: card.productUrl,
        photo_url: card.photoUrl || null,
        ...owner,
        platform: eventPlatform(),
        surface: 'tab',
      })
      track('add', card)
      setPlannerCount((n) => n + 1)
      await bindActiveTrip(target)
      // Après reload items : garder le code même si meta API est en retard.
      if (card.productCode) {
        setAddedCodes((prev) => new Set(prev).add(card.productCode))
      }
      setAddNotice(
        `${ACTIVITY_ADDED_TO_PLANNER_FR(target.label)}. ${ACTIVITY_KEEP_ADDING_FR}`,
      )
      setPendingAdd(null)
      setDetail(null)
    } catch (e) {
      setAddNotice(networkErrorFr(e))
    } finally {
      setAddBusy(false)
    }
  }

  const onAddToPlanner = (card: ActivityCardModel) => {
    if (!viewUser) {
      void promptLogin()
      return
    }
    setAddNotice(null)
    setTripPickerOpen(false)
    // Déjà sur un planner (ex. Prague depuis TripDetail) → ajout direct, pas de fetch séjours.
    const owner = pickTripItemOwner({
      draftToken: activeTrip?.draftToken,
      plannedTripId: activeTrip?.plannedTripId,
    })
    if (activeTrip && hasTripItemOwner(owner)) {
      void confirmAddToTarget(
        {
          plannedTripId: activeTrip.plannedTripId,
          draftToken: activeTrip.draftToken,
          label: activeTrip.label,
          city: activeTrip.slug,
          outDate: activeTrip.outDate,
          retDate: activeTrip.retDate,
        },
        card,
      )
      return
    }
    setPendingAdd(card)
  }

  const openPlanner = () => {
    if (activeTrip?.plannedTripId) {
      navigation.navigate('TripDetail', { tripId: activeTrip.plannedTripId })
      return
    }
    if (activeTrip?.draftToken) {
      navigation.navigate('TripSummary', { draftToken: activeTrip.draftToken })
      return
    }
    navigation.navigate('Main', { screen: 'Planner' })
  }

  const onRefresh = () => {
    setRefreshing(true)
    if (citySlug) void loadCity(citySlug, { silent: true })
    else setRefreshing(false)
  }

  return (
    <View style={styles.root}>
      <ScreenBackground />
      <FlatList
        ref={listRef}
        data={cards}
        keyExtractor={(c) => c.productCode || c.title}
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingHorizontal: spacing.xl,
          paddingBottom: insets.bottom + 120,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <TabScreenHeader
              kicker={t('activities.kicker')}
              title={t('activities.title')}
              subtitle={t('activities.subtitle')}
            />

            {!viewUser ? (
              <Pressable
                onPress={() => void promptLogin()}
                disabled={loginLoading}
                style={({ pressed }) => [
                  styles.guestBanner,
                  pressed && { opacity: 0.92 },
                ]}
              >
                <View style={styles.guestBannerCopy}>
                  <Text style={styles.guestBannerKicker}>COMPTE</Text>
                  <Text style={styles.guestBannerTitle}>
                    Connecte-toi pour lier un séjour
                  </Text>
                  <Text style={styles.guestBannerSub}>
                    Le catalogue reste ouvert — like et ajout au planner après login.
                  </Text>
                </View>
                <Text style={styles.guestBannerCta}>
                  {loginLoading ? '…' : 'Google'}
                </Text>
              </Pressable>
            ) : null}

            {activeTrip &&
            !browseMode &&
            isActivityTripDatesActive(activeTrip.outDate, activeTrip.retDate) ? (
              <ActivityTripHero
                mode="active"
                cityLabel={activeTrip.label}
                plannerCount={plannerCount}
                outDate={activeTrip.outDate}
                retDate={activeTrip.retDate}
                showSyncCity={
                  Boolean(activeTrip.slug && citySlug && activeTrip.slug !== citySlug)
                }
                onSyncCity={() => setCitySlug(activeTrip.slug)}
                onOpenPlanner={openPlanner}
                onChangeTrip={() => {
                  setPendingAdd(null)
                  setTripPickerOpen(true)
                }}
              />
            ) : (
              <ActivityTripHero
                mode="empty"
                // Browse depuis un séjour : hero neutre (pas de ville affichée).
                cityLabel={
                  browseMode
                    ? ''
                    : activityDestinationLabelFr(citySlug || 'paris')
                }
                onBrowseTrips={() => navigation.navigate('Deals')}
                onChooseTrip={() => {
                  if (!viewUser) {
                    void promptLogin()
                    return
                  }
                  setPendingAdd(null)
                  setTripPickerOpen(true)
                }}
              />
            )}

            {addNotice ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{addNotice}</Text>
                {activeTrip && addNotice.startsWith('Ajouté') ? (
                  <Pressable onPress={openPlanner}>
                    <Text style={styles.noticeLink}>{ACTIVITY_SEE_PLANNER_FR}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            <Text style={styles.label}>Ville</Text>
            <View style={{ marginBottom: spacing.md }}>
              <ActivityCityPicker
                valueSlug={citySlug || 'paris'}
                valueLabel={
                  activeTrip && activeTrip.slug === citySlug
                    ? activeTrip.label
                    : activityDestinationLabelFr(citySlug || 'paris')
                }
                onChange={(city) => {
                  setCitySlug(city.slug || 'paris')
                }}
              />
            </View>

            <View style={styles.searchShell}>
              <View style={styles.searchIconWrap} accessibilityElementsHidden>
                <View style={styles.searchIconCircle} />
                <View style={styles.searchIconHandle} />
              </View>
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={ACTIVITY_SEARCH_PLACEHOLDER_CITY_FR(
                  activityDestinationLabelFr(citySlug),
                )}
                placeholderTextColor={colors.muted}
                style={styles.searchInput}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                accessibilityLabel="Rechercher une activité"
              />
              {searchQuery ? (
                <Pressable
                  onPress={() => setSearchQuery('')}
                  hitSlop={8}
                  style={styles.searchClearBtn}
                  accessibilityLabel="Effacer la recherche"
                >
                  <Text style={styles.searchClearX}>×</Text>
                </Pressable>
              ) : (
                <View style={styles.searchClearSpacer} />
              )}
            </View>
            {searchQuery.trim() ? (
              <Text style={styles.searchHint}>
                {cards.length === 0
                  ? `Aucun résultat pour « ${searchQuery.trim()} »`
                  : `${cards.length} résultat${cards.length > 1 ? 's' : ''} à ${activityDestinationLabelFr(citySlug)}`}
              </Text>
            ) : null}

            <View style={styles.catBlock}>
              <View style={styles.catHeader}>
                <View>
                  <Text style={styles.catKicker}>AFFINER</Text>
                  <Text style={styles.catTitle}>Catégories</Text>
                </View>
                {categories.length ? (
                  <Pressable onPress={() => setCategories([])} hitSlop={8}>
                    <Text style={styles.catClear}>Toutes</Text>
                  </Pressable>
                ) : null}
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.catRail}
              >
                {ACTIVITY_CATEGORY_TAGS_FR.map((t) => {
                  const on = categories.includes(t.id)
                  return (
                    <Pressable
                      key={t.id}
                      onPress={() =>
                        setCategories((prev) =>
                          toggleActivityCategory(prev, t.id),
                        )
                      }
                      style={[styles.catCard, on && styles.catCardOn]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      <View
                        style={[styles.catIcon, on && styles.catIconOn]}
                      >
                        <Text style={styles.catEmoji}>{t.emoji}</Text>
                      </View>
                      <Text
                        style={[styles.catLabel, on && styles.catLabelOn]}
                        numberOfLines={2}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </ScrollView>
            </View>

            {header ? <Text style={styles.count}>{header}</Text> : null}
            {fallbackHint ? (
              <View style={styles.hintBox}>
                <Text style={styles.hintText}>{fallbackHint}</Text>
              </View>
            ) : null}

            {!loading && !error && cards.length > 0 ? (
              <View style={styles.countRow}>
                <Text style={styles.count}>
                  {cards.length} activité{cards.length > 1 ? 's' : ''}
                </Text>
                <View style={styles.sortRowCompact}>
                  {(
                    Object.keys(ACTIVITY_SORT_LABEL_FR) as Array<
                      keyof typeof ACTIVITY_SORT_LABEL_FR
                    >
                  ).map((k) => (
                    <Pressable
                      key={k}
                      onPress={() => setSort(k)}
                      style={[styles.sortChipSm, sort === k && styles.sortChipActive]}
                    >
                      <Text
                        style={[
                          styles.sortChipTextSm,
                          sort === k && styles.sortChipTextActive,
                        ]}
                      >
                        {ACTIVITY_SORT_LABEL_FR[k]}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {loading && !refreshing && cards.length === 0 ? (
              <ActivitiesCatalogSkeleton
                status={
                  citySlug
                    ? [
                        `Activités à ${activityDestinationLabelFr(citySlug)}…`,
                        `On déniche le meilleur à ${activityDestinationLabelFr(citySlug)}…`,
                        `Presque prêt pour ${activityDestinationLabelFr(citySlug)}…`,
                      ][loadHintIdx % 3]
                    : LOAD_HINTS[loadHintIdx]
                }
              />
            ) : null}
          </View>
        }
        renderItem={({ item: c }) => (
            <ActivityCard
              card={c}
              onPress={() => setDetail(c)}
              onBook={() => onBook(c)}
              onAdd={() => onAddToPlanner(c)}
              addLabel={ACTIVITY_ADD_TO_PLANNER_FR}
              addDisabled={addBusy}
              liked={isLiked(c.productCode)}
              onToggleLike={() => {
                if (!viewUser) {
                  void promptLogin()
                  return
                }
                void toggleLike(c)
              }}
              added={Boolean(c.productCode && addedCodes.has(c.productCode))}
            />
        )}
        ListEmptyComponent={
          loading ? null : error ? (
            <View style={[styles.emptyCard, shadow.soft]}>
              <Text style={styles.emptyTitle}>Oups</Text>
              <Text style={styles.emptyBody}>{error}</Text>
              <Pressable
                onPress={() => void loadCity(citySlug || 'paris')}
                style={styles.retryBtn}
              >
                <Text style={styles.retryText}>{ACTIVITY_EMPTY_RETRY_FR}</Text>
              </Pressable>
            </View>
          ) : (
            (() => {
              const filtered = !citySoon && items.length > 0
              const cityLabel = activityDestinationLabelFr(citySlug)
              const title = filtered
                ? ACTIVITY_EMPTY_FILTERS_TITLE_FR
                : citySoon
                  ? ACTIVITY_EMPTY_UNKNOWN_CITY_TITLE_FR
                  : ACTIVITY_EMPTY_TITLE_FR(cityLabel)
              const body = filtered
                ? ACTIVITY_EMPTY_FILTERS_BODY_FR
                : citySoon
                  ? ACTIVITY_EMPTY_UNKNOWN_CITY_BODY_FR
                  : ACTIVITY_EMPTY_BODY_FR
              return (
                <ImageBackground
                  source={{
                    uri: cityImageUrl(cityLabel || citySlug || null),
                  }}
                  style={[styles.emptyHero, shadow.soft]}
                  imageStyle={styles.emptyHeroImage}
                >
                  <LinearGradient
                    colors={[
                      'rgba(20,12,8,0.28)',
                      'rgba(20,12,8,0.55)',
                      'rgba(20,12,8,0.92)',
                    ]}
                    locations={[0, 0.4, 1]}
                    style={styles.emptyHeroOverlay}
                  >
                    <Text style={styles.emptyKicker}>
                      {ACTIVITY_EMPTY_KICKER_FR}
                    </Text>
                    <Text style={styles.emptyHeroTitle}>{title}</Text>
                    <Text style={styles.emptyHeroBody}>{body}</Text>
                    <View style={styles.emptyActions}>
                      {filtered ? (
                        <Pressable
                          onPress={() => {
                            setCategories([])
                            setSearchQuery('')
                          }}
                          style={({ pressed }) => [
                            styles.emptyBtnPrimary,
                            pressed && { opacity: 0.92 },
                          ]}
                        >
                          <Text style={styles.emptyBtnPrimaryText}>
                            {ACTIVITY_EMPTY_CLEAR_FILTERS_FR}
                          </Text>
                        </Pressable>
                      ) : (
                        <>
                          <Pressable
                            onPress={() =>
                              listRef.current?.scrollToOffset({
                                offset: 0,
                                animated: true,
                              })
                            }
                            style={({ pressed }) => [
                              styles.emptyBtnPrimary,
                              pressed && { opacity: 0.92 },
                            ]}
                          >
                            <Text style={styles.emptyBtnPrimaryText}>
                              {ACTIVITY_EMPTY_CHANGE_CITY_FR}
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() => navigation.navigate('Deals')}
                            style={({ pressed }) => [
                              styles.emptyBtnGhost,
                              pressed && { opacity: 0.9 },
                            ]}
                          >
                            <Text style={styles.emptyBtnGhostText}>
                              {ACTIVITY_EMPTY_SEE_SEJOURS_FR}
                            </Text>
                          </Pressable>
                        </>
                      )}
                    </View>
                  </LinearGradient>
                </ImageBackground>
              )
            })()
          )
        }
        showsVerticalScrollIndicator={false}
      />

      <ActivityDetailSheet
        visible={!!detail}
        card={detail}
        adults={adults}
        addBusy={addBusy}
        alreadyAdded={Boolean(
          detail?.productCode && addedCodes.has(detail.productCode),
        )}
        addLabel={ACTIVITY_ADD_TO_PLANNER_FR}
        onBook={(c) => onBook(c)}
        onAdd={(c) => onAddToPlanner(c)}
        onClose={() => setDetail(null)}
      />

      <ActivityPlannerPicker
        visible={Boolean(pendingAdd) || tripPickerOpen}
        busy={addBusy}
        preferredPlannedTripId={activeTrip?.plannedTripId}
        preferredDraftToken={activeTrip?.draftToken}
        title={pendingAdd ? undefined : ACTIVITY_CHOOSE_TRIP_FR}
        titleAccent={pendingAdd ? undefined : ACTIVITY_CHOOSE_TRIP_ACCENT_FR}
        hint={
          pendingAdd
            ? undefined
            : ACTIVITY_SWITCH_TRIP_HINT_FR
        }
        onClose={() => {
          if (addBusy) return
          setPendingAdd(null)
          setTripPickerOpen(false)
        }}
        onPick={(target) => {
          if (pendingAdd) {
            void confirmAddToTarget(target)
            return
          }
          void (async () => {
            await bindActiveTrip(target)
            setTripPickerOpen(false)
          })()
        }}
        onOpenPlanner={() => {
          setPendingAdd(null)
          setTripPickerOpen(false)
          navigation.navigate('Main', { screen: 'Planner' })
        }}
        onSignIn={() => {
          setPendingAdd(null)
          setTripPickerOpen(false)
          navigation.navigate('Main', { screen: 'Profile' })
        }}
      />

      <Modal visible={askBooked && !!pendingBook} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={[styles.modalCard, shadow.soft]}>
            <Text style={styles.modalTitle}>
              {ACTIVITY_BOOKED_PROMPT_FR(pendingBook?.title || 'cette activité')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                style={[styles.modalCta, { flex: 1, backgroundColor: colors.success }]}
                onPress={() => {
                  track('booked_yes', pendingBook)
                  setPendingBook(null)
                  setAskBooked(false)
                }}
              >
                <Text style={styles.modalCtaText}>Oui</Text>
              </Pressable>
              <Pressable
                style={[styles.modalSecondary, { flex: 1 }]}
                onPress={() => {
                  track('booked_no', pendingBook)
                  setPendingBook(null)
                  setAskBooked(false)
                }}
              >
                <Text style={styles.modalSecondaryText}>Pas encore</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  header: { marginBottom: spacing.lg, gap: 4 },
  guestBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: spacing.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryMuted,
  },
  guestBannerCopy: { flex: 1, minWidth: 0 },
  guestBannerKicker: {
    fontFamily: fonts.extrabold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: colors.primary,
    marginBottom: 2,
  },
  guestBannerTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 14,
    color: colors.ink,
    letterSpacing: -0.2,
  },
  guestBannerSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.inkSoft,
    marginTop: 2,
    lineHeight: 16,
  },
  guestBannerCta: {
    fontFamily: fonts.extrabold,
    fontSize: 12,
    color: colors.ink,
    backgroundColor: colors.white,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  topCopy: { flex: 1, minWidth: 0, paddingRight: 4 },
  loadingKicker: {
    fontFamily: fonts.extrabold,
    fontSize: 11,
    letterSpacing: 1.2,
    color: colors.primary,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  loadingStatus: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.inkSoft,
    marginBottom: 16,
    letterSpacing: -0.2,
  },
  skeletonBlock: { marginTop: 8, marginBottom: 8 },
  skeletonCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  skeletonHero: {
    height: SKELETON_HERO_H,
    backgroundColor: colors.primaryMuted,
  },
  skeletonBody: { padding: 14, gap: 10 },
  skeletonLine: {
    height: 13,
    borderRadius: 7,
    backgroundColor: colors.primarySoft,
  },
  skeletonMetaRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  skeletonChip: {
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
  },
  skeletonCta: {
    marginTop: 6,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.primaryMuted,
  },
  kicker: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1.4,
    color: colors.primary,
    marginBottom: 2,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 32,
    letterSpacing: -1,
    color: colors.ink,
    includeFontPadding: false,
  },
  subtitle: {
    marginTop: 6,
    marginBottom: 12,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.muted,
    includeFontPadding: false,
  },
  noticeBox: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryMuted,
    padding: 12,
    marginBottom: spacing.md,
    gap: 6,
  },
  noticeText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.primaryInk,
  },
  noticeLink: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primary,
    textDecorationLine: 'underline',
  },
  catBlock: {
    marginBottom: spacing.md,
  },
  catHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  catKicker: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 1.2,
    color: colors.primary,
    marginBottom: 2,
  },
  catTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 14,
    color: colors.ink,
    letterSpacing: -0.2,
  },
  catClear: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.primary,
  },
  catRail: {
    gap: 8,
    paddingRight: 8,
  },
  catCard: {
    width: 124,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  catCardOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  catIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catIconOn: {
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  catEmoji: {
    fontSize: 15,
    lineHeight: 18,
  },
  catLabel: {
    fontFamily: fonts.extrabold,
    fontSize: 12,
    color: colors.ink,
    lineHeight: 15,
  },
  catLabelOn: {
    color: colors.white,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.ink,
  },
  searchShell: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    marginBottom: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.white,
    minHeight: 48,
    paddingLeft: 12,
    paddingRight: 6,
    gap: 8,
  },
  searchIconWrap: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchIconCircle: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.muted,
  },
  searchIconHandle: {
    position: 'absolute',
    width: 7,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.muted,
    right: 1,
    bottom: 2,
    transform: [{ rotate: '45deg' }],
  },
  searchInput: {
    flex: 1,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.ink,
  },
  searchClearBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchClearX: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 22,
    color: colors.primaryInk,
    marginTop: -1,
  },
  searchClearSpacer: { width: 8 },
  searchHint: {
    marginTop: -8,
    marginBottom: spacing.md,
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: colors.muted,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: spacing.sm,
    marginTop: 4,
  },
  count: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.inkSoft,
    flexShrink: 1,
  },
  sortRowCompact: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sortChipSm: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  sortChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryMuted,
  },
  sortChipTextSm: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: colors.muted,
  },
  sortChipTextActive: { color: colors.primaryInk },
  hintBox: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryMuted,
  },
  hintText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.primaryInk,
  },
  emptyCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    alignItems: 'center',
    gap: 8,
  },
  emptyHero: {
    minHeight: 220,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  emptyHeroImage: {
    borderRadius: radius.lg,
  },
  emptyHeroOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: spacing.lg,
    minHeight: 220,
    gap: 6,
  },
  emptyKicker: {
    fontFamily: fonts.extrabold,
    fontSize: 10,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.7)',
    marginBottom: 2,
  },
  emptyHeroTitle: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.white,
    letterSpacing: -0.3,
    lineHeight: 26,
  },
  emptyHeroBody: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: 'rgba(255,255,255,0.82)',
    lineHeight: 20,
    marginTop: 2,
  },
  emptyActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  emptyBtnPrimary: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 40,
    justifyContent: 'center',
  },
  emptyBtnPrimaryText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.ink,
  },
  emptyBtnGhost: {
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 40,
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  emptyBtnGhostText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.white,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.ink,
  },
  emptyBody: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    marginTop: 8,
    backgroundColor: colors.ink,
    borderRadius: radius.md,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  retryText: {
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  modalBg: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    gap: 10,
    paddingBottom: 36,
  },
  modalTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    color: colors.ink,
    letterSpacing: -0.4,
  },
  modalMeta: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.muted,
  },
  modalCta: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  modalCtaText: {
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  modalSecondary: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalSecondaryText: {
    fontFamily: fonts.semibold,
    color: colors.ink,
    fontSize: 14,
  },
})
