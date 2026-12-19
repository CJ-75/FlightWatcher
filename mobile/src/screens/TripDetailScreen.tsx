import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Pressable,
  Alert,
  RefreshControl,
  ImageBackground,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Share,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { useFocusEffect, useRoute, useNavigation } from '@react-navigation/native'
import type { RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type {
  MyTripDraft,
  PlannedTripDetail,
  TravelWorkspace,
  TripMember,
  TripProposal,
} from '@waypop/shared'
import {
  resolveActivityCitySlug,
  activityStepProgress,
  buildStayPipeline,
  cityDisplayNameFr,
  cityImageUrl,
  resolveTripImageUrl,
  formatAirlineLabel,
  formatTripDateRangeFr,
  parseAirportCodes,
  primaryAirportCode,
  sanitizeTripAirports,
  resolveFlightStepStatus,
  resolveHotelStepStatus,
  buildProgrammeTimeline,
  tripItemsToItineraryItems,
  groupItemsByDay,
  momentLabelFr,
  travelMinutesFromMeta,
  buildTripDetailView,
  computeTripPartyPrice,
  displayLegFlightNumber,
  flightTicketBadgeFr,
  flightTicketKickerFr,
  partyPriceCaptionFr,
  partyPriceSuffixFr,
  trackTripDetailViewed,
  trackPlannerScan,
  plannedTripIsFromPop,
  arrivalCodesForCitySlug,
  resolveSourceItineraryId,
  isProposalFlightPast,
  mergeProposalsAfterScan,
  PLANNER_RELAUNCH_ACTION_FR,
  PLANNER_RELAUNCH_CARD_FR,
  PLANNER_RELAUNCH_KICKER_FR,
  PLANNER_FLIGHT_EXPIRED_ACTION_FR,
  PLANNER_FLIGHT_EXPIRED_HINT_FR,
  PLANNER_FLIGHT_EXPIRED_HINT_HOTEL_FR,
  PLANNER_SCAN_KEPT_PENDING_BODY_FR,
  PLANNER_SCAN_KEPT_PENDING_TITLE_BUDGET_FR,
  PLANNER_SCAN_KEPT_PENDING_TITLE_NONE_FR,
  plannerRelaunchTitleFr,
  type AddTripMemberRequest,
  type EnrichedTripResponse,
  type FlexibleDates,
  type StayStepId,
} from '@waypop/shared'
import { RelaunchDatesSheet } from '../components/RelaunchDatesSheet'
import { FlexibleDatesModal } from '../components/FlexibleDatesModal'
import { TripDetailPathChrome } from '../components/tripDetail/TripDetailPathChrome'
import { PathStepsTiles } from '../components/tripDetail/PathStepsTiles'
import { ProposalCarousel } from '../components/tripDetail/ProposalCarousel'
import { TripOptInToggles } from '../components/tripDetail/TripOptInToggles'
import { ParcoursDayHeader } from '../components/parcours/ParcoursDayHeader'
import { ParcoursStepBlock } from '../components/parcours/ParcoursStepBlock'
import { LaunchPopSheet } from '../components/parcours/LaunchPopSheet'
import { ActivityStepPanel } from '../components/ActivityStepPanel'
import { HotelPhotoGallery } from '../components/HotelPhotoGallery'
import { getApi, plannerInviteUrl } from '../lib/client'
import { useI18n } from '../context/I18nContext'
import {
  invalidateTravelWorkspacesCache,
  listTravelWorkspacesCached,
  peekTravelWorkspacesCache,
} from '../lib/workspacesCache'
import {
  getPlannedTripCached,
  hydratePlannedTrip,
  peekPlannedTrip,
  setPlannedTripMemory,
  stubPlannedTripFromWorkspace,
} from '../lib/plannedTripCache'
import {
  getMyTripCached,
  hotelIdFromDraft,
  hydrateMyTrip,
  peekMyTrip,
  setMyTripMemory,
} from '../lib/myTripCache'
import { getHotelGalleryCached } from '../lib/hotelGalleryCache'
import {
  hydrateTripItems,
  listTripItemsCached,
} from '../lib/tripItemsCache'
import {
  getAppConfigCached,
  hydrateAppConfig,
  peekAppConfig,
} from '../lib/appConfigCache'
import { useAuth } from '../context/AuthContext'
import {
  acceptGuestProposal,
  addGuestTripMember,
  completeGuestTrip,
  deleteGuestTrip,
  getGuestTrip,
  rejectGuestProposal,
  removeGuestTripMember,
  scanGuestTrip,
  updateGuestTripArrival,
  updateGuestTripName,
} from '../dev/guestPreview'
import { DestinationCard } from '../components/DestinationCard'
import { PlannerScanPanel } from '../components/PlannerScanPanel'
import { StayPipelineStepper } from '../components/StayPipelineStepper'
import { TravelersSection } from '../components/TravelersSection'
import { Button } from '../components/ui/Button'
import {
  createMyTripComposeFromTrip,
  clearFlightReturnAsk,
  clearPendingHotelUpsell,
  consumeFlightReturnAsk,
  markFlightReturnAsk,
  preparePartnerBook,
  resolveTripPriceSource,
} from '../lib/partnerBook'
import { openInAppBrowser } from '../lib/openInApp'
import { rememberTrip } from '../lib/tripRecovery'
import { ScreenBackground } from '../components/ScreenBackground'
import type { RootStackParamList } from '../navigation/types'
import { colors, fonts, shadow, spacing } from '../theme'
import Svg, { Path } from 'react-native-svg'

function PencilIcon({
  size = 14,
  color = colors.ink,
}: {
  size?: number
  color?: string
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 20h9"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}

function LaunchPopPlayMark({
  size = 14,
  color = colors.white,
}: {
  size?: number
  color?: string
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86a1 1 0 0 0-1.5.86z" />
    </Svg>
  )
}

function departureRouteLabel(value: string | null | undefined): string {
  const codes = parseAirportCodes(value)
  if (!codes.length) return value || '—'
  const cities = [...new Set(codes.map((c) => cityDisplayNameFr(c)))]
  if (cities.length === 1) {
    return codes.length > 1
      ? `${cities[0]} · ${codes.join(' · ')}`
      : `${cities[0]} · ${codes[0]}`
  }
  return codes.join(' · ')
}

export function TripDetailScreen() {
  useI18n()
  const insets = useSafeAreaInsets()
  const route = useRoute<RouteProp<RootStackParamList, 'TripDetail'>>()
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>()
  const { viewUser, isGuest } = useAuth()
  const tripId = route.params.tripId
  /** Expo preview trips stay local even when the user is signed in. */
  const isLocalDevTrip =
    __DEV__ && String(tripId || '').startsWith('dev-trip-')
  const useGuestPreview = isLocalDevTrip || (__DEV__ && isGuest)
  const autoScan = Boolean(route.params.autoScan)
  const autoRelaunch = Boolean(route.params.autoRelaunch)
  const relaunchAutoOpened = useRef(false)
  const fromParcours = Boolean(route.params.fromParcours)
  const autoScanStarted = useRef(false)

  const goBackFromTrip = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack()
      return
    }
    // Deep link / no history — land on planner hub
    navigation.navigate('Main', { screen: 'Planner' })
  }, [navigation])

  const [trip, setTrip] = useState<PlannedTripDetail | null>(() => {
    if (!tripId || useGuestPreview) return null
    return peekPlannedTrip(tripId)
  })
  const [loading, setLoading] = useState(() => {
    if (useGuestPreview) return true
    return !peekPlannedTrip(tripId)
  })
  const [scanning, setScanning] = useState(false)
  const [popFlightLinkOk, setPopFlightLinkOk] = useState<boolean | null>(null)
  const [launchPopOpen, setLaunchPopOpen] = useState(false)
  const [relaunchOpen, setRelaunchOpen] = useState(false)
  const [relaunching, setRelaunching] = useState(false)
  const [acting, setActing] = useState<string | null>(null)
  const [membersBusy, setMembersBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [watchBusy, setWatchBusy] = useState(false)
  const [watchInterval, setWatchInterval] = useState(3600)
  const [hotelBusy, setHotelBusy] = useState(false)
  const [gallerySwipeActive, setGallerySwipeActive] = useState(false)
  const [scanEmpty, setScanEmpty] = useState<{
    reason: 'budget' | 'no_flights'
    budget: number
    cheapest?: number | null
  } | null>(null)
  const [editBudget, setEditBudget] = useState(150)
  const [savingCriteria, setSavingCriteria] = useState(false)
  const [reopeningFlight, setReopeningFlight] = useState(false)
  const [skippingFlight, setSkippingFlight] = useState(false)
  const [skippingHotel, setSkippingHotel] = useState(false)
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [showModalities, setShowModalities] = useState(false)
  const [editDates, setEditDates] = useState<FlexibleDates>({
    dates_depart: [],
    dates_retour: [],
  })
  const [datesPickerOpen, setDatesPickerOpen] = useState(false)
  const [datesPickerMode, setDatesPickerMode] = useState<'draft' | 'commit'>(
    'commit',
  )
  const [plannerActivitiesEnabled, setPlannerActivitiesEnabled] = useState(
    () => peekAppConfig()?.planner_activities_enabled === true,
  )
  const [plannerRestaurantsEnabled, setPlannerRestaurantsEnabled] = useState(
    () => peekAppConfig()?.planner_restaurants_enabled === true,
  )
  /** null = config not known yet — never paint v1 while waiting (avoids design flash). */
  const [tripDetailV2, setTripDetailV2] = useState<boolean | null>(() => {
    const cfg = peekAppConfig()
    if (!cfg) return null
    return cfg.trip_detail_v2_enabled === true
  })
  const [pathTab, setPathTab] = useState<
    'apercu' | 'programme' | 'voyageurs'
  >('apercu')
  const [workspace, setWorkspace] = useState<TravelWorkspace | null>(() => {
    if (!tripId || useGuestPreview) return null
    return (
      peekTravelWorkspacesCache()?.find((w) => w.planned_trip_id === tripId) ||
      null
    )
  })
  const [flightDraft, setFlightDraft] = useState<MyTripDraft | null>(() => {
    if (!tripId || useGuestPreview) return null
    const token = String(
      peekTravelWorkspacesCache()?.find((w) => w.planned_trip_id === tripId)
        ?.draft_token || '',
    ).trim()
    return token ? peekMyTrip(token) : null
  })
  const [flightBookingBusy, setFlightBookingBusy] = useState(false)
  type ActivityRow = {
    id?: string
    item_type?: string
    title?: string | null
    name?: string | null
    day_offset?: number | null
    moment?: string | null
    notes?: string | null
    status?: string | null
    meta?: Record<string, unknown> | null
  }
  const [activityItems, setActivityItems] = useState<ActivityRow[]>([])
  const onActivityItemsChange = useCallback((items: ActivityRow[]) => {
    setActivityItems((prev) => {
      if (items.length === 0 && prev.length > 0) return prev
      if (
        prev.length === items.length &&
        prev.every(
          (p, i) =>
            p.status === items[i]?.status &&
            p.id === items[i]?.id &&
            p.day_offset === items[i]?.day_offset &&
            p.moment === items[i]?.moment,
        )
      ) {
        return prev
      }
      return items
    })
  }, [])
  const extrasRef = useRef<View>(null)
  const scrollRef = useRef<ScrollView>(null)
  const extrasOffsetY = useRef(0)
  const leftForFlight = useRef(false)
  const leftForFlightNeedsAsk = useRef(false)
  /** Prevents double Alert (browser close + focus) for the same return. */
  const flightAskShownRef = useRef(false)
  const healedFalseExternalRef = useRef<string | null>(null)
  const budgetPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  )

  const onBudgetChange = useCallback(
    (value: number) => {
      setEditBudget(value)
      if (!trip || useGuestPreview) return
      if (budgetPersistTimerRef.current) {
        clearTimeout(budgetPersistTimerRef.current)
      }
      budgetPersistTimerRef.current = setTimeout(() => {
        const next = Math.min(1000, Math.max(20, Math.round(value / 10) * 10))
        if (next === trip.budget_max) {
          setEditBudget(next)
          return
        }
        void getApi()
          .updatePlannedTrip(tripId, { budget_max: next })
          .then(() => {
            const merged = { ...trip, budget_max: next }
            setTrip(merged)
            setPlannedTripMemory(merged)
            setEditBudget(next)
          })
          .catch(() => undefined)
      }, 600)
    },
    [trip, tripId, useGuestPreview],
  )

  useEffect(() => {
    return () => {
      if (budgetPersistTimerRef.current) {
        clearTimeout(budgetPersistTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const disk = await hydrateAppConfig()
      if (!cancelled && disk) {
        setPlannerActivitiesEnabled(disk.planner_activities_enabled === true)
        setPlannerRestaurantsEnabled(disk.planner_restaurants_enabled === true)
        setTripDetailV2(disk.trip_detail_v2_enabled === true)
      }
      try {
        const cfg = await getAppConfigCached()
        if (cancelled) return
        setPlannerActivitiesEnabled(cfg.planner_activities_enabled === true)
        setPlannerRestaurantsEnabled(cfg.planner_restaurants_enabled === true)
        setTripDetailV2(cfg.trip_detail_v2_enabled === true)
      } catch {
        if (!cancelled && tripDetailV2 === null) setTripDetailV2(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!trip?.id) return
    const phase =
      workspace?.phase ||
      (trip.status === 'locked' ? 'flight_selected' : 'planning')
    const orga = trip.organizer_id === viewUser?.id
    void trackTripDetailViewed(
      (body) => getApi().trackActivityEvent(body),
      {
        tripId: trip.id,
        variant: tripDetailV2 !== false ? 'v2' : 'v1',
        role: orga ? 'organizer' : 'member',
        phase,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
      },
    )
  }, [
    trip?.id,
    trip?.status,
    trip?.organizer_id,
    viewUser?.id,
    workspace?.phase,
    tripDetailV2,
  ])

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = Boolean(opts?.silent)
    if (!silent) setError(null)
    try {
      if (useGuestPreview) {
        const detail = getGuestTrip(tripId)
        if (!detail) throw new Error('Voyage introuvable')
        setTrip(detail)
        setEditBudget(detail.budget_max || 150)
        setEditDates({
          dates_depart: detail.dates_depart || [],
          dates_retour: detail.dates_retour || [],
        })
        setWatchInterval(Math.max(900, detail.auto_scan_interval_seconds || 3600))
        navigation.setOptions({ title: detail.name || 'Voyage' })
        setWorkspace(null)
        setFlightDraft(null)
        setLoading(false)
        return
      }

      const peeked = peekTravelWorkspacesCache()
      const peekedMatch =
        peeked?.find((item) => item.planned_trip_id === tripId) || null
      if (peekedMatch) setWorkspace(peekedMatch)

      const withWorkspaceBooked = (
        draft: MyTripDraft,
        matched: TravelWorkspace | null,
      ): MyTripDraft => {
        if (matched?.pipeline?.flight !== 'booked') return draft
        const payload = (draft.payload || {}) as Record<string, unknown>
        if (
          draft.flight_booked_at ||
          payload.flight_booked ||
          draft.flight_booking_status === 'user_confirmed' ||
          draft.flight_booking_status === 'partner_confirmed'
        ) {
          return draft
        }
        const now = new Date().toISOString()
        return {
          ...draft,
          flight_booked_at: now,
          flight_booking_status: 'user_confirmed',
          payload: {
            ...payload,
            flight_booked: true,
            flight_booked_at: now,
            flight_booking_status: 'user_confirmed',
          },
        }
      }

      let galleryHotelId: string | null = null
      let galleryKicked = false
      let hasHotelSeed = false
      let tripItemsSettled = false
      const kickHotelGalleryOnce = (opts?: { afterItems?: boolean }) => {
        if (galleryKicked || !galleryHotelId) return
        if (opts?.afterItems && !tripItemsSettled) return
        galleryKicked = true
        void getHotelGalleryCached(galleryHotelId, {
          language: 'fr',
          limit: 3,
        }).catch(() => undefined)
      }
      const draftHasSeedPhoto = (draft: MyTripDraft) => {
        const payload = (draft.payload || {}) as Record<string, unknown>
        const hotel =
          (draft.hotel as Record<string, unknown> | null | undefined) ||
          (payload.hotel as Record<string, unknown> | null | undefined) ||
          null
        const photo = String(
          hotel?.photo || hotel?.main_photo || hotel?.image || '',
        ).trim()
        return Boolean(photo)
      }
      const applyDraft = (draft: MyTripDraft, matched: TravelWorkspace | null) => {
        const next = withWorkspaceBooked(draft, matched)
        setMyTripMemory(next)
        setFlightDraft(next)
        galleryHotelId = hotelIdFromDraft(next) || galleryHotelId
        hasHotelSeed = hasHotelSeed || draftHasSeedPhoto(next)
        // Seed paints hero — gallery in parallel. Sans seed: wait trip-items.
        if (hasHotelSeed && galleryHotelId) kickHotelGalleryOnce()
        else if (galleryHotelId) kickHotelGalleryOnce({ afterItems: true })
      }

      // Heroes first: trip-items + my-trip (join tap prefetch / disk).
      const activitiesWarm = listTripItemsCached({
        planned_trip_id: tripId,
      }).catch(() => undefined)
      void hydrateTripItems({ planned_trip_id: tripId }).catch(() => undefined)
      void activitiesWarm.finally(() => {
        tripItemsSettled = true
        if (!hasHotelSeed && galleryHotelId) {
          kickHotelGalleryOnce({ afterItems: true })
        }
      })

      const earlyToken = String(peekedMatch?.draft_token || '').trim()
      if (earlyToken) {
        const warmDraft =
          peekMyTrip(earlyToken) || (await hydrateMyTrip(earlyToken))
        if (warmDraft) applyDraft(warmDraft, peekedMatch)
        void getMyTripCached(earlyToken)
          .then((d) => applyDraft(d, peekedMatch))
          .catch(() => undefined)
      }

      // Instant paint: memory → disk → hub stub — leave spinner before heavy trip GET.
      let warm = peekPlannedTrip(tripId)
      if (!warm) {
        warm = (await hydratePlannedTrip(tripId)) || null
      }
      if (!warm && peekedMatch) {
        warm = stubPlannedTripFromWorkspace(tripId, peekedMatch)
      }
      if (warm && !silent) {
        setTrip(warm)
        setEditBudget(warm.budget_max || 150)
        setEditDates({
          dates_depart: warm.dates_depart || [],
          dates_retour: warm.dates_retour || [],
        })
        setWatchInterval(
          Math.max(900, warm.auto_scan_interval_seconds || 3600),
        )
        navigation.setOptions({ title: warm.name || 'Voyage' })
        setLoading(false)
      }

      // Always refetch — web/app must see the same accepted flight from DB.
      void getPlannedTripCached(
        tripId,
        () => getApi().getPlannedTrip(tripId),
        { force: true },
      )
        .then((detail) => {
          setTrip(detail)
          setEditBudget(detail.budget_max || 150)
          setEditDates({
            dates_depart: detail.dates_depart || [],
            dates_retour: detail.dates_retour || [],
          })
          setWatchInterval(
            Math.max(900, detail.auto_scan_interval_seconds || 3600),
          )
          navigation.setOptions({ title: detail.name || 'Voyage' })
          setLoading(false)

          const acceptedId =
            detail.accepted_proposal?.id ||
            (detail.proposals || []).find((p) => p.status === 'accepted')
              ?.id ||
            null

          void (async () => {
            try {
              const workspaces = await listTravelWorkspacesCached({
                force: true,
              })
              const matched =
                workspaces.find((item) => item.planned_trip_id === tripId) ||
                null
              setWorkspace(matched)
              const token = String(
                matched?.draft_token || earlyToken || '',
              ).trim()
              if (token) {
                applyDraft(await getMyTripCached(token), matched)
              } else if (acceptedId) {
                try {
                  const draft =
                    await getApi().getOrCreateExecutionDraft(acceptedId)
                  applyDraft(draft, matched)
                } catch {
                  setFlightDraft((prev) => prev)
                }
              } else {
                setFlightDraft((prev) => {
                  const booked = Boolean(
                    prev?.flight_booked_at ||
                      prev?.flight_booking_status === 'user_confirmed' ||
                      prev?.flight_booking_status === 'partner_confirmed',
                  )
                  return booked ? prev : null
                })
              }
              if (!hasHotelSeed && galleryHotelId) {
                kickHotelGalleryOnce({ afterItems: true })
              }
            } catch {
              // Keep current draft/workspace on transient workspace errors.
            }
          })()
        })
        .catch((e) => {
          if (!silent && !warm) {
            setError(e instanceof Error ? e.message : 'Chargement impossible')
            setTrip(null)
          }
          setLoading(false)
        })
      return
    } catch (e) {
      if (!silent) {
        setError(e instanceof Error ? e.message : 'Chargement impossible')
        setTrip(null)
      }
      setLoading(false)
    }
  }, [tripId, navigation, useGuestPreview])

  const hasTripRef = useRef(false)
  hasTripRef.current = Boolean(trip)

  useFocusEffect(
    useCallback(() => {
      // Keep current UI while refreshing statuses after hotel/flight booking.
      if (hasTripRef.current) {
        void load({ silent: true })
        return
      }
      setLoading(true)
      void load()
    }, [load]),
  )

  useEffect(() => {
    setActivityItems([])
  }, [tripId])

  useEffect(() => {
    if (!tripId || useGuestPreview) return
    void import('../lib/pushRegistration')
      .then((m) => m.recordPushPresence('trip', String(tripId)))
      .catch(() => {})
  }, [tripId, useGuestPreview])

  // Keep cache warm after scan / accept / rename (instant re-open).
  useEffect(() => {
    if (useGuestPreview || !trip?.id || !trip.invite_token) return
    setPlannedTripMemory(trip)
  }, [trip, useGuestPreview])

  useEffect(() => {
    const token = flightDraft?.draft_token || workspace?.draft_token
    if ((!tripId && !token) || !plannerActivitiesEnabled) return
    if (__DEV__ && tripId && String(tripId).startsWith('dev-trip-')) return
    let cancelled = false
    const asActivityRows = (items: Record<string, unknown>[]) =>
      items
        .filter((i) => {
          const t = String(i.item_type || 'activity')
          return t === 'activity' || t === 'restaurant'
        })
        .map((i) => {
          const places = i.places as
            | { name?: string; meta?: Record<string, unknown> | null }
            | Array<{ name?: string; meta?: Record<string, unknown> | null }>
            | null
            | undefined
          const place = Array.isArray(places) ? places[0] : places
          const meta = (i.meta || {}) as Record<string, unknown>
          const title =
            (typeof i.title === 'string' && i.title.trim()) ||
            (typeof place?.name === 'string' && place.name.trim()) ||
            (typeof meta.title === 'string' && meta.title.trim()) ||
            null
          return {
            id: i.id != null ? String(i.id) : undefined,
            item_type: (i.item_type as string | undefined) ?? 'activity',
            title,
            name: place?.name ?? (typeof i.name === 'string' ? i.name : null),
            day_offset:
              i.day_offset == null ? null : Number(i.day_offset),
            moment: (i.moment as string | null | undefined) ?? null,
            notes: (i.notes as string | null | undefined) ?? null,
            status: (i.status as string | null | undefined) ?? null,
            meta: Object.keys(meta).length ? meta : null,
          }
        })

    void (async () => {
      try {
        // One owner only — planned merges linked drafts server-side.
        const query = tripId
          ? { planned_trip_id: tripId }
          : token
            ? { draft_token: token }
            : null
        if (!query) return
        const res = await listTripItemsCached(query)
        if (cancelled) return
        const rows = asActivityRows(
          (res.items || []) as Record<string, unknown>[],
        )
        if (rows.length === 0) return
        onActivityItemsChange(rows)
      } catch {
        // Keep previous parcours state on transient errors.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    tripId,
    flightDraft?.draft_token,
    workspace?.draft_token,
    plannerActivitiesEnabled,
    flightDraft?.hotel_booked_at,
    flightDraft?.flight_booked_at,
    onActivityItemsChange,
  ])

  const activityProgress = useMemo(
    () => activityStepProgress(activityItems),
    [activityItems],
  )

  // Local Expo trips: always act as organizer so scan / edit stay available.
  const isOrganizer =
    isLocalDevTrip ||
    (!!viewUser && trip?.organizer_id === viewUser.id)

  const relaunchWithDates = useCallback(
    async (dates: FlexibleDates) => {
      if (!dates.dates_depart.length || !dates.dates_retour.length) return
      setRelaunching(true)
      setError(null)
      try {
        const res = await getApi().relaunchPlannedTrip(tripId, {
          dates_depart: dates.dates_depart,
          dates_retour: dates.dates_retour,
        })
        setRelaunchOpen(false)
        const proposals = res.scan?.proposals || []
        setTrip((prev) =>
          prev
            ? {
                ...prev,
                ...res.trip,
                status: 'planning',
                proposals,
                proposals_count: proposals.length,
              }
            : prev,
        )
        setEditDates({
          dates_depart: dates.dates_depart,
          dates_retour: dates.dates_retour,
        })
        invalidateTravelWorkspacesCache()
        await load({ silent: true })
        if (proposals.length === 0) {
          setScanEmpty({
            reason: res.scan?.empty_reason === 'budget' ? 'budget' : 'no_flights',
            budget: res.scan?.budget_max ?? trip?.budget_max ?? 150,
            cheapest: res.scan?.cheapest_found ?? null,
          })
        } else {
          setScanEmpty(null)
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Relance échouée'
        setError(msg)
        Alert.alert('Relancer', msg)
      } finally {
        setRelaunching(false)
      }
    },
    [tripId, load, trip?.budget_max],
  )

  const openEditDates = useCallback(() => {
    if (!trip) return
    setEditDates({
      dates_depart: trip.dates_depart || [],
      dates_retour: trip.dates_retour || [],
    })
    setDatesPickerMode('commit')
    setDatesPickerOpen(true)
  }, [trip])

  const scan = useCallback(async () => {
    const meta = (trip?.meta || {}) as {
      source_itinerary_id?: string | null
      from_pop?: boolean
    }
    const isPop =
      plannedTripIsFromPop({ meta }) || plannedTripIsFromPop(trip)
    if (isPop && popFlightLinkOk !== true) {
      Alert.alert(
        'Vol',
        popFlightLinkOk === false
          ? 'Aucune liaison aérienne — scan vol indisponible'
          : 'Vérification de la liaison aérienne…',
      )
      return
    }
    setScanning(true)
    setScanEmpty(null)
    setError(null)
    // Keep previous pending cards while scanning — replace only if new results.
    try {
      // Curseur budget → serveur avant scan (parity web « Scanner les prix »)
      const nextBudget = Math.min(
        1000,
        Math.max(20, Math.round(editBudget / 10) * 10),
      )
      if (
        !useGuestPreview &&
        trip &&
        nextBudget !== trip.budget_max
      ) {
        await getApi().updatePlannedTrip(tripId, { budget_max: nextBudget })
        const merged = { ...trip, budget_max: nextBudget }
        setTrip(merged)
        setPlannedTripMemory(merged)
        setEditBudget(nextBudget)
      }

      if (useGuestPreview) {
        const updated = await scanGuestTrip(tripId)
        if (!updated) throw new Error('Voyage introuvable')
        setTrip(updated)
        setPlannedTripMemory(updated)
        navigation.setOptions({ title: updated.name || 'Voyage' })
        if (!(updated.proposals || []).some((p) => p.status === 'pending')) {
          setScanEmpty({
            reason: 'no_flights',
            budget: updated.budget_max || 150,
            cheapest: null,
          })
        } else {
          setScanEmpty(null)
        }
      } else {
        // Live Search path on the API (same Ryanair+TP stack as /inspire).
        const scanRes = await getApi().scanPlannedTrip(tripId)
        const proposals = scanRes.proposals || []
        const scannedBudget = scanRes.budget_max ?? nextBudget
        const savedNew = Number(scanRes.saved ?? 0)
        const keptPrevious = Boolean(scanRes.kept_previous)
        const clearedRejected = Number(scanRes.cleared_rejected ?? 0)
        // Paint scan results, then resync full trip (accepted + draft) from DB.
        setTrip((prev) => {
          if (!prev) return prev
          // Fresh scan clears rejected locally too so refus can reappear.
          const nextProposals = mergeProposalsAfterScan({
            previous: prev.proposals || [],
            scanned: proposals,
            savedNew,
            keptPrevious,
          })
          const pendingCount = (nextProposals || []).filter(
            (p) => p.status === 'pending',
          ).length
          const next = {
            ...prev,
            status: 'planning' as const,
            proposals: nextProposals,
            proposals_count: pendingCount,
            budget_max: scannedBudget ?? prev.budget_max,
          }
          setPlannedTripMemory(next)
          return next
        })
        // Keep slider on the budget that was scanned — « Mettre X€ » bumps it.
        setEditBudget(scannedBudget)
        await load({ silent: true })
        setEditBudget(scannedBudget)
        void trackPlannerScan(
          (body) => getApi().trackActivityEvent(body),
          {
            tripId,
            platform: Platform.OS === 'ios' ? 'ios' : 'android',
            saved: savedNew,
            keptPrevious,
            emptyReason: scanRes.empty_reason,
            clearedRejected,
            cheapestFound: scanRes.cheapest_found,
          },
        )
        if (savedNew === 0 && scanRes.empty_reason) {
          const budget = scannedBudget ?? 150
          const cheapest = scanRes.cheapest_found
          setScanEmpty({
            reason: scanRes.empty_reason === 'budget' ? 'budget' : 'no_flights',
            budget,
            cheapest,
          })
        } else {
          setScanEmpty(null)
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Scan échoué')
      Alert.alert('Scan', e instanceof Error ? e.message : 'Scan échoué')
    } finally {
      setScanning(false)
    }
  }, [tripId, trip, editBudget, popFlightLinkOk, useGuestPreview, load, navigation])

  const saveEditedDates = useCallback(
    async (dates: FlexibleDates) => {
      if (!trip || !dates.dates_depart.length || !dates.dates_retour.length) {
        Alert.alert('Dates', 'Choisis aller et retour.')
        return
      }
      setSavingCriteria(true)
      setError(null)
      try {
        if (!useGuestPreview) {
          await getApi().updatePlannedTrip(tripId, {
            dates_depart: dates.dates_depart,
            dates_retour: dates.dates_retour,
          })
        }
        setTrip((prev) =>
          prev
            ? {
                ...prev,
                dates_depart: dates.dates_depart,
                dates_retour: dates.dates_retour,
              }
            : prev,
        )
        setEditDates(dates)
        setDatesPickerOpen(false)
        setDatesPickerMode('draft')
        const meta = (trip.meta || {}) as {
          want_flight?: boolean
          from_pop?: boolean
        }
        const fromPop = plannedTripIsFromPop(trip) || Boolean(meta.from_pop)
        const wantFlight =
          meta.want_flight != null ? Boolean(meta.want_flight) : !fromPop
        const shouldScan =
          wantFlight &&
          !(fromPop && popFlightLinkOk === false) &&
          !useGuestPreview
        if (shouldScan) await scan()
        else Alert.alert('Dates', 'Dates mises à jour')
      } catch (e) {
        Alert.alert(
          'Erreur',
          e instanceof Error ? e.message : 'Mise à jour échouée',
        )
      } finally {
        setSavingCriteria(false)
      }
    },
    [trip, tripId, useGuestPreview, popFlightLinkOk, scan],
  )

  const bumpBudgetAndScan = async () => {
    if (!trip) return
    const next = Math.min(1000, Math.max(20, Math.round(editBudget / 10) * 10))
    setSavingCriteria(true)
    try {
      if (!useGuestPreview) {
        await getApi().updatePlannedTrip(tripId, { budget_max: next })
      }
      setTrip((prev) => (prev ? { ...prev, budget_max: next } : prev))
      setScanEmpty(null)
      await scan()
    } catch (e) {
      Alert.alert('Erreur', e instanceof Error ? e.message : 'Mise à jour échouée')
    } finally {
      setSavingCriteria(false)
    }
  }

  const accept = async (id: string) => {
    setActing(id)
    try {
      if (useGuestPreview) {
        const updated = acceptGuestProposal(id)
        if (updated) setTrip(updated)
        else await load()
      } else {
        await getApi().acceptProposal(id)
        // Show boarding pass immediately — chosen flight is locked in DB.
        // Seed cache so a silent reload cannot paint pre-accept proposals.
        setTrip((prev) => {
          if (!prev) return prev
          const proposals = (prev.proposals || []).map((p) =>
            p.id === id
              ? { ...p, status: 'accepted' as const }
              : p.status === 'pending' || p.status === 'accepted'
                ? { ...p, status: 'rejected' as const }
                : p,
          )
          const chosen =
            proposals.find((p) => p.id === id) || prev.accepted_proposal || null
          const next = {
            ...prev,
            status: 'locked' as const,
            accepted_proposal: chosen,
            proposals,
          }
          setPlannedTripMemory(next)
          return next
        })
        setShowModalities(false)
        // Persist séjour draft + turn Vol green in parcours immediately.
        try {
          const draft = await getApi().getOrCreateExecutionDraft(id)
          setFlightDraft(draft)
          setWorkspace((prev) => {
            if (!prev) {
              return {
                workspace_id: `planner:${tripId}`,
                planned_trip_id: tripId,
                proposal_id: id,
                draft_token: draft.draft_token,
                scope: 'collaborative',
                phase: 'flight_selected',
                title: trip?.name || 'Voyage',
                city: null,
                origin_iata: trip?.departure_airport || null,
                dest_iata: trip?.arrival_airport || null,
                out_date: trip?.dates_depart?.[0]?.date || null,
                ret_date:
                  trip?.dates_retour?.[trip.dates_retour.length - 1]?.date ||
                  null,
                is_organizer: true,
                capabilities: {
                  can_scan: false,
                  can_choose_flight: false,
                  can_compose_hotel: true,
                  can_view_confirmation: false,
                },
                pipeline: { flight: 'selected', hotel: 'none' },
                updated_at: new Date().toISOString(),
              }
            }
            return {
              ...prev,
              draft_token: draft.draft_token || prev.draft_token,
              proposal_id: id,
              phase:
                prev.phase === 'booked' || prev.phase === 'past'
                  ? prev.phase
                  : 'flight_selected',
              pipeline: {
                ...prev.pipeline,
                flight: prev.pipeline.flight === 'booked' ? 'booked' : 'selected',
              },
              capabilities: {
                ...prev.capabilities,
                can_scan: false,
                can_choose_flight: false,
                can_compose_hotel: true,
              },
            }
          })
        } catch (draftErr) {
          console.warn('[planner] execution draft after accept', draftErr)
        }
        await load({ silent: true })
      }
    } catch (e) {
      Alert.alert('Erreur', e instanceof Error ? e.message : 'Acceptation échouée')
      void load({ silent: true })
    } finally {
      setActing(null)
    }
  }

  const reject = async (id: string) => {
    setActing(id)
    try {
      if (useGuestPreview) {
        const updated = rejectGuestProposal(id)
        if (updated) setTrip(updated)
        else await load()
      } else {
        await getApi().rejectProposal(id)
        await load()
      }
    } catch (e) {
      Alert.alert('Erreur', e instanceof Error ? e.message : 'Refus échoué')
    } finally {
      setActing(null)
    }
  }

  const addMember = async (body: AddTripMemberRequest) => {
    setMembersBusy(true)
    try {
      if (useGuestPreview) {
        const label =
          [body.first_name, body.last_name].filter(Boolean).join(' ').trim() ||
          body.display_name ||
          ''
        const updated = addGuestTripMember(tripId, label, body.email || undefined)
        if (!updated) throw new Error('Voyage introuvable')
        setTrip(updated)
      } else {
        await getApi().addTripMember(tripId, body)
        await load()
      }
    } finally {
      setMembersBusy(false)
    }
  }

  const addHotelFromTrip = async (
    tripData: EnrichedTripResponse,
    proposalId?: string,
  ) => {
    if (!trip) return
    if (hotelBusy) return
    setHotelBusy(true)
    try {
      const pax = Math.max(trip.passengers || 1, (trip.members || []).length || 1)
      const draft =
        proposalId && !useGuestPreview
          ? await getApi().getOrCreateExecutionDraft(proposalId)
          : await createMyTripComposeFromTrip({
              trip: tripData,
              passengers: pax,
              markFlightBooked: false,
            })
      const token = String(draft?.draft_token || '').trim()
      if (!token) {
        throw new Error('Brouillon hôtel introuvable. Réessaie.')
      }
      await rememberTrip({
        draft_token: token,
        city: cityDisplayNameFr(
          tripData.destination_code,
          tripData.aller?.destinationFull?.split(',')[0]?.trim(),
        ),
      })
      navigation.navigate('HotelCompose', { draftToken: token })
    } catch (e) {
      console.warn('[planner] addHotelFromTrip', e)
      Alert.alert(
        'Erreur',
        e instanceof Error ? e.message : 'Impossible de créer le séjour hôtel',
      )
    } finally {
      setHotelBusy(false)
    }
  }

  const removeMember = async (member: TripMember) => {
    setMembersBusy(true)
    try {
      if (useGuestPreview) {
        const updated = removeGuestTripMember(tripId, member.id)
        if (!updated) throw new Error('Voyage introuvable')
        setTrip(updated)
      } else {
        await getApi().removeTripMember(tripId, member.id)
        await load()
      }
    } finally {
      setMembersBusy(false)
    }
  }

  const clearStaleArrival = async () => {
    try {
      if (useGuestPreview) {
        const updated = updateGuestTripArrival(tripId, null)
        if (!updated) throw new Error('Voyage introuvable')
        setTrip(updated)
      } else {
        await getApi().updatePlannedTrip(tripId, { arrival_airport: null })
        await load()
      }
    } catch (e) {
      Alert.alert('Route', e instanceof Error ? e.message : 'Mise à jour échouée')
    }
  }

  const startRename = () => {
    if (!trip || !isOrganizer) return
    setNameDraft(trip.name)
    setEditingName(true)
  }

  const saveRename = async () => {
    if (!trip || !isOrganizer || savingName) return
    const next = nameDraft.trim()
    if (next.length < 2 || next.length > 80) {
      Alert.alert('Nom', 'Entre 2 et 80 caractères.')
      return
    }
    if (next === trip.name) {
      setEditingName(false)
      return
    }
    const prevName = trip.name
    setTrip((prev) => (prev ? { ...prev, name: next } : prev))
    setEditingName(false)
    setSavingName(true)
    try {
      if (useGuestPreview) {
        const updated = updateGuestTripName(tripId, next)
        if (!updated) throw new Error('Impossible de renommer')
        setTrip(updated)
      } else {
        const updated = await getApi().updatePlannedTrip(tripId, { name: next })
        setTrip((prev) =>
          prev ? { ...prev, name: updated.name || next } : prev,
        )
        invalidateTravelWorkspacesCache()
      }
    } catch (e) {
      setTrip((prev) => (prev ? { ...prev, name: prevName } : prev))
      setNameDraft(prevName)
      Alert.alert(
        'Nom',
        e instanceof Error ? e.message : 'Impossible de renommer le voyage',
      )
    } finally {
      setSavingName(false)
    }
  }

  const setPriceWatch = async (enabled: boolean) => {
    if (useGuestPreview) {
      Alert.alert('Surveillance', 'Disponible avec un compte connecté.')
      return
    }
    const interval = Math.max(900, watchInterval || 3600)
    setWatchBusy(true)
    try {
      const updated = await getApi().updatePlannedTrip(tripId, {
        auto_scan_enabled: enabled,
        auto_scan_interval_seconds: interval,
      })
      setTrip((prev) =>
        prev
          ? {
              ...prev,
              auto_scan_enabled: updated.auto_scan_enabled ?? enabled,
              auto_scan_interval_seconds:
                updated.auto_scan_interval_seconds ?? interval,
            }
          : prev,
      )
      setWatchInterval(updated.auto_scan_interval_seconds ?? interval)
    } catch (e) {
      Alert.alert('Surveillance', e instanceof Error ? e.message : 'Mise à jour échouée')
    } finally {
      setWatchBusy(false)
    }
  }

  const doComplete = async () => {
    setDeleting(true)
    try {
      if (useGuestPreview) {
        if (!completeGuestTrip(tripId)) throw new Error('Voyage introuvable')
      } else {
        await getApi().completePlannedTrip(tripId)
      }
      invalidateTravelWorkspacesCache()
      navigation.goBack()
    } catch (e) {
      Alert.alert('Erreur', e instanceof Error ? e.message : 'Archivage échoué')
    } finally {
      setDeleting(false)
    }
  }

  const doDelete = async () => {
    setDeleting(true)
    try {
      if (useGuestPreview) {
        if (!deleteGuestTrip(tripId)) throw new Error('Voyage introuvable')
      } else {
        await getApi().deletePlannedTrip(tripId)
      }
      invalidateTravelWorkspacesCache()
      navigation.goBack()
    } catch (e) {
      Alert.alert('Erreur', e instanceof Error ? e.message : 'Suppression échouée')
    } finally {
      setDeleting(false)
    }
  }

  const accepted =
    (trip?.proposals || []).find((p) => p.status === 'accepted') ||
    (trip?.accepted_proposal?.status === 'accepted' ||
    trip?.accepted_proposal?.trip_data
      ? trip.accepted_proposal
      : null)
  const pending = (trip?.proposals || []).filter(
    (p) =>
      p.status === 'pending' && !isProposalFlightPast(p.trip_data),
  )
  const pax = Math.max(trip?.passengers || 1, (trip?.members || []).length || 1)

  const arrivalCode = parseAirportCodes(trip?.arrival_airport)[0] || ''
  const cityLabel = (() => {
    if (arrivalCode) return cityDisplayNameFr(arrivalCode) || arrivalCode
    const fromName = trip?.name?.replace(/^(Weekend|Voyage|Séjour)\s+/i, '')?.trim()
    return fromName || 'ta ville'
  })()
  const citySlug = resolveActivityCitySlug({
    cityLabel: cityLabel !== 'ta ville' ? cityLabel : null,
    destIata: arrivalCode || null,
  })
  const destinationImage = resolveTripImageUrl({
    city: cityLabel !== 'ta ville' ? cityLabel : null,
    iata: arrivalCode || null,
    imageUrl: workspace?.image_url || null,
  })

  const reservationFlags = useMemo(() => {
    const payload = (flightDraft?.payload || {}) as Record<string, unknown>
    const flight = (payload.flight || {}) as Record<string, unknown>
    const status = String(
      flightDraft?.flight_booking_status ||
        payload.flight_booking_status ||
        workspace?.flight_booking_status ||
        '',
    )
    // Trust flight_external only when want_flight is explicitly false
    // (Vol ailleurs / opt-out). Otherwise it's leftover bug seed → ignore.
    const rawExternalFlight = Boolean(
      payload.flight_external ||
        payload.external_flight ||
        flight.external,
    )
    const wantFlightMeta = (
      trip?.meta as { want_flight?: boolean } | null | undefined
    )?.want_flight
    const externalFlight =
      rawExternalFlight && wantFlightMeta === false
    const ignoreExternalSeed = rawExternalFlight && !externalFlight
    const wantHotelMeta = (
      trip?.meta as { want_hotel?: boolean } | null | undefined
    )?.want_hotel
    const rawExternalHotel = Boolean(
      payload.hotel_external || payload.external_hotel,
    )
    const externalHotel = rawExternalHotel && wantHotelMeta === false
    // Real WayPop confirmation only — not pipeline/external (skip-flight).
    const flightBooked = Boolean(
      !ignoreExternalSeed &&
        (flightDraft?.flight_booked_at ||
          payload.flight_booked ||
          payload.flight_booked_at ||
          status === 'user_confirmed' ||
          status === 'partner_confirmed'),
    )
    const ignoreHotelExternalSeed = rawExternalHotel && !externalHotel
    // Real hotel confirmation only — same colours rule as vol.
    const hotelBooked = Boolean(
      !ignoreHotelExternalSeed &&
        (flightDraft?.hotel_booked_at ||
          payload.hotel_booked ||
          payload.hotel_booked_at),
    )
    const hasHotel = Boolean(
      flightDraft?.hotel ||
        payload.hotel ||
        workspace?.hotel_booking_id ||
        workspace?.pipeline?.hotel === 'selected' ||
        workspace?.pipeline?.hotel === 'booked',
    )
    const canSkipFlight =
      !externalFlight &&
      !hotelBooked &&
      !externalHotel &&
      !flightDraft?.flight_booked_at &&
      status !== 'user_confirmed' &&
      status !== 'partner_confirmed'
    const canSkipHotel =
      !externalHotel && !hotelBooked && !flightDraft?.hotel_booked_at
    return {
      payload,
      flight,
      rawExternalFlight,
      ignoreExternalSeed,
      externalFlight,
      externalHotel,
      flightBooked,
      hotelBooked,
      hasHotel,
      canSkipFlight,
      canSkipHotel,
    }
  }, [flightDraft, workspace, trip?.meta])

  const confirmComplete = () => {
    if (!trip) return
    Alert.alert(
      'Archiver le séjour',
      `Archiver « ${trip.name} » ?\n\nLe voyage passe en Terminé.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Archiver',
          onPress: () => void doComplete(),
        },
      ],
    )
  }

  const confirmDelete = () => {
    if (!trip) return
    Alert.alert(
      'Supprimer le voyage',
      `Supprimer « ${trip.name} » ?\n\nLe voyage disparaît de ta liste (tes réservations restent).`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => void doDelete(),
        },
      ],
    )
  }

  const pipelineForUi = useMemo(() => {
    const {
      flight,
      flightBooked,
      hotelBooked,
      hasHotel,
      payload,
      externalFlight,
      externalHotel,
      ignoreExternalSeed,
    } = reservationFlags
    const flightStep = resolveFlightStepStatus({
      hasFlightPayload: Boolean(
        accepted ||
          (!ignoreExternalSeed && (flight.origin_iata || flight.booking_url)),
      ),
      flightBooked: flightBooked && !externalFlight,
      externalFlight,
      bookingUrl: ignoreExternalSeed
        ? null
        : (flight.booking_url as string | undefined) ||
          (payload.booking_url as string | undefined) ||
          null,
    })
    const hotelStep = resolveHotelStepStatus({
      hasHotel,
      hotelBooked: hotelBooked && !externalHotel,
      externalHotel,
    })
    // Adresses : non affichées / inactives pour le moment.
    return buildStayPipeline({
      flight: flightStep,
      hotel: hotelStep,
      focus:
        hotelBooked || externalHotel
          ? undefined
          : accepted || flightStep !== 'none' || externalFlight
            ? 'hotel'
            : 'flight',
      activitiesEnabled: plannerActivitiesEnabled,
      activitiesDone: activityProgress.done,
      activitiesPartial: activityProgress.partial,
      activitiesHint: activityProgress.hint,
      restaurantsEnabled: false,
    }).filter((s) => s.id !== 'restaurants')
  }, [
    accepted,
    activityProgress,
    plannerActivitiesEnabled,
    reservationFlags,
  ])

  const changeFlightChoice = async () => {
    if (!trip || reopeningFlight || useGuestPreview) return
    Alert.alert(
      'Changer de vol',
      'Les propositions actuelles seront remplacées par un nouveau scan. Continuer ?',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Rescanner',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setReopeningFlight(true)
              try {
                await getApi().reopenPlannedTripFlight(tripId)
                setShowModalities(false)
                setFlightDraft(null)
                setWorkspace(null)
                await scan()
              } catch (e) {
                Alert.alert(
                  'Erreur',
                  e instanceof Error ? e.message : 'Impossible de rouvrir le vol',
                )
              } finally {
                setReopeningFlight(false)
              }
            })()
          },
        },
      ],
    )
  }

  const removeSelectedFlight = async () => {
    if (!trip || reopeningFlight || useGuestPreview) return
    Alert.alert(
      'Supprimer le vol',
      'Le voyage repasse en planification. Tu pourras en choisir un autre. Continuer ?',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setReopeningFlight(true)
              try {
                const token =
                  flightDraft?.draft_token || workspace?.draft_token || null
                await getApi().reopenPlannedTripFlight(tripId)
                setShowModalities(false)
                setFlightDraft(null)
                setWorkspace(null)
                void clearFlightReturnAsk(token, tripId)
                void clearPendingHotelUpsell()
                invalidateTravelWorkspacesCache()
                await load({ silent: true })
              } catch (e) {
                Alert.alert(
                  'Erreur',
                  e instanceof Error ? e.message : 'Impossible de supprimer le vol',
                )
              } finally {
                setReopeningFlight(false)
              }
            })()
          },
        },
      ],
    )
  }

  const updateBudgetAndRescan = async () => {
    if (!trip) return
    const next = Math.min(1000, Math.max(20, Math.round(editBudget / 10) * 10))
    setSavingCriteria(true)
    try {
      const patch: Record<string, unknown> = { budget_max: next }
      if (editDates.dates_depart.length && editDates.dates_retour.length) {
        patch.dates_depart = editDates.dates_depart
        patch.dates_retour = editDates.dates_retour
      }
      if (!useGuestPreview) {
        await getApi().updatePlannedTrip(tripId, patch)
      }
      setTrip((prev) =>
        prev
          ? {
              ...prev,
              budget_max: next,
              status: 'planning',
              dates_depart: editDates.dates_depart.length
                ? editDates.dates_depart
                : prev.dates_depart,
              dates_retour: editDates.dates_retour.length
                ? editDates.dates_retour
                : prev.dates_retour,
            }
          : prev,
      )
      setShowModalities(false)
      setFlightDraft(null)
      setWorkspace(null)
      await scan()
    } catch (e) {
      Alert.alert('Erreur', e instanceof Error ? e.message : 'Mise à jour échouée')
    } finally {
      setSavingCriteria(false)
    }
  }

  const skipFlight = async () => {
    if (!trip || skippingFlight || useGuestPreview) return
    if (!trip.arrival_airport) {
      Alert.alert('Destination', 'Choisis d’abord une destination.')
      return
    }
    if (!trip.dates_depart?.[0] || !trip.dates_retour?.[0]) {
      Alert.alert('Dates', 'Dates aller/retour requises.')
      return
    }
    setSkippingFlight(true)
    try {
      // Intentional « vol ailleurs » — want_flight false so load heal won't undo it.
      try {
        await setWantFlags({ want_flight: false })
      } catch {
        /* continue */
      }
      const draft = await getApi().skipPlannedTripFlight(tripId)
      const token = String(draft?.draft_token || '').trim()
      if (!token) throw new Error('Brouillon introuvable')
      setFlightDraft(draft)
      navigation.navigate('HotelCompose', { draftToken: token })
    } catch (e) {
      Alert.alert(
        'Erreur',
        e instanceof Error ? e.message : 'Impossible de passer à l’hôtel',
      )
    } finally {
      setSkippingFlight(false)
    }
  }

  const skipHotel = async () => {
    if (!trip || skippingHotel) return
    if (useGuestPreview) {
      Alert.alert(
        'Connexion requise',
        'Connecte-toi pour indiquer que tu as déjà un hôtel.',
      )
      return
    }
    setSkippingHotel(true)
    try {
      await setWantFlags({ want_hotel: false })
    } catch {
      /* continue */
    }
    const nowIso = new Date().toISOString()
    setFlightDraft((prev) => {
      const token = prev?.draft_token || workspace?.draft_token || ''
      const base: MyTripDraft =
        prev ||
        ({
          id: '',
          draft_token: token,
          status: 'draft',
          payload: {},
        } as MyTripDraft)
      const prevPayload = (base.payload || {}) as Record<string, unknown>
      return {
        ...base,
        hotel_booked_at: nowIso,
        payload: {
          ...prevPayload,
          hotel_external: true,
          external_hotel: true,
          hotel_booked: true,
          hotel_booked_at: nowIso,
        },
      }
    })
    try {
      const draft = await getApi().skipPlannedTripHotel(tripId)
      setFlightDraft(draft)
      Alert.alert('Hôtel ailleurs', 'Étape hôtel passée. Séjour à jour.')
      await load({ silent: true })
    } catch (e) {
      Alert.alert(
        'Erreur',
        e instanceof Error ? e.message : 'Impossible de skipper l’hôtel',
      )
      await load({ silent: true })
    } finally {
      setSkippingHotel(false)
    }
  }

  const confirmAirlineFlight = async () => {
    if (flightBookingBusy) return
    setFlightBookingBusy(true)
    leftForFlight.current = false
    leftForFlightNeedsAsk.current = false
    try {
      let token = flightDraft?.draft_token || workspace?.draft_token || null
      // Draft may still be missing if user confirmed right after returning.
      if (!token && accepted && !useGuestPreview) {
        const draft = await getApi().getOrCreateExecutionDraft(accepted.id)
        token = draft.draft_token
        setFlightDraft(draft)
      }
      if (!token) {
        Alert.alert(
          'Erreur',
          'Impossible de rattacher la réservation à ce voyage. Réessaie.',
        )
        return
      }
      void clearFlightReturnAsk(token, tripId)
      void clearPendingHotelUpsell()

      const nowIso = new Date().toISOString()
      setFlightDraft((prev) => {
        const base: MyTripDraft =
          prev ||
          ({
            id: '',
            draft_token: token,
            status: 'draft',
            payload: {},
          } as MyTripDraft)
        const prevPayload = (base.payload || {}) as Record<string, unknown>
        return {
          ...base,
          draft_token: token,
          flight_booked_at: nowIso,
          flight_booking_status: 'user_confirmed',
          payload: {
            ...prevPayload,
            flight_booked: true,
            flight_booked_at: nowIso,
            flight_booking_status: 'user_confirmed',
          },
        }
      })
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              draft_token: prev.draft_token || token,
              flight_booking_status: 'user_confirmed',
              pipeline: { ...prev.pipeline, flight: 'booked' },
            }
          : prev,
      )

      const updated = await getApi().updateMyTripFlightBookingStatus(token, {
        status: 'user_confirmed',
        provider: 'ryanair',
      })
      setFlightDraft(updated)
      Alert.alert('Vol confirmé', 'Ton voyage est à jour.')
      await load({ silent: true })
    } catch (e) {
      Alert.alert(
        'Erreur',
        e instanceof Error ? e.message : 'Impossible de confirmer le vol',
      )
      await load({ silent: true })
    } finally {
      setFlightBookingBusy(false)
    }
  }

  const bookSelectedFlight = async () => {
    if (!accepted || flightBookingBusy) return
    setFlightBookingBusy(true)
    flightAskShownRef.current = false
    try {
      // Always resolve a single-airport deeplink (never multi CDG,ORY,BVA).
      const tripForBook = {
        ...accepted.trip_data,
        aller: {
          ...accepted.trip_data.aller,
          origin: primaryAirportCode(accepted.trip_data.aller?.origin),
          destination: primaryAirportCode(
            accepted.trip_data.aller?.destination ||
              accepted.trip_data.destination_code,
          ),
        },
        destination_code: primaryAirportCode(
          accepted.trip_data.destination_code ||
            accepted.trip_data.aller?.destination,
        ),
      }
      // Sync URL first — don't await AsyncStorage before opening the browser.
      const preview = resolveTripPriceSource(tripForBook, pax, 'fr')
      let primaryUrl = String(preview.primaryUrl || '').trim()
      let partnerId = preview.partnerId || 'ryanair'
      const isTravelpayouts = preview.partnerId === 'aviasales'
      void preparePartnerBook({
        trip: tripForBook,
        passengers: pax,
        skipReturnBanner: true,
        source: 'planner',
      }).then(() => clearPendingHotelUpsell())
      if (!/^https?:\/\//i.test(primaryUrl)) {
        Alert.alert(
          'Réservation',
          'Lien de réservation indisponible pour ce vol.',
        )
        return
      }

      let askToken =
        flightDraft?.draft_token || workspace?.draft_token || null
      // Kick draft/status in parallel — do not block the in-app browser.
      const draftWork =
        useGuestPreview
          ? Promise.resolve(null)
          : (async () => {
              try {
                const draft = flightDraft?.draft_token
                  ? flightDraft
                  : await getApi().getOrCreateExecutionDraft(accepted.id)
                setFlightDraft(draft)
                const updated = await getApi().updateMyTripFlightBookingStatus(
                  draft.draft_token,
                  {
                    status: isTravelpayouts ? 'pending_partner' : 'redirected',
                    provider: partnerId,
                  },
                )
                setFlightDraft(updated)
                return updated.draft_token || draft.draft_token
              } catch {
                return askToken
              }
            })()

      leftForFlight.current = true
      leftForFlightNeedsAsk.current = !isTravelpayouts
      if (!isTravelpayouts) {
        void markFlightReturnAsk({
          draftToken: askToken,
          plannedTripId: tripId,
          promptOnReturn: true,
        })
      } else {
        void clearFlightReturnAsk(askToken, tripId)
      }
      setFlightBookingBusy(false)

      const [, resolvedToken] = await Promise.all([
        openInAppBrowser(navigation, primaryUrl, 'Réserver le vol'),
        draftWork,
      ])
      const token = resolvedToken || askToken
      if (!isTravelpayouts) {
        void markFlightReturnAsk({
          draftToken: token,
          plannedTripId: tripId,
          promptOnReturn: true,
        })
      }

      // expo-web-browser keeps this screen focused — ask after the sheet closes.
      if (
        leftForFlight.current &&
        leftForFlightNeedsAsk.current &&
        !reservationFlags.flightBooked
      ) {
        leftForFlight.current = false
        leftForFlightNeedsAsk.current = false
        flightAskShownRef.current = true
        void clearFlightReturnAsk(token, tripId)
        void clearPendingHotelUpsell()
        Alert.alert(
          'Ton vol est réservé ?',
          'Tu reviens de Ryanair / la compagnie.',
          [
            {
              text: 'Pas encore',
              style: 'cancel',
              onPress: () => {
                void clearFlightReturnAsk(token, tripId)
                void clearPendingHotelUpsell()
              },
            },
            {
              text: 'Oui, c’est réservé',
              onPress: () => void confirmAirlineFlight(),
            },
          ],
        )
      } else {
        leftForFlight.current = false
        leftForFlightNeedsAsk.current = false
      }
    } catch (e) {
      leftForFlight.current = false
      leftForFlightNeedsAsk.current = false
      setFlightBookingBusy(false)
      Alert.alert(
        'Erreur',
        e instanceof Error ? e.message : 'Impossible d’ouvrir la réservation',
      )
    }
  }

  useFocusEffect(
    useCallback(() => {
      if (flightAskShownRef.current) {
        flightAskShownRef.current = false
        return
      }
      const token =
        flightDraft?.draft_token || workspace?.draft_token || null
      const askFromMemory =
        leftForFlight.current && leftForFlightNeedsAsk.current
      leftForFlight.current = false
      leftForFlightNeedsAsk.current = false
      if (reservationFlags.flightBooked) {
        void clearFlightReturnAsk(token, tripId)
        return
      }
      void (async () => {
        const persisted = await consumeFlightReturnAsk({
          draftToken: token,
          plannedTripId: tripId,
          alreadyBooked: reservationFlags.flightBooked,
        })
        if (!askFromMemory && !persisted) return
        if (flightAskShownRef.current) return
        flightAskShownRef.current = true
        void clearPendingHotelUpsell()
        Alert.alert(
          'Ton vol est réservé ?',
          'Tu reviens de Ryanair / la compagnie.',
          [
            {
              text: 'Pas encore',
              style: 'cancel',
              onPress: () => {
                void clearFlightReturnAsk(token, tripId)
                void clearPendingHotelUpsell()
              },
            },
            {
              text: 'Oui, c’est réservé',
              onPress: () => void confirmAirlineFlight(),
            },
          ],
        )
      })()
    }, [
      flightDraft?.draft_token,
      reservationFlags.flightBooked,
      tripId,
      workspace?.draft_token,
    ]),
  )

  const reservationToken =
    flightDraft?.draft_token || workspace?.draft_token || null

  const draftHotel = useMemo(() => {
    const raw =
      (flightDraft?.hotel as Record<string, unknown> | null | undefined) ||
      (reservationFlags.payload.hotel as Record<string, unknown> | null | undefined) ||
      null
    return raw
  }, [flightDraft?.hotel, reservationFlags.payload.hotel])

  // Hotel chosen/booked may live only on hotel_bookings.deal_snapshot — hydrate into draft.
  useEffect(() => {
    if (useGuestPreview) return
    const token =
      flightDraft?.draft_token || workspace?.draft_token || null
    if (!token) return
    const payload = (flightDraft?.payload || {}) as Record<string, unknown>
    if (flightDraft?.hotel || payload.hotel) return
    const bookingId = String(
      workspace?.hotel_booking_id || payload.hotel_booking_id || '',
    ).trim()
    const need =
      Boolean(bookingId) ||
      workspace?.pipeline?.hotel === 'selected' ||
      workspace?.pipeline?.hotel === 'booked' ||
      Boolean(flightDraft?.hotel_booked_at) ||
      Boolean(payload.hotel_booked) ||
      Boolean(payload.hotel_booked_at)
    if (!need) return

    let cancelled = false
    void (async () => {
      try {
        let booking = null as Awaited<
          ReturnType<ReturnType<typeof getApi>['getHotelBooking']>
        > | null
        if (bookingId) {
          booking = await getApi().getHotelBooking(bookingId, {
            draft_token: token,
          })
        } else {
          const list = await getApi().listHotelBookings({
            draft_token: token,
          })
          if (!Array.isArray(list) || !list.length) return
          booking =
            list.find((b) =>
              [
                'confirmed',
                'booking_pending',
                'payment_succeeded',
                'prebooked',
                'held',
              ].includes(String(b.status || '')),
            ) || list[0]
        }
        if (cancelled || !booking) return
        const snap = (booking.deal_snapshot || {}) as Record<string, unknown>
        const snapHotel =
          snap.hotel && typeof snap.hotel === 'object'
            ? (snap.hotel as Record<string, unknown>)
            : {}
        const id = String(
          snapHotel.id ||
            snapHotel.hotel_id ||
            booking.hotel_id ||
            '',
        ).trim()
        const name = String(
          snapHotel.name ||
            booking.hotel_name ||
            snap.hotel_name ||
            '',
        ).trim()
        if (!id && !name) return
        const hotel: Record<string, unknown> = {
          id: id || undefined,
          hotel_id: id || undefined,
          name: name || 'Mon hôtel',
          stars: snapHotel.stars ?? booking.hotel_stars ?? null,
          rating: snapHotel.rating ?? booking.hotel_rating ?? null,
          photo:
            snapHotel.photo ||
            snapHotel.main_photo ||
            booking.hotel_photo ||
            snap.image_url ||
            null,
          board: snapHotel.board ?? booking.board ?? null,
          public_hotel_price:
            snapHotel.public_hotel_price ??
            booking.charged_price ??
            booking.displayed_price ??
            null,
          hotel_pp: snapHotel.hotel_pp ?? null,
          refundable: snapHotel.refundable ?? booking.refundable ?? null,
          cancel_deadline:
            snapHotel.cancel_deadline ?? booking.cancel_deadline ?? null,
        }
        setFlightDraft((prev) => {
          if (!prev) return prev
          const pl = (prev.payload || {}) as Record<string, unknown>
          if (prev.hotel || pl.hotel) return prev
          return {
            ...prev,
            hotel,
            payload: {
              ...pl,
              hotel,
              ...(booking!.id ? { hotel_booking_id: booking!.id } : {}),
            },
          }
        })
      } catch {
        /* soft — keep "Mon hôtel" placeholder */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    useGuestPreview,
    flightDraft?.draft_token,
    flightDraft?.hotel,
    flightDraft?.hotel_booked_at,
    flightDraft?.payload,
    workspace?.draft_token,
    workspace?.hotel_booking_id,
    workspace?.pipeline?.hotel,
  ])

  const stayParty = useMemo(() => {
    const payload = reservationFlags.payload
    const flight = reservationFlags.flight
    const flightPp = reservationFlags.externalFlight
      ? 0
      : Number(accepted?.trip_data?.prix_total) ||
        Number(flight.price_pp) ||
        Number(payload.price_per_person) ||
        0
    const bd = (payload.price_breakdown || {}) as Record<string, unknown>
    const rawHotelTotal =
      payload.hotel_charged_total != null &&
      Number(payload.hotel_charged_total) > 0
        ? Number(payload.hotel_charged_total)
        : draftHotel?.public_hotel_price != null
          ? Number(draftHotel.public_hotel_price)
          : bd.hotel_public_total != null
            ? Number(bd.hotel_public_total)
            : draftHotel?.hotel_pp != null
              ? Number(draftHotel.hotel_pp) * pax
              : 0
    const includeHotel =
      reservationFlags.hasHotel &&
      !reservationFlags.externalHotel &&
      Number(rawHotelTotal) > 0
    return computeTripPartyPrice({
      adults: pax,
      flightPp,
      hotelTotal: includeHotel ? rawHotelTotal : 0,
    })
  }, [
    accepted?.trip_data?.prix_total,
    draftHotel,
    pax,
    reservationFlags.externalFlight,
    reservationFlags.externalHotel,
    reservationFlags.flight,
    reservationFlags.hasHotel,
    reservationFlags.payload,
  ])
  const stayPriceIncludesHotel = stayParty.hotelTotal > 0

  const hotelId = String(
    draftHotel?.id ||
      draftHotel?.hotel_id ||
      (draftHotel as { hotelId?: string | number } | null | undefined)?.hotelId ||
      '',
  ).trim()
  const hotelName = String(draftHotel?.name || 'Mon hôtel')
  const hotelPhoto = String(
    draftHotel?.photo || draftHotel?.main_photo || draftHotel?.image || '',
  ).trim()
  const hotelSeedPhotos = useMemo(() => {
    const h = draftHotel as {
      photos?: unknown
      images?: unknown
      hotelImages?: unknown
      hotel_images?: unknown
    } | null | undefined
    const raw =
      (Array.isArray(h?.photos) && h.photos) ||
      (Array.isArray(h?.images) && h.images) ||
      (Array.isArray(h?.hotelImages) && h.hotelImages) ||
      (Array.isArray(h?.hotel_images) && h.hotel_images) ||
      null
    const urls: string[] = []
    if (Array.isArray(raw)) {
      for (const p of raw) {
        const u =
          typeof p === 'string'
            ? p
            : p && typeof p === 'object' && 'url' in p
              ? String((p as { url?: string }).url || '')
              : ''
        if (u.trim()) urls.push(u.trim())
      }
    }
    if (hotelPhoto && !urls.includes(hotelPhoto)) urls.unshift(hotelPhoto)
    // Hero only needs 3 frames — avoid seeding a huge carousel.
    return urls.slice(0, 3)
  }, [draftHotel, hotelPhoto])
  // Chosen/booked hotel → scrollable hero even with seed-only photos (parity web dea0887).
  const canFetchHotelGallery =
    Boolean(hotelId) && hotelId !== 'primary' && hotelId !== 'seed'
  const showHotelGallery =
    Boolean(reservationFlags.hotelBooked || reservationFlags.hasHotel) &&
    !reservationFlags.externalHotel &&
    (canFetchHotelGallery ||
      hotelSeedPhotos.length > 0 ||
      Boolean(hotelPhoto))

  const openReservations = () => {
    if (!reservationToken) return
    navigation.navigate('TripSummary', { draftToken: reservationToken })
  }

  const openMyHotel = () => {
    const token = flightDraft?.draft_token || workspace?.draft_token || null
    const hotelDoneElsewhere =
      (reservationFlags.hotelBooked || reservationFlags.externalHotel) &&
      !wantHotelOpt
    if (hotelDoneElsewhere || workspace?.phase === 'booked') {
      if (token) {
        navigation.navigate('TripSummary', { draftToken: token })
        return
      }
      navigation.navigate('Bookings')
      return
    }
    if (reservationFlags.hasHotel && token && !reservationFlags.externalHotel) {
      navigation.navigate('HotelCompose', {
        draftToken: token,
        openSelected: true,
        hotelId: hotelId || undefined,
      })
      return
    }
    if (token) {
      navigation.navigate('HotelCompose', { draftToken: token })
      return
    }
    // Need an accepted vol to seed a draft — never auto-skipFlight / enableHotel.
    if (accepted) void addHotelFromTrip(accepted.trip_data, accepted.id)
  }

  const tripMeta = (trip?.meta || {}) as {
    want_flight?: boolean
    want_hotel?: boolean
    source_itinerary_id?: string | null
    source_city_slug?: string | null
    from_pop?: boolean
  }
  const fromPopViaItems = activityItems.some((i) =>
    Boolean(
      (i.meta as { from_itinerary_item_id?: string } | null | undefined)
        ?.from_itinerary_item_id,
    ),
  )
  const fromPopSource =
    plannedTripIsFromPop(trip) ||
    plannedTripIsFromPop(workspace?.planned_trip) ||
    fromPopViaItems
  const showPopFlightToggle = !fromPopSource || popFlightLinkOk === true
  const wantFlightOpt =
    tripMeta.want_flight != null
      ? Boolean(tripMeta.want_flight) && showPopFlightToggle
      : (
            workspace?.planned_trip?.meta as
              | { want_flight?: boolean }
              | null
              | undefined
          )?.want_flight != null
        ? Boolean(
            (
              workspace?.planned_trip?.meta as { want_flight?: boolean }
            ).want_flight,
          ) && showPopFlightToggle
        : fromPopSource
          ? false
          : !reservationFlags.externalFlight
  const wantHotelOpt =
    tripMeta.want_hotel != null
      ? Boolean(tripMeta.want_hotel)
      : (
            workspace?.planned_trip?.meta as
              | { want_hotel?: boolean }
              | null
              | undefined
          )?.want_hotel != null
        ? Boolean(
            (
              workspace?.planned_trip?.meta as { want_hotel?: boolean }
            ).want_hotel,
          )
        : fromPopSource
          ? false
          : !(reservationFlags.externalHotel || reservationFlags.hotelBooked)
  /** Pop sans vol (gate / toggle off) : pas d’aéroports ni hint « Finalise… ». */
  const hidePopFlightChrome = fromPopSource && !wantFlightOpt

  useEffect(() => {
    if (!fromPopSource || !trip) {
      setPopFlightLinkOk(null)
      return
    }
    const dep = String(trip.departure_airport || '').trim()
    const arr =
      String(trip.arrival_airport || '').trim() ||
      arrivalCodesForCitySlug(tripMeta.source_city_slug) ||
      ''
    if (!dep || !arr) {
      setPopFlightLinkOk(false)
      return
    }
    let cancelled = false
    setPopFlightLinkOk(null)
    const timer = setTimeout(() => {
      void getApi()
        .checkRouteLink({ from: dep, to: arr })
        .then((res) => {
          if (!cancelled) setPopFlightLinkOk(Boolean(res.linked))
        })
        .catch(() => {
          if (!cancelled) setPopFlightLinkOk(false)
        })
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [
    fromPopSource,
    trip?.id,
    trip?.departure_airport,
    trip?.arrival_airport,
    tripMeta.source_city_slug,
  ])

  // Création → scan immédiat (ne pas attendre le getTrip)
  useEffect(() => {
    if (!autoScan || autoScanStarted.current) return
    if (fromPopSource && popFlightLinkOk === null) return
    if (fromPopSource && popFlightLinkOk === false) {
      autoScanStarted.current = true
      navigation.setParams({ autoScan: undefined })
      return
    }
    autoScanStarted.current = true
    setScanning(true)
    navigation.setParams({ autoScan: undefined })
    void scan()
  }, [autoScan, scan, navigation, fromPopSource, popFlightLinkOk])

  // Persist-heal false skip-flight flags (UI ignores unless want_flight === false).
  useEffect(() => {
    if (!trip || !flightDraft || useGuestPreview) return
    if (healedFalseExternalRef.current === tripId) return
    if (
      !reservationFlags.rawExternalFlight ||
      reservationFlags.externalFlight
    ) {
      return
    }
    healedFalseExternalRef.current = tripId
    let cancelled = false
    void (async () => {
      try {
        // Clear leftover skip-flight marks without unlocking a chosen flight.
        await getApi().updatePlannedTrip(tripId, { want_flight: true })
        invalidateTravelWorkspacesCache()
      } catch {
        /* ignore */
      }
      if (cancelled) return
      setFlightDraft((prev) => {
        if (!prev) return prev
        const next = { ...(prev.payload || {}) } as Record<string, unknown>
        delete next.flight_external
        delete next.external_flight
        const flight = {
          ...((next.flight as Record<string, unknown> | undefined) || {}),
        }
        delete flight.external
        next.flight = flight
        return { ...prev, payload: next }
      })
    })()
    return () => {
      cancelled = true
    }
  }, [
    trip,
    tripId,
    flightDraft,
    useGuestPreview,
    reservationFlags.rawExternalFlight,
    reservationFlags.externalFlight,
  ])

  const setWantFlags = async (patch: {
    want_flight?: boolean
    want_hotel?: boolean
  }) => {
    if (!trip || useGuestPreview) return
    const updated = await getApi().updatePlannedTrip(tripId, patch)
    setTrip((prev) =>
      prev
        ? {
            ...prev,
            ...updated,
            meta: { ...(prev.meta || {}), ...(updated.meta || {}), ...patch },
          }
        : prev,
    )
  }

  const enableFlightOpt = async () => {
    if (fromPopSource && popFlightLinkOk !== true) {
      Alert.alert('Vol', 'Aucune liaison aérienne connue pour cette destination')
      return
    }
    try {
      await setWantFlags({ want_flight: true })
    } catch (e) {
      Alert.alert(
        'Vol',
        e instanceof Error ? e.message : 'Impossible d’activer le vol',
      )
      return
    }
    setFlightDraft((prev) => {
      if (!prev) return prev
      const payload = { ...(prev.payload || {}) } as Record<string, unknown>
      delete payload.flight_external
      delete payload.external_flight
      const flight = {
        ...((payload.flight as Record<string, unknown> | undefined) || {}),
      }
      delete flight.external
      payload.flight = flight
      return { ...prev, payload }
    })
    try {
      await getApi().reopenPlannedTripFlight(tripId)
    } catch {
      /* may already be open */
    }
    void scan()
  }

  const disableFlightOpt = async () => {
    try {
      await setWantFlags({ want_flight: false })
    } catch {
      /* keep going — local skip still useful */
    }
    if (!reservationFlags.externalFlight) {
      try {
        const draft = await getApi().skipPlannedTripFlight(tripId)
        setFlightDraft(draft)
      } catch (e) {
        Alert.alert(
          'Vol',
          e instanceof Error ? e.message : 'Impossible de désactiver le vol',
        )
        return
      }
    }
    Alert.alert('Vol', 'Vol désactivé — programme conservé')
  }

  const enableHotelOpt = async () => {
    try {
      await setWantFlags({ want_hotel: true })
    } catch (e) {
      Alert.alert(
        'Hôtel',
        e instanceof Error ? e.message : 'Impossible d’activer l’hôtel',
      )
      return
    }
    try {
      const workspaces = await listTravelWorkspacesCached({ force: true })
      const matched =
        workspaces.find((item) => item.planned_trip_id === tripId) || null
      if (matched) setWorkspace(matched)
      let token = String(
        matched?.draft_token ||
          flightDraft?.draft_token ||
          workspace?.draft_token ||
          '',
      ).trim()
      // Never seed via skipPlannedTripFlight — that marks flight_external and
      // looks like the vol is already reserved when returning to the planner.
      if (!token && accepted?.id) {
        const seeded = await getApi().getOrCreateExecutionDraft(accepted.id)
        token = String(seeded?.draft_token || '').trim()
        if (token) setFlightDraft(seeded)
      }
      // No draft and no accepted vol → keep want_hotel on, stay put (no alert).
      if (!token) return
      const draft = await getMyTripCached(token)
      const payload = {
        ...((draft?.payload || {}) as Record<string, unknown>),
      }
      delete payload.hotel_external
      delete payload.external_hotel
      delete payload.hotel_booked
      delete payload.hotel_booked_at
      setFlightDraft({
        ...(draft || flightDraft)!,
        draft_token: token,
        hotel_booked_at: null,
        payload,
      })
      navigation.navigate('HotelCompose', { draftToken: token })
    } catch (e) {
      Alert.alert(
        'Hôtel',
        e instanceof Error ? e.message : 'Impossible d’ouvrir l’hôtel',
      )
    }
  }

  const disableHotelOpt = async () => {
    try {
      await setWantFlags({ want_hotel: false })
    } catch {
      /* continue with skip */
    }
    if (!reservationFlags.externalHotel) {
      try {
        await skipHotel()
      } catch (e) {
        Alert.alert(
          'Hôtel',
          e instanceof Error ? e.message : 'Impossible de désactiver l’hôtel',
        )
      }
    } else Alert.alert('Hôtel', 'Hôtel désactivé')
  }

  const onPipelineStep = (id: StayStepId) => {
    if (id === 'hotel') {
      if (!wantHotelOpt && fromPopSource) {
        void enableHotelOpt()
        return
      }
      if (
        reservationFlags.hotelBooked ||
        reservationFlags.externalHotel ||
        reservationFlags.hasHotel ||
        workspace?.phase === 'booked' ||
        reservationFlags.externalFlight ||
        flightDraft?.draft_token ||
        workspace?.draft_token
      ) {
        openMyHotel()
        return
      }
      if (accepted) void addHotelFromTrip(accepted.trip_data, accepted.id)
      // No accepted vol / draft yet → silent no-op (never auto-skipFlight).
      return
    }
    if (id === 'flight') {
      if (!showPopFlightToggle) return
      if (!wantFlightOpt && fromPopSource) {
        void enableFlightOpt()
        return
      }
      if (reservationFlags.flightBooked || reservationFlags.externalFlight) {
        openReservations()
        return
      }
      if (accepted) void bookSelectedFlight()
      else void scan()
      return
    }
    // Activités : scroll only — never touch flight/hotel booking state.
    if (id === 'activities' && plannerActivitiesEnabled) {
      scrollRef.current?.scrollTo({
        y: Math.max(0, extrasOffsetY.current - 16),
        animated: true,
      })
    }
  }

  // Don't block on config — optimistic Path v2 until /api/config says otherwise.
  if (loading && !trip) {
    return (
      <View style={[styles.centered, { paddingTop: insets.top, paddingHorizontal: 24 }]}>
        <ScreenBackground />
        {scanning || autoScan ? (
          <PlannerScanPanel fromLabel="…" toLabel="inspire" compact />
        ) : (
          <ActivityIndicator size="large" color={colors.primary} />
        )}
      </View>
    )
  }

  if (!trip) {
    return (
      <View style={[styles.centered, { padding: 24 }]}>
        <ScreenBackground />
        <Text style={styles.errorText}>{error || 'Voyage introuvable'}</Text>
      </View>
    )
  }

  const detailPhase =
    workspace?.phase ||
    (trip.status === 'locked' ? 'flight_selected' : 'planning')
  const airlineMobile = accepted
    ? formatAirlineLabel(accepted.trip_data as EnrichedTripResponse)
    : null
  const organizerIsSelf =
    !!viewUser?.id && trip.organizer_id === viewUser.id
  const authMeta = viewUser?.user_metadata as
    | Record<string, unknown>
    | null
    | undefined
  const authAvatarRaw = organizerIsSelf
    ? (typeof authMeta?.avatar_url === 'string' && authMeta.avatar_url) ||
      (typeof authMeta?.picture === 'string' && authMeta.picture) ||
      ''
    : ''
  const authAvatar = authAvatarRaw.trim() || null
  const authName = organizerIsSelf
    ? (typeof authMeta?.full_name === 'string' && authMeta.full_name.trim()) ||
      (typeof authMeta?.name === 'string' && authMeta.name.trim()) ||
      viewUser?.email?.split('@')[0] ||
      null
    : null
  const acceptedFlightExpired = Boolean(
    accepted?.trip_data &&
      !reservationFlags.externalFlight &&
      isProposalFlightPast(accepted.trip_data),
  )
  const canRelaunch = Boolean(
    isOrganizer &&
      (detailPhase === 'past' || acceptedFlightExpired) &&
      (acceptedFlightExpired ||
        (!reservationFlags.flightBooked && !reservationFlags.hotelBooked)),
  )
  const expiredFlightHint = reservationFlags.hotelBooked
    ? PLANNER_FLIGHT_EXPIRED_HINT_HOTEL_FR
    : PLANNER_FLIGHT_EXPIRED_HINT_FR

  useEffect(() => {
    if (relaunchAutoOpened.current || loading || !trip) return
    if (!autoRelaunch || !canRelaunch) return
    relaunchAutoOpened.current = true
    setRelaunchOpen(true)
    navigation.setParams({ autoRelaunch: undefined })
  }, [autoRelaunch, canRelaunch, loading, trip, navigation])

  const pathView = buildTripDetailView({
    phase: detailPhase,
    role: isOrganizer ? 'organizer' : 'member',
    hasProposals: pending.length > 0,
    flightBooked: reservationFlags.flightBooked,
    hotelBooked: reservationFlags.hotelBooked,
    hotelComposing: detailPhase === 'composing',
    canRelaunch,
    activitiesEnabled: plannerActivitiesEnabled,
    restaurantsEnabled: false,
    airlineLabel: airlineMobile,
    hotelFinalizePriceLabel:
      stayParty.hotelPp > 0
        ? `${stayParty.hotelPp} €${partyPriceSuffixFr(pax)}`
        : null,
    organizerFirstName:
      authName ||
      trip.organizer?.full_name ||
      trip.member_names?.[0] ||
      null,
    flight: resolveFlightStepStatus({
      hasFlightPayload: Boolean(accepted || flightDraft),
      flightBooked: reservationFlags.flightBooked,
      externalFlight: reservationFlags.externalFlight,
    }),
    hotel: resolveHotelStepStatus({
      hasHotel: reservationFlags.hasHotel,
      hotelBooked: reservationFlags.hotelBooked,
      externalHotel: reservationFlags.externalHotel,
    }),
    activitiesDone: activityStepProgress(activityItems).done,
    activitiesPartial: activityStepProgress(activityItems).partial,
    activitiesHint: activityStepProgress(activityItems).hint,
  })
  const pathSteps = pathView.steps.map((s) => {
    if (
      s.id === 'flight' &&
      fromPopSource &&
      popFlightLinkOk === false
    ) {
      return { ...s, state: 'off' as const, statusLabel: 'Sans vol' }
    }
    if (s.id === 'flight') {
      if (reservationFlags.externalFlight) {
        return { ...s, statusLabel: 'Vol ailleurs' }
      }
      if (reservationFlags.flightBooked) {
        return { ...s, statusLabel: 'Réservé' }
      }
      if (
        accepted ||
        resolveFlightStepStatus({
          hasFlightPayload: Boolean(accepted || flightDraft),
          flightBooked: reservationFlags.flightBooked,
          externalFlight: reservationFlags.externalFlight,
        }) === 'selected_fw'
      ) {
        return { ...s, statusLabel: 'Choisi' }
      }
    }
    if (s.id === 'hotel' && !wantHotelOpt) {
      return { ...s, statusLabel: 'Activer' }
    }
    if (s.id === 'activities') {
      const act = activityStepProgress(activityItems)
      const hasActive = activityItems.some(
        (i) => String(i.status || '') !== 'skipped',
      )
      if (!hasActive) {
        return {
          ...s,
          state: 'current' as const,
          statusLabel: act.hint,
        }
      }
    }
    return s
  })
  const outDateMobile =
    workspace?.out_date || trip.dates_depart?.[0]?.date || null
  const retDateMobile =
    workspace?.ret_date ||
    trip.dates_retour?.[trip.dates_retour.length - 1]?.date ||
    null
  const dateLineMobile =
    outDateMobile && retDateMobile
      ? formatTripDateRangeFr(outDateMobile, retDateMobile)
      : null
  /** Dates OK si pas de vrai booking WayPop (externe / Pop sans vol autorisé). */
  const canEditDates =
    Boolean(isOrganizer) &&
    !(reservationFlags.flightBooked && !reservationFlags.externalFlight) &&
    !(reservationFlags.hotelBooked && !reservationFlags.externalHotel)
  const tripDataMobile = accepted?.trip_data as EnrichedTripResponse | undefined
  const programmeMobile = buildProgrammeTimeline({
    outDate: outDateMobile,
    retDate: retDateMobile,
    hasFlight: Boolean(
      accepted ||
        reservationFlags.flightBooked ||
        reservationFlags.externalFlight,
    ),
    hasHotel: reservationFlags.hasHotel || reservationFlags.hotelBooked,
    restaurantsEnabled: false,
    flightLabel: airlineMobile,
    hotelLabel: reservationFlags.hasHotel ? 'Hôtel' : null,
    flightOutDepAt: tripDataMobile?.aller?.departureTime || null,
    flightOutArrAt: tripDataMobile?.aller?.arrivalTime || null,
    items: activityItems
      .filter((i) => i.id)
      .map((i) => ({
        id: String(i.id),
        item_type: i.item_type,
        title: i.title,
        name: i.name,
        day_offset: i.day_offset,
        moment: i.moment,
        notes: i.notes,
        status: i.status,
        meta: i.meta || null,
      })),
  })
  const resolvedPopItineraryId =
    resolveSourceItineraryId(tripMeta, activityItems) ||
    String(tripMeta.source_itinerary_id || '').trim() ||
    null
  const popProgrammeItems = fromPopSource
    ? tripItemsToItineraryItems(
        activityItems
          .filter((i) => i.id)
          .map((i) => ({
            id: String(i.id),
            item_type: i.item_type,
            title: i.title,
            name: i.name,
            day_offset: i.day_offset,
            moment: i.moment,
            notes: i.notes,
            status: i.status,
            meta: i.meta || null,
          })),
        { itineraryId: resolvedPopItineraryId },
      )
    : []
  const popProgrammeDays = fromPopSource
    ? groupItemsByDay(popProgrammeItems)
    : []
  const orgaDisplayMobile =
    authName || trip.organizer?.full_name || trip.member_names?.[0] || null
  const orgaFirstMobile =
    (orgaDisplayMobile || '').trim().split(/\s+/)[0] || null

  // null config → Path v2 (product default); only force v1 when flag is explicitly false.
  if (tripDetailV2 !== false) {
    return (
      <View style={styles.root}>
        <TripDetailPathChrome
          tripId={trip.id}
          heroUrl={destinationImage}
          city={cityLabel || trip.name}
          scrollLocked={gallerySwipeActive}
          metaChips={[dateLineMobile].filter(Boolean) as string[]}
          phaseLabel={
            hidePopFlightChrome && detailPhase === 'composing'
              ? 'En cours'
              : pathView.phaseLabel
          }
          showPopTag={plannedTripIsFromPop(trip)}
          guideName={
            orgaFirstMobile
              ? `Organisé par ${orgaFirstMobile}`
              : orgaDisplayMobile
          }
          guideAvatarUrl={
            authAvatar || trip.organizer?.avatar_url || null
          }
          guideSubtitle={`${pax} voyageur${pax > 1 ? 's' : ''}`}
          activeTab={pathTab}
          onTabChange={setPathTab}
          onBack={goBackFromTrip}
          backAccessibilityLabel={
            fromParcours ? 'Retour au parcours' : 'Retour'
          }
          onShare={
            isOrganizer && trip.invite_token
              ? () => {
                  const url = plannerInviteUrl(trip.invite_token)
                  void Share.share({
                    message: `Rejoins mon voyage « ${trip.name} » sur WayPop : ${url}`,
                    url,
                  }).catch(() => undefined)
                }
              : undefined
          }
          stickyCta={
            fromPopSource && popProgrammeItems.length
              ? 'Lancer ce Pop'
              : undefined
          }
          onStickyCta={
            fromPopSource && popProgrammeItems.length
              ? () => setLaunchPopOpen(true)
              : undefined
          }
          onRename={isOrganizer ? startRename : undefined}
          onEditDates={canEditDates ? openEditDates : undefined}
          titleEditing={editingName}
          titleDraft={nameDraft}
          onTitleDraftChange={setNameDraft}
          onTitleSave={() => void saveRename()}
          onTitleCancel={() => {
            if (!savingName) setEditingName(false)
          }}
          titleSaving={savingName}
          apercu={
            <View style={{ gap: 16 }}>
              {fromPopSource ? (
                <TripOptInToggles
                  wantFlight={wantFlightOpt}
                  wantHotel={wantHotelOpt}
                  showFlight={showPopFlightToggle}
                  busy={
                    scanning ||
                    skippingFlight ||
                    skippingHotel ||
                    hotelBusy
                  }
                  onEnableFlight={enableFlightOpt}
                  onDisableFlight={disableFlightOpt}
                  onEnableHotel={enableHotelOpt}
                  onDisableHotel={disableHotelOpt}
                />
              ) : null}
              <PathStepsTiles
                steps={pathSteps}
                onStepPress={(id) => onPipelineStep(id)}
              />
              {wantFlightOpt && scanning && pending.length === 0 ? (
                <PlannerScanPanel
                  fromLabel={
                    trip.departure_airport
                      ? String(trip.departure_airport).replace(/,/g, ' · ')
                      : '…'
                  }
                  toLabel={
                    trip.arrival_airport
                      ? String(trip.arrival_airport).replace(/,/g, ' · ')
                      : 'inspire'
                  }
                  compact
                />
              ) : null}
              {wantFlightOpt && pending.length > 0 ? (
                <View style={{ gap: 10, opacity: scanning ? 0.7 : 1 }}>
                  <Text
                    style={{
                      fontFamily: fonts.semibold,
                      fontSize: 16,
                      color: colors.ink,
                    }}
                  >
                    Choisir un vol ({pending.length})
                  </Text>
                  {scanning ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                          backgroundColor: colors.primarySoft,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                        }}
                      >
                        <View
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: colors.primary,
                          }}
                        />
                        <Text
                          style={{
                            fontFamily: fonts.bold,
                            fontSize: 11,
                            color: colors.primaryDeep,
                          }}
                        >
                          Mise à jour…
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontFamily: fonts.medium,
                          fontSize: 13,
                          color: colors.primaryDeep,
                        }}
                      >
                        On vérifie les prix…
                      </Text>
                    </View>
                  ) : null}
                  <ProposalCarousel count={pending.length}>
                    {pending.map((p) => (
                      <ProposalBlock
                        key={p.id}
                        proposal={p}
                        passengers={trip.passengers}
                        isOrganizer={isOrganizer}
                        busy={acting === p.id || scanning}
                        onAccept={() => void accept(p.id)}
                        onReject={() => void reject(p.id)}
                      />
                    ))}
                  </ProposalCarousel>
                  {scanEmpty && !scanning ? (
                    <View
                      style={[
                        styles.empty,
                        shadow.soft,
                        scanEmpty.reason === 'budget' && styles.emptyBudget,
                        { marginTop: 4 },
                      ]}
                    >
                      <Text style={styles.emptyTitle}>
                        {scanEmpty.reason === 'budget'
                          ? PLANNER_SCAN_KEPT_PENDING_TITLE_BUDGET_FR.replace(
                              '{budget}',
                              String(scanEmpty.budget),
                            )
                          : PLANNER_SCAN_KEPT_PENDING_TITLE_NONE_FR}
                      </Text>
                      <Text style={styles.emptyBody}>
                        {PLANNER_SCAN_KEPT_PENDING_BODY_FR}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              {wantFlightOpt &&
              !scanning &&
              !accepted &&
              pending.length === 0 &&
              scanEmpty ? (
                <View
                  style={[
                    styles.empty,
                    shadow.soft,
                    scanEmpty.reason === 'budget' && styles.emptyBudget,
                  ]}
                >
                  <Text style={styles.emptyTitle}>
                    {scanEmpty.reason === 'budget'
                      ? `Rien sous ${scanEmpty.budget} €/pers`
                      : 'Aucun vol trouvé'}
                  </Text>
                  <Text style={styles.emptyBody}>
                    {scanEmpty.reason === 'budget'
                      ? scanEmpty.cheapest
                        ? `Le moins cher vu : ~${Math.ceil(scanEmpty.cheapest)} €/pers.`
                        : 'Élargis le budget ou les dates, puis relance.'
                      : 'Essaie d’autres dates ou un budget plus large.'}
                  </Text>
                  {isOrganizer ? (
                    <Pressable
                      onPress={() => void scan()}
                      style={styles.emptyCta}
                    >
                      <Text style={styles.emptyCtaText}>Relancer le scan</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              {canRelaunch ? (
                <Pressable
                  onPress={() => setRelaunchOpen(true)}
                  disabled={relaunching || scanning}
                  style={({ pressed }) => [
                    styles.relaunchCard,
                    shadow.lift,
                    (pressed || relaunching) && { opacity: 0.96 },
                  ]}
                >
                  <ImageBackground
                    source={{ uri: destinationImage }}
                    style={styles.relaunchHero}
                    imageStyle={styles.relaunchHeroImg}
                  >
                    <LinearGradient
                      colors={[
                        'rgba(20,12,8,0.15)',
                        'rgba(20,12,8,0.72)',
                        'rgba(20,12,8,0.92)',
                      ]}
                      locations={[0, 0.45, 1]}
                      style={StyleSheet.absoluteFill}
                    />
                    <Text style={styles.relaunchKicker}>
                      {PLANNER_RELAUNCH_KICKER_FR}
                    </Text>
                    <Text style={styles.relaunchTitle}>
                      {plannerRelaunchTitleFr(cityLabel)}
                    </Text>
                    <Text style={styles.relaunchBody}>
                      {PLANNER_RELAUNCH_CARD_FR}
                    </Text>
                    <View style={styles.relaunchCta}>
                      <Text style={styles.relaunchCtaText}>
                        {PLANNER_RELAUNCH_ACTION_FR}
                      </Text>
                    </View>
                  </ImageBackground>
                </Pressable>
              ) : null}
              {accepted?.trip_data &&
              !(reservationFlags.externalFlight && !wantFlightOpt) &&
              wantFlightOpt ? (
                <View style={{ gap: 10 }}>
                  <MobileBoardingPass
                    trip={sanitizeTripAirports(
                      accepted.trip_data as EnrichedTripResponse,
                    )}
                    passengers={pax}
                    pricePerPerson={stayParty.flightPp || stayParty.perPerson}
                    priceCaption={partyPriceCaptionFr(pax, { kind: 'flight' })}
                    flightBooked={
                      reservationFlags.flightBooked &&
                      !reservationFlags.externalFlight
                    }
                    bookingBusy={flightBookingBusy}
                    onBook={() => void bookSelectedFlight()}
                  />
                  {acceptedFlightExpired && isOrganizer ? (
                    <View
                      style={[styles.empty, shadow.soft, styles.emptyBudget]}
                    >
                      <Text style={styles.emptyBody}>
                        {expiredFlightHint}
                      </Text>
                      <Pressable
                        onPress={() => setRelaunchOpen(true)}
                        disabled={relaunching || scanning}
                        style={[
                          styles.emptyCta,
                          (relaunching || scanning) && { opacity: 0.6 },
                        ]}
                      >
                        <Text style={styles.emptyCtaText}>
                          {relaunching
                            ? 'Ouverture…'
                            : PLANNER_FLIGHT_EXPIRED_ACTION_FR}
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ) : null}
              {wantHotelOpt &&
              !(reservationFlags.externalHotel && !wantHotelOpt) ? (
                <View style={[styles.nextStepCard, shadow.soft]}>
                  {showHotelGallery ? (
                    <HotelPhotoGallery
                      variant="hero"
                      hotelId={canFetchHotelGallery ? hotelId : null}
                      seedPhoto={hotelPhoto || destinationImage || null}
                      seedPhotos={
                        hotelSeedPhotos.length
                          ? hotelSeedPhotos
                          : hotelPhoto
                            ? [hotelPhoto]
                            : destinationImage
                              ? [destinationImage]
                              : []
                      }
                      alt={hotelName}
                      hotelName={hotelName}
                      cityLabel={cityLabel}
                      height={240}
                      onHorizontalGesture={setGallerySwipeActive}
                      overlay={
                        <View style={styles.nextStepContent}>
                          <View
                            style={[
                              styles.nextStepBadge,
                              (reservationFlags.hotelBooked ||
                                reservationFlags.hasHotel) &&
                                styles.nextStepBadgeChosen,
                            ]}
                          >
                            <Text
                              style={[
                                styles.nextStepBadgeText,
                                (reservationFlags.hotelBooked ||
                                  reservationFlags.hasHotel) &&
                                  styles.nextStepBadgeTextChosen,
                              ]}
                            >
                              HÔTEL
                            </Text>
                          </View>
                          <Text style={styles.nextStepTitle}>
                            {reservationFlags.hotelBooked ||
                            reservationFlags.hasHotel
                              ? hotelName
                              : 'Choisir mon hôtel'}
                          </Text>
                          <Text style={styles.nextStepBody}>
                            {reservationFlags.hotelBooked ||
                            reservationFlags.hasHotel
                              ? `Séjour à ${cityLabel}.`
                              : `Photos, avis et prix pour ${cityLabel}.`}
                          </Text>
                          <Pressable
                            onPress={() => openMyHotel()}
                            disabled={hotelBusy || skippingHotel}
                            style={({ pressed }) => [
                              styles.nextStepButton,
                              (pressed || hotelBusy) && { opacity: 0.88 },
                            ]}
                          >
                            <Text style={styles.nextStepButtonText}>
                              {hotelBusy
                                ? 'Ouverture…'
                                : reservationFlags.hotelBooked ||
                                    reservationFlags.externalHotel
                                  ? 'Voir mon hôtel →'
                                  : reservationFlags.hasHotel
                                    ? 'Payer ma chambre →'
                                    : 'Choisir mon hôtel →'}
                            </Text>
                          </Pressable>
                          {reservationFlags.canSkipHotel ? (
                            <Pressable
                              onPress={() => void skipHotel()}
                              disabled={skippingHotel || hotelBusy}
                              style={({ pressed }) => [
                                styles.hotelSkipInCard,
                                (skippingHotel || pressed) && { opacity: 0.7 },
                              ]}
                            >
                              <Text style={styles.hotelSkipInCardText}>
                                {skippingHotel ? '…' : 'J’ai déjà un hôtel'}
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      }
                    />
                  ) : (
                    <ImageBackground
                      source={{
                        uri: hotelPhoto || destinationImage,
                      }}
                      style={styles.nextStepImage}
                      imageStyle={styles.nextStepImageRadius}
                    >
                      <LinearGradient
                        colors={[
                          'rgba(31,16,9,0.15)',
                          'rgba(31,16,9,0.94)',
                        ]}
                        style={StyleSheet.absoluteFill}
                      />
                      <View style={styles.nextStepContent}>
                        <View style={styles.nextStepBadge}>
                          <Text style={styles.nextStepBadgeText}>HÔTEL</Text>
                        </View>
                        <Text style={styles.nextStepTitle}>
                          {reservationFlags.hotelBooked ||
                          reservationFlags.hasHotel
                            ? hotelName
                            : 'Choisir mon hôtel'}
                        </Text>
                        <Text style={styles.nextStepBody}>
                          {reservationFlags.hotelBooked ||
                          reservationFlags.hasHotel
                            ? `Séjour à ${cityLabel}.`
                            : `Photos, avis et prix pour ${cityLabel}.`}
                        </Text>
                        <Pressable
                          onPress={() => openMyHotel()}
                          disabled={hotelBusy || skippingHotel}
                          style={({ pressed }) => [
                            styles.nextStepButton,
                            (pressed || hotelBusy) && { opacity: 0.88 },
                          ]}
                        >
                          <Text style={styles.nextStepButtonText}>
                            {hotelBusy
                              ? 'Ouverture…'
                              : reservationFlags.hotelBooked ||
                                  reservationFlags.externalHotel
                                ? 'Voir mon hôtel →'
                                : reservationFlags.hasHotel
                                  ? 'Payer ma chambre →'
                                  : 'Choisir mon hôtel →'}
                          </Text>
                        </Pressable>
                        {reservationFlags.canSkipHotel ? (
                          <Pressable
                            onPress={() => void skipHotel()}
                            disabled={skippingHotel || hotelBusy}
                            style={({ pressed }) => [
                              styles.hotelSkipInCard,
                              (skippingHotel || pressed) && { opacity: 0.7 },
                            ]}
                          >
                            <Text style={styles.hotelSkipInCardText}>
                              {skippingHotel ? '…' : 'J’ai déjà un hôtel'}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </ImageBackground>
                  )}
                </View>
              ) : null}
              {plannerActivitiesEnabled ? (
                <View style={[styles.extrasCard, shadow.soft]}>
                  <ImageBackground
                    source={{ uri: destinationImage }}
                    style={styles.extrasHero}
                    imageStyle={styles.extrasHeroImage}
                  >
                    <LinearGradient
                      colors={['rgba(14,24,40,0.2)', 'rgba(14,24,40,0.92)']}
                      style={StyleSheet.absoluteFill}
                    />
                    <Text style={styles.extrasKicker}>À VIVRE SUR PLACE</Text>
                    <Text style={styles.extrasTitle}>
                      Activités à {cityLabel}
                    </Text>
                    <Text style={styles.extrasSubtitle}>
                      Transforme le séjour en souvenirs.
                    </Text>
                  </ImageBackground>
                  <View style={styles.extrasBody}>
                    <ActivityStepPanel
                      plannedTripId={trip.id}
                      draftToken={
                        flightDraft?.draft_token ||
                        workspace?.draft_token ||
                        null
                      }
                      citySlug={citySlug}
                      sourceItineraryId={resolvedPopItineraryId}
                      fromPop={fromPopSource}
                      enabled={plannerActivitiesEnabled}
                      surface="planner"
                      onItemsChange={onActivityItemsChange}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          }
          voyageurs={
            <TravelersSection
              members={trip.members || []}
              seats={trip.passengers}
              currentUserId={viewUser?.id}
              isOrganizer={!!isOrganizer}
              busy={membersBusy}
              inviteToken={trip.invite_token}
              tripName={trip.name}
              onAdd={addMember}
              onRemove={removeMember}
            />
          }
          programme={
            fromPopSource ? (
              <View style={{ gap: 12 }}>
                {!popProgrammeDays.length ? (
                  <Text
                    style={{
                      fontFamily: fonts.medium,
                      fontSize: 13,
                      color: '#8A7B6E',
                    }}
                  >
                    Les étapes du Pop apparaîtront ici.
                  </Text>
                ) : (
                  popProgrammeDays.map((day) => (
                    <View key={day.dayOffset} style={{ marginBottom: 8 }}>
                      <ParcoursDayHeader
                        label={day.label}
                        items={day.items}
                      />
                      {day.items.map((it, i) => (
                        <ParcoursStepBlock
                          key={it.id || `${day.dayOffset}-${i}`}
                          item={it}
                          index={i}
                          momentLabel={momentLabelFr(it.moment) || null}
                          travelMinutes={travelMinutesFromMeta(
                            it.meta || null,
                          )}
                        />
                      ))}
                    </View>
                  ))
                )}
              </View>
            ) : (
              <View style={{ gap: 16 }}>
                <Text
                  style={{
                    fontFamily: fonts.semibold,
                    fontSize: 17,
                    color: colors.ink,
                  }}
                >
                  Programme
                </Text>
                {programmeMobile.needsDates ? (
                  <Text
                    style={{
                      fontFamily: fonts.medium,
                      fontSize: 13,
                      color: '#6B5C50',
                      lineHeight: 19,
                    }}
                  >
                    Les jours apparaîtront quand les dates seront fixées.
                  </Text>
                ) : null}
                {programmeMobile.unplaced.length > 0 ? (
                  <View
                    style={{
                      backgroundColor: '#fff',
                      borderRadius: 16,
                      padding: 14,
                      gap: 6,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: '#EDE4DC',
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: fonts.semibold,
                        fontSize: 15,
                        color: colors.ink,
                      }}
                    >
                      À placer
                    </Text>
                    <Text
                      style={{
                        fontFamily: fonts.medium,
                        fontSize: 12,
                        color: '#8A7B6E',
                      }}
                    >
                      {programmeMobile.unplacedHint}
                    </Text>
                    {programmeMobile.unplaced.map((it) => (
                      <Text
                        key={it.id}
                        style={{
                          fontFamily: fonts.semibold,
                          fontSize: 14,
                          color: colors.ink,
                        }}
                      >
                        {it.title}
                      </Text>
                    ))}
                  </View>
                ) : null}
                {programmeMobile.days.map((d) => (
                  <View key={d.dayOffset} style={{ gap: 10 }}>
                    <Text
                      style={{
                        fontFamily: fonts.semibold,
                        fontSize: 15,
                        color: colors.ink,
                        textTransform: 'capitalize',
                      }}
                    >
                      {d.label}
                    </Text>
                    {d.empty ? (
                      <Text
                        style={{
                          fontFamily: fonts.medium,
                          fontSize: 13,
                          color: '#C4B8AC',
                        }}
                      >
                        Journée libre
                      </Text>
                    ) : (
                      d.slots.map((slot) => (
                        <View key={slot.moment} style={{ gap: 6 }}>
                          <Text
                            style={{
                              fontFamily: fonts.semibold,
                              fontSize: 11,
                              letterSpacing: 1.2,
                              textTransform: 'uppercase',
                              color: '#A3988C',
                            }}
                          >
                            {slot.label}
                          </Text>
                          {slot.items.map((it) => (
                            <Pressable
                              key={it.id}
                              onPress={() => {
                                if (it.action === 'scan') void scan()
                                else if (it.action === 'flight')
                                  void bookSelectedFlight()
                                else if (it.action === 'hotel') {
                                  const token =
                                    flightDraft?.draft_token ||
                                    workspace?.draft_token ||
                                    null
                                  if (token) {
                                    navigation.navigate('HotelCompose', {
                                      draftToken: token,
                                    })
                                  }
                                } else if (it.action === 'activity') {
                                  setPathTab('apercu')
                                }
                              }}
                              style={{
                                backgroundColor: '#F7F4EF',
                                borderRadius: 16,
                                paddingHorizontal: 14,
                                paddingVertical: 12,
                                gap: 4,
                              }}
                            >
                              <Text
                                style={{
                                  fontFamily: fonts.semibold,
                                  fontSize: 14,
                                  color: colors.ink,
                                }}
                              >
                                {it.title}
                              </Text>
                              {it.subtitle ? (
                                <Text
                                  style={{
                                    fontFamily: fonts.medium,
                                    fontSize: 12,
                                    color: '#8A7B6E',
                                  }}
                                >
                                  {it.subtitle}
                                </Text>
                              ) : null}
                              {it.notes ? (
                                <Text
                                  style={{
                                    fontFamily: fonts.medium,
                                    fontSize: 12,
                                    color: '#6B5C50',
                                  }}
                                >
                                  {it.notes}
                                </Text>
                              ) : null}
                            </Pressable>
                          ))}
                        </View>
                      ))
                    )}
                  </View>
                ))}
              </View>
            )
          }
        />
        <RelaunchDatesSheet
          visible={relaunchOpen}
          busy={relaunching}
          cityLabel={cityLabel}
          onClose={() => !relaunching && setRelaunchOpen(false)}
          onConfirm={(dates) => void relaunchWithDates(dates)}
        />
        <FlexibleDatesModal
          visible={datesPickerOpen}
          value={editDates}
          onChange={setEditDates}
          onClose={() => {
            if (savingCriteria) return
            if (datesPickerMode === 'commit') {
              void saveEditedDates(editDates)
            } else {
              setDatesPickerOpen(false)
              setDatesPickerMode('draft')
            }
          }}
        />
        <LaunchPopSheet
          visible={launchPopOpen}
          title={trip.name}
          items={popProgrammeItems}
          itineraryId={tripMeta.source_itinerary_id || undefined}
          onClose={() => setLaunchPopOpen(false)}
        />
      </View>
    )
  }

  return (
    <View style={styles.root}>
      <ScreenBackground />
      {/* v1: same parcours-style back (native header removed) */}
      <View
        pointerEvents="box-none"
        style={[styles.fixedBackHeader, { paddingTop: insets.top + 12 }]}
      >
        <Pressable
          onPress={goBackFromTrip}
          style={styles.fixedBackBtn}
          hitSlop={8}
          accessibilityLabel={
            fromParcours ? 'Retour au parcours' : 'Retour'
          }
        >
          <Text style={styles.fixedBackChevron}>‹</Text>
        </Pressable>
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        scrollEnabled={!gallerySwipeActive}
        contentContainerStyle={{
          padding: spacing.xl,
          paddingTop: insets.top + 56,
          paddingBottom: insets.bottom + 40,
          gap: 16,
        }}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />
        }
      >
      <ImageBackground
        source={{ uri: destinationImage }}
        style={[styles.hero, shadow.lift]}
        imageStyle={styles.heroImage}
      >
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(17,10,7,0.2)', 'rgba(24,13,8,0.92)']}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.heroContent} pointerEvents="box-none">
          <Text style={styles.kicker}>PROCHAIN DÉPART · {cityLabel.toUpperCase()}</Text>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={2}>
              {trip.name}
            </Text>
            {isOrganizer ? (
              <Pressable
                onPress={startRename}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Renommer"
                style={({ pressed }) => [
                  styles.renameChip,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <PencilIcon size={15} color={colors.white} />
              </Pressable>
            ) : null}
          </View>
          {!hidePopFlightChrome ? (
            <View style={styles.heroChips}>
              <View style={styles.heroChip}>
                <Text style={styles.heroChipText}>
                  {departureRouteLabel(trip.departure_airport)}
                  {trip.arrival_airport
                    ? ` → ${trip.arrival_airport.replace(/,/g, ' · ')}`
                    : ' · inspire'}
                </Text>
              </View>
            </View>
          ) : null}
          {trip.dates_depart[0] && trip.dates_retour[0] ? (
            <View style={styles.metaRow}>
              <Text style={styles.meta}>
                {formatTripDateRangeFr(
                  trip.dates_depart[0].date,
                  trip.dates_retour[trip.dates_retour.length - 1].date,
                )}
              </Text>
              {canEditDates ? (
                <Pressable
                  onPress={openEditDates}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Modifier les dates"
                  style={({ pressed }) => [
                    styles.dateEditChipHero,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <PencilIcon size={14} color={colors.white} />
                </Pressable>
              ) : null}
            </View>
          ) : canEditDates ? (
            <Pressable
              onPress={openEditDates}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Choisir les dates"
              style={styles.dateEditChipHero}
            >
              <PencilIcon size={14} color={colors.white} />
            </Pressable>
          ) : null}
        </View>
      </ImageBackground>

      <View style={[styles.pipelineCard, shadow.soft]}>
        <Text style={styles.pipelineTitle}>Ton parcours</Text>
        <Text style={styles.pipelineSub}>
          Vol → Hôtel
          {plannerActivitiesEnabled ? ' → Activités' : ''}
          {plannerActivitiesEnabled ? '.' : '. Activités bientôt.'}
        </Text>
        <StayPipelineStepper steps={pipelineForUi} onStepPress={onPipelineStep} />
        {reservationToken &&
        reservationFlags.hotelBooked ? (
          <Pressable
            onPress={openReservations}
            style={({ pressed }) => [
              styles.reservationsBtn,
              pressed && { opacity: 0.88 },
            ]}
          >
            <Text style={styles.reservationsBtnText}>Voir les réservations</Text>
          </Pressable>
        ) : null}
      </View>

      {!accepted && !scanning && pending.length === 0 && !scanEmpty ? (
        <View style={[styles.nextStepCardMuted, shadow.soft]}>
          <View style={[styles.nextStepBadge, styles.nextStepBadgeMuted]}>
            <Text style={[styles.nextStepBadgeText, styles.nextStepBadgeTextMuted]}>
              ÉTAPE 1
            </Text>
          </View>
          <Text style={styles.nextStepTitleDark}>Trouver un vol</Text>
          <Text style={styles.nextStepBodyDark}>
            {isOrganizer
              ? 'Scanne les prix dans ton budget, puis accepte une proposition.'
              : 'L’organisateur scanne et choisit le vol pour tout le monde.'}
          </Text>
          {reservationFlags.canSkipFlight && !useGuestPreview ? (
            <Pressable
              onPress={() => void skipFlight()}
              disabled={skippingFlight}
              style={({ pressed }) => [
                styles.flightSkipInCard,
                (skippingFlight || pressed) && { opacity: 0.7 },
              ]}
            >
              <Text style={styles.flightSkipInCardText}>
                {skippingFlight ? '…' : 'J’ai déjà un vol'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {trip.route_ok === false ? (
        <View style={[styles.routeWarn, shadow.soft]}>
          <Text style={styles.routeWarnTitle}>Route plus desservie</Text>
          <Text style={styles.routeWarnBody}>
            Plus de vols vers {(trip.invalid_arrival_codes || []).join(', ')} depuis{' '}
            {departureRouteLabel(trip.departure_airport)}.
          </Text>
          {isOrganizer ? (
            <Pressable
              onPress={() => void clearStaleArrival()}
              style={styles.routeWarnBtn}
            >
              <Text style={styles.routeWarnBtnText}>Passer en inspire</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {isOrganizer && trip.status !== 'locked' ? (
        fromPopSource && popProgrammeItems.length ? (
          <Button
            label="Lancer ce Pop"
            left={<LaunchPopPlayMark />}
            onPress={() => setLaunchPopOpen(true)}
          />
        ) : fromPopSource ? null : (
          <Button
            label={scanning ? 'Scan en cours…' : 'Scanner les prix'}
            onPress={() => void scan()}
            loading={scanning}
            disabled={scanning}
          />
        )
      ) : null}

      {reservationFlags.externalFlight && !scanning ? (
        <View style={[styles.skipFlightCard, shadow.soft]}>
          <Text style={styles.skipFlightTitle}>Vol ailleurs</Text>
          <Text style={styles.skipFlightBody}>
            Tu continues sur l’hôtel sans passer par WayPop pour le vol.
          </Text>
          {reservationFlags.externalHotel ? (
            <Text style={styles.skipFlightBody}>Hôtel aussi réservé ailleurs.</Text>
          ) : (
            <>
              <Button
                label={hotelBusy ? 'Ouverture…' : 'Composer l’hôtel'}
                onPress={() => {
                  const token = flightDraft?.draft_token || workspace?.draft_token
                  if (token) navigation.navigate('HotelCompose', { draftToken: token })
                  else void skipFlight()
                }}
                loading={hotelBusy}
                disabled={hotelBusy || skippingHotel}
              />
              {reservationFlags.canSkipHotel ? (
                <Pressable
                  onPress={() => void skipHotel()}
                  disabled={skippingHotel}
                  style={styles.changeFlightBtn}
                >
                  <Text style={styles.changeFlightText}>
                    {skippingHotel ? '…' : 'J’ai déjà un hôtel'}
                  </Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      ) : null}

      {accepted && !scanning && !reservationFlags.externalFlight ? (
        <View style={styles.section}>
          <MobileBoardingPass
            trip={sanitizeTripAirports(accepted.trip_data)}
            passengers={pax}
            pricePerPerson={stayParty.flightPp || stayParty.perPerson}
            priceCaption={partyPriceCaptionFr(pax, { kind: 'flight' })}
            bookingBusy={flightBookingBusy}
            flightBooked={reservationFlags.flightBooked}
            canEditModalities={
              isOrganizer &&
              !reservationFlags.flightBooked &&
              !reservationFlags.hotelBooked
            }
            showModalities={showModalities}
            modalitiesBusy={reopeningFlight || savingCriteria || scanning}
            onToggleModalities={() => setShowModalities((v) => !v)}
            onBook={() => void bookSelectedFlight()}
          />
          {acceptedFlightExpired && isOrganizer ? (
            <View
              style={[
                styles.empty,
                shadow.soft,
                styles.emptyBudget,
                { marginTop: 10 },
              ]}
            >
              <Text style={styles.emptyBody}>{expiredFlightHint}</Text>
              <Pressable
                onPress={() => setRelaunchOpen(true)}
                disabled={relaunching || scanning}
                style={[styles.emptyCta, (relaunching || scanning) && { opacity: 0.6 }]}
              >
                <Text style={styles.emptyCtaText}>
                  {relaunching
                    ? 'Ouverture…'
                    : PLANNER_FLIGHT_EXPIRED_ACTION_FR}
                </Text>
              </Pressable>
            </View>
          ) : null}
          {isOrganizer &&
          !reservationFlags.flightBooked &&
          !reservationFlags.hotelBooked &&
          showModalities ? (
            <View style={[styles.modalitiesCard, shadow.soft]}>
              <View style={styles.modalitiesEditor}>
                <Text style={styles.modalitiesLabel}>Dates</Text>
                <Pressable
                  onPress={() => {
                    setDatesPickerMode('draft')
                    setDatesPickerOpen(true)
                  }}
                  style={styles.changeFlightBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Modifier les dates"
                >
                  <View style={styles.datesEditRow}>
                    <Text style={styles.changeFlightText}>
                      {editDates.dates_depart[0] && editDates.dates_retour[0]
                        ? formatTripDateRangeFr(
                            editDates.dates_depart[0].date,
                            editDates.dates_retour[
                              editDates.dates_retour.length - 1
                            ].date,
                          )
                        : 'Choisir les dates'}
                    </Text>
                    <PencilIcon size={14} color={colors.inkSoft} />
                  </View>
                </Pressable>
                <Text style={styles.modalitiesLabel}>
                  Budget max · {editBudget} €/pers
                </Text>
                <View style={styles.budgetRow}>
                  <Pressable
                    onPress={() =>
                      onBudgetChange(Math.max(20, editBudget - 10))
                    }
                    style={styles.budgetBtn}
                  >
                    <Text style={styles.budgetBtnText}>−</Text>
                  </Pressable>
                  <Text style={styles.budgetValue}>{editBudget} €</Text>
                  <Pressable
                    onPress={() =>
                      onBudgetChange(Math.min(1000, editBudget + 10))
                    }
                    style={styles.budgetBtn}
                  >
                    <Text style={styles.budgetBtnText}>+</Text>
                  </Pressable>
                </View>
                <Button
                  label={
                    savingCriteria || scanning
                      ? 'Scan…'
                      : 'Enregistrer et rescanner'
                  }
                  onPress={() => void updateBudgetAndRescan()}
                  loading={savingCriteria || scanning}
                  disabled={savingCriteria || scanning || reopeningFlight}
                />
                <Pressable
                  onPress={() => void changeFlightChoice()}
                  disabled={reopeningFlight || scanning || savingCriteria}
                  style={styles.changeFlightBtn}
                >
                  <Text style={styles.changeFlightText}>
                    {reopeningFlight ? 'Ouverture…' : 'Choisir un autre vol'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => void removeSelectedFlight()}
                  disabled={reopeningFlight || scanning || savingCriteria}
                  style={[styles.changeFlightBtn, styles.removeFlightBtn]}
                >
                  <Text style={styles.removeFlightText}>
                    {reopeningFlight ? 'Suppression…' : 'Supprimer le vol'}
                  </Text>
                </Pressable>
                {reservationFlags.canSkipFlight ? (
                  <Pressable
                    onPress={() => void skipFlight()}
                    disabled={skippingFlight || scanning || savingCriteria}
                    style={styles.changeFlightBtn}
                  >
                    <Text style={styles.changeFlightText}>
                      {skippingFlight ? 'Ouverture…' : 'J’ai déjà un vol'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
          {reservationFlags.externalHotel ? (
            <View style={[styles.skipFlightCard, shadow.soft]}>
              <Text style={styles.skipFlightTitle}>Hôtel ailleurs</Text>
              <Text style={styles.skipFlightBody}>
                Tu as sauté l’étape hôtel WayPop.
              </Text>
            </View>
          ) : null}
          {!reservationFlags.externalHotel ? (
            <View style={[styles.nextStepCard, shadow.soft]}>
              {showHotelGallery ? (
                <HotelPhotoGallery
                  variant="hero"
                  hotelId={canFetchHotelGallery ? hotelId : null}
                  seedPhoto={hotelPhoto || destinationImage || null}
                  seedPhotos={
                    hotelSeedPhotos.length
                      ? hotelSeedPhotos
                      : hotelPhoto
                        ? [hotelPhoto]
                        : destinationImage
                          ? [destinationImage]
                          : []
                  }
                  alt={hotelName}
                  hotelName={hotelName}
                  cityLabel={cityLabel}
                  height={280}
                  onHorizontalGesture={setGallerySwipeActive}
                  overlay={
                    <View style={styles.nextStepContent}>
                      <View
                        style={[
                          styles.nextStepBadge,
                          (reservationFlags.hotelBooked ||
                            reservationFlags.hasHotel) &&
                            styles.nextStepBadgeChosen,
                        ]}
                      >
                        <Text
                          style={[
                            styles.nextStepBadgeText,
                            (reservationFlags.hotelBooked ||
                              reservationFlags.hasHotel) &&
                              styles.nextStepBadgeTextChosen,
                          ]}
                        >
                          {reservationFlags.hotelBooked ||
                          reservationFlags.hasHotel
                            ? 'HÔTEL'
                            : 'PROCHAINE ÉTAPE'}
                        </Text>
                      </View>
                      <Text style={styles.nextStepTitle}>
                        {reservationFlags.hotelBooked ||
                        reservationFlags.hasHotel
                          ? hotelName
                          : 'Choisir mon hôtel'}
                      </Text>
                      <Text style={styles.nextStepBody}>
                        {reservationFlags.hotelBooked ||
                        reservationFlags.hasHotel
                          ? `Séjour à ${cityLabel}.`
                          : `Photos, avis et prix réels pour séjourner à ${cityLabel}.`}
                      </Text>
                      <Pressable
                        onPress={() => openMyHotel()}
                        disabled={hotelBusy || skippingHotel}
                        style={({ pressed }) => [
                          styles.nextStepButton,
                          (pressed || hotelBusy) && { opacity: 0.88 },
                        ]}
                      >
                        <Text style={styles.nextStepButtonText}>
                          {hotelBusy
                            ? 'Ouverture…'
                            : reservationFlags.hotelBooked ||
                                reservationFlags.externalHotel
                              ? 'Voir mon hôtel →'
                              : reservationFlags.hasHotel
                                ? 'Payer ma chambre →'
                                : 'Choisir mon hôtel →'}
                        </Text>
                      </Pressable>
                      {reservationFlags.canSkipHotel ? (
                        <Pressable
                          onPress={() => void skipHotel()}
                          disabled={skippingHotel || hotelBusy}
                          style={({ pressed }) => [
                            styles.hotelSkipInCard,
                            (skippingHotel || pressed) && { opacity: 0.7 },
                          ]}
                        >
                          <Text style={styles.hotelSkipInCardText}>
                            {skippingHotel ? '…' : 'J’ai déjà un hôtel'}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  }
                />
              ) : (
                <ImageBackground
                  source={{
                    uri: hotelPhoto || destinationImage,
                  }}
                  style={styles.nextStepImage}
                  imageStyle={styles.nextStepImageRadius}
                >
                  <LinearGradient
                    colors={['rgba(31,16,9,0.15)', 'rgba(31,16,9,0.94)']}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={styles.nextStepContent}>
                    <View
                      style={[
                        styles.nextStepBadge,
                        (reservationFlags.hotelBooked ||
                          reservationFlags.hasHotel) &&
                          styles.nextStepBadgeChosen,
                      ]}
                    >
                      <Text
                        style={[
                          styles.nextStepBadgeText,
                          (reservationFlags.hotelBooked ||
                            reservationFlags.hasHotel) &&
                            styles.nextStepBadgeTextChosen,
                        ]}
                      >
                        {reservationFlags.hotelBooked ||
                        reservationFlags.hasHotel
                          ? 'HÔTEL'
                          : 'PROCHAINE ÉTAPE'}
                      </Text>
                    </View>
                    <Text style={styles.nextStepTitle}>
                      {reservationFlags.hotelBooked || reservationFlags.hasHotel
                        ? hotelName
                        : 'Choisir mon hôtel'}
                    </Text>
                    <Text style={styles.nextStepBody}>
                      {reservationFlags.hotelBooked || reservationFlags.hasHotel
                        ? `Séjour à ${cityLabel}.`
                        : `Photos, avis et prix réels pour séjourner à ${cityLabel}.`}
                    </Text>
                    <Pressable
                      onPress={() => openMyHotel()}
                      disabled={hotelBusy || skippingHotel}
                      style={({ pressed }) => [
                        styles.nextStepButton,
                        (pressed || hotelBusy) && { opacity: 0.88 },
                      ]}
                    >
                      <Text style={styles.nextStepButtonText}>
                        {hotelBusy
                          ? 'Ouverture…'
                          : reservationFlags.hotelBooked ||
                              reservationFlags.externalHotel
                            ? 'Voir mon hôtel →'
                            : reservationFlags.hasHotel
                              ? 'Payer ma chambre →'
                              : 'Choisir mon hôtel →'}
                      </Text>
                    </Pressable>
                    {reservationFlags.canSkipHotel ? (
                      <Pressable
                        onPress={() => void skipHotel()}
                        disabled={skippingHotel || hotelBusy}
                        style={({ pressed }) => [
                          styles.hotelSkipInCard,
                          (skippingHotel || pressed) && { opacity: 0.7 },
                        ]}
                      >
                        <Text style={styles.hotelSkipInCardText}>
                          {skippingHotel ? '…' : 'J’ai déjà un hôtel'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </ImageBackground>
              )}
            </View>
          ) : null}
          {!isOrganizer ? (
            <Text style={styles.roleHint}>
              Tu peux réserver ton vol et composer ton hôtel pour toi. Seul
              l’organisateur décide pour tout le monde.
            </Text>
          ) : null}
        </View>
      ) : null}

      {!scanning && plannerActivitiesEnabled ? (
        <View
          ref={extrasRef}
          style={styles.section}
          onLayout={(e) => {
            extrasOffsetY.current = e.nativeEvent.layout.y
          }}
        >
          <View style={[styles.extrasCard, shadow.soft]}>
            <ImageBackground
              source={{ uri: destinationImage }}
              style={styles.extrasHero}
              imageStyle={styles.extrasHeroImage}
            >
              <LinearGradient
                colors={['rgba(14,24,40,0.2)', 'rgba(14,24,40,0.92)']}
                style={StyleSheet.absoluteFill}
              />
              <Text style={styles.extrasIcon}>🎟️</Text>
              <Text style={styles.extrasKicker}>À VIVRE SUR PLACE</Text>
              <Text style={styles.extrasTitle}>Activités à {cityLabel}</Text>
              <Text style={styles.extrasSubtitle}>
                Transforme le séjour en souvenirs.
              </Text>
            </ImageBackground>
            <View style={styles.extrasBody}>
              <ActivityStepPanel
                draftToken={
                  useGuestPreview
                    ? null
                    : flightDraft?.draft_token || workspace?.draft_token
                }
                plannedTripId={tripId}
                citySlug={citySlug}
                sourceItineraryId={resolvedPopItineraryId}
                fromPop={fromPopSource}
                enabled={plannerActivitiesEnabled}
                surface="planner"
                onItemsChange={onActivityItemsChange}
              />
            </View>
          </View>
        </View>
      ) : null}

      {!scanning &&
      stayPriceIncludesHotel &&
      stayParty.perPerson > 0 ? (
        <View style={styles.section} accessibilityLabel="Prix du séjour">
          <View style={[styles.stayTotalStrip, shadow.soft]}>
            <View style={styles.stayTotalHeader}>
              <Text style={styles.stayTotalKicker}>RÉCAPITULATIF</Text>
              <Text style={styles.stayTotalTitle}>
                {reservationFlags.flightBooked && reservationFlags.hotelBooked
                  ? 'Séjour réservé'
                  : 'Prix du séjour'}
              </Text>
              <Text style={styles.stayTotalHint}>
                {pax > 1 ? 'Vol + hôtel · par personne' : 'Vol + hôtel'}
              </Text>
            </View>

            <View style={styles.stayTotalBody}>
              <View style={styles.stayTotalRows}>
                <View style={styles.stayTotalRow}>
                  <Text style={styles.stayTotalRowLabel}>
                    Vol{' '}
                    <Text style={styles.stayTotalRowHint}>(hors options)</Text>
                  </Text>
                  <Text style={styles.stayTotalRowValue}>
                    {stayParty.flightPp} €
                  </Text>
                </View>
                <View style={styles.stayTotalRow}>
                  <Text style={styles.stayTotalRowLabel}>Hôtel</Text>
                  <Text style={styles.stayTotalRowValue}>
                    {stayParty.hotelPp} €
                  </Text>
                </View>
              </View>

              <View style={styles.stayTotalFooter}>
                <View style={styles.stayTotalFooterCopy}>
                  <Text style={styles.stayTotalFooterLabel}>
                    {pax > 1 ? 'Par personne' : 'Total'}
                  </Text>
                  {pax > 1 ? (
                    <Text style={styles.stayTotalParty}>
                      Soit {stayParty.total} € pour {pax} personnes
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.stayTotalPrice}>
                  {stayParty.perPerson}
                  <Text style={styles.stayTotalPriceEuro}> €</Text>
                </Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      <TravelersSection
        members={trip.members || []}
        seats={trip.passengers}
        currentUserId={viewUser?.id}
        isOrganizer={!!isOrganizer}
        busy={membersBusy}
        inviteToken={trip.invite_token}
        tripName={trip.name}
        onAdd={addMember}
        onRemove={removeMember}
      />

      {scanning && pending.length === 0 ? (
        <PlannerScanPanel
          fromLabel={departureRouteLabel(trip.departure_airport)}
          toLabel={
            trip.arrival_airport
              ? trip.arrival_airport.replace(/,/g, ' · ')
              : 'inspire'
          }
        />
      ) : null}

      {pending.length > 0 ? (
        <View style={[styles.section, scanning ? { opacity: 0.7 } : null]}>
          <Text style={styles.sectionTitle}>1 · Choisir un vol ({pending.length})</Text>
          {scanning ? (
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 13,
                color: colors.primaryDeep,
                marginBottom: 8,
              }}
            >
              On vérifie les prix…
            </Text>
          ) : null}
          <ProposalCarousel count={pending.length}>
            {pending.map((p) => (
              <ProposalBlock
                key={p.id}
                proposal={p}
                passengers={trip.passengers}
                isOrganizer={isOrganizer}
                busy={acting === p.id || scanning}
                onAccept={() => void accept(p.id)}
                onReject={() => void reject(p.id)}
              />
            ))}
          </ProposalCarousel>
          {reservationFlags.canSkipFlight && !useGuestPreview ? (
            <Pressable
              onPress={() => void skipFlight()}
              disabled={skippingFlight || scanning}
              style={styles.changeFlightBtn}
            >
              <Text style={styles.changeFlightText}>
                {skippingFlight ? 'Ouverture…' : 'J’ai déjà un vol'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!accepted && pending.length === 0 && !scanning ? (
        scanEmpty ? (
          <View
            style={[
              styles.empty,
              shadow.soft,
              scanEmpty.reason === 'budget' && styles.emptyBudget,
            ]}
          >
            <Text style={styles.emptyTitle}>
              {scanEmpty.reason === 'budget'
                ? `Rien sous ${scanEmpty.budget} €/pers`
                : 'Aucun vol trouvé'}
            </Text>
            <Text style={styles.emptyBody}>
              {scanEmpty.reason === 'budget'
                ? scanEmpty.cheapest
                  ? `Le moins cher vu : ~${Math.ceil(scanEmpty.cheapest)} €/pers. Monte un peu le budget et relance.`
                  : 'Élargis le budget ou les dates, puis relance le scan.'
                : isOrganizer
                  ? 'Essaie d’autres dates ou un budget plus large.'
                  : 'L’organisateur n’a pas encore trouvé de vol.'}
            </Text>
            {isOrganizer && scanEmpty.reason === 'budget' ? (
              <View style={styles.budgetEdit}>
                <Text style={styles.budgetLabel}>
                  Nouveau budget : {Math.round(editBudget)} €/pers
                </Text>
                <View style={styles.budgetRow}>
                  {[
                    Math.max(scanEmpty.budget + 20, 80),
                    scanEmpty.cheapest
                      ? Math.ceil(scanEmpty.cheapest / 10) * 10
                      : scanEmpty.budget + 50,
                    scanEmpty.budget + 100,
                  ]
                    .filter((v, i, a) => a.indexOf(v) === i && v > scanEmpty.budget)
                    .slice(0, 3)
                    .map((v) => (
                      <Pressable
                        key={v}
                        onPress={() => onBudgetChange(v)}
                        style={[
                          styles.budgetChip,
                          editBudget === v && styles.budgetChipOn,
                        ]}
                      >
                        <Text
                          style={[
                            styles.budgetChipText,
                            editBudget === v && styles.budgetChipTextOn,
                          ]}
                        >
                          {v} €
                        </Text>
                      </Pressable>
                    ))}
                </View>
                <Button
                  label={savingCriteria ? '…' : 'Mettre à jour et rescanner'}
                  onPress={() => void bumpBudgetAndScan()}
                  loading={savingCriteria}
                  disabled={savingCriteria}
                />
              </View>
            ) : isOrganizer ? (
              <Button label="Relancer le scan" onPress={() => void scan()} />
            ) : null}
            {reservationFlags.canSkipFlight && !useGuestPreview ? (
              <Pressable
                onPress={() => void skipFlight()}
                disabled={skippingFlight}
                style={({ pressed }) => [
                  styles.flightSkipInCard,
                  (skippingFlight || pressed) && { opacity: 0.7 },
                ]}
              >
                <Text style={styles.flightSkipInCardText}>
                  {skippingFlight ? '…' : 'J’ai déjà un vol'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null
      ) : null}

      {isOrganizer ? (
        <View style={styles.tripDangerZone}>
          {trip.status !== 'completed' ? (
            <Pressable
              onPress={confirmComplete}
              disabled={deleting}
              style={[styles.archiveBtn, deleting && { opacity: 0.5 }]}
            >
              {deleting ? (
                <ActivityIndicator color={colors.inkSoft} />
              ) : (
                <Text style={styles.archiveText}>Archiver le séjour</Text>
              )}
            </Pressable>
          ) : null}
          <Pressable
            onPress={confirmDelete}
            disabled={deleting}
            style={[styles.deleteBtn, deleting && { opacity: 0.5 }]}
          >
            {deleting ? (
              <ActivityIndicator color={colors.danger} />
            ) : (
              <Text style={styles.deleteText}>Supprimer le voyage</Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </ScrollView>

      <Modal
        visible={editingName}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!savingName) setEditingName(false)
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.renameOverlay}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!savingName) setEditingName(false)
            }}
          />
          <View style={[styles.renameSheet, shadow.lift]}>
            <Text style={styles.renameTitle}>Nom du voyage</Text>
            <TextInput
              value={nameDraft}
              onChangeText={setNameDraft}
              autoFocus
              maxLength={80}
              editable={!savingName}
              placeholder="Ex. Weekend Madrid"
              placeholderTextColor={colors.faint}
              style={styles.renameInput}
              returnKeyType="done"
              onSubmitEditing={() => void saveRename()}
            />
            <View style={styles.renameActions}>
              <Pressable
                onPress={() => setEditingName(false)}
                disabled={savingName}
                style={styles.renameCancel}
              >
                <Text style={styles.renameCancelText}>Annuler</Text>
              </Pressable>
              <Pressable
                onPress={() => void saveRename()}
                disabled={savingName}
                style={({ pressed }) => [
                  styles.renameSave,
                  (savingName || pressed) && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.renameSaveText}>
                  {savingName ? '…' : 'Enregistrer'}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <FlexibleDatesModal
        visible={datesPickerOpen}
        value={editDates}
        onChange={setEditDates}
        onClose={() => {
          if (savingCriteria) return
          if (datesPickerMode === 'commit') {
            void saveEditedDates(editDates)
          } else {
            setDatesPickerOpen(false)
            setDatesPickerMode('draft')
          }
        }}
      />
      <LaunchPopSheet
        visible={launchPopOpen}
        title={trip.name}
        items={popProgrammeItems}
        itineraryId={tripMeta.source_itinerary_id || undefined}
        onClose={() => setLaunchPopOpen(false)}
      />
    </View>
  )
}

function PriceWatchBanner({
  enabled,
  budget,
  intervalSeconds,
  watchInterval,
  busy,
  onIntervalChange,
  onToggle,
}: {
  enabled: boolean
  budget: number
  intervalSeconds: number
  watchInterval: number
  busy: boolean
  onIntervalChange: (n: number) => void
  onToggle: () => void
}) {
  if (enabled) {
    return (
      <View style={[styles.watchActive, shadow.soft]}>
        <View style={styles.watchLiveRow}>
          <View style={styles.watchLiveDot} />
          <Text style={styles.watchActiveKicker}>Surveillance en cours</Text>
        </View>
        <Text style={styles.watchActiveBody}>
          On guette les vols sous {budget}€/pers et on prévient tout le monde à la moindre
          bonne affaire.
        </Text>
        <Text style={styles.watchMeta}>
          Vérification toutes les {Math.floor((intervalSeconds || 3600) / 60)} min
        </Text>
        <Button
          label="Arrêter la surveillance"
          onPress={onToggle}
          loading={busy}
          disabled={busy}
          variant="secondary"
        />
      </View>
    )
  }

  return (
    <LinearGradient
      colors={['#FFF1E8', '#FFFFFF', '#FFE8DC']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.watchSell, shadow.soft]}
    >
      <Text style={styles.watchKicker}>Astuce voyage</Text>
      <Text style={styles.watchTitle}>Les prix baissent, on vous prévient</Text>
      <Text style={styles.watchHint}>
        Activez la surveillance : on scanne vos dates en continu et on prévient tout le
        monde dès qu’un vol passe sous {budget}€/pers.
      </Text>
      {(
        [
          'Scan automatique, même quand l’app est fermée',
          'Alerte email à tout le monde',
          'Uniquement si le prix bat votre budget',
        ] as const
      ).map((line) => (
        <View key={line} style={styles.watchBenefit}>
          <View style={styles.watchCheck}>
            <Text style={styles.watchCheckText}>✓</Text>
          </View>
          <Text style={styles.watchBenefitText}>{line}</Text>
        </View>
      ))}
      <Text style={styles.watchIntervalLabel}>Fréquence</Text>
      <View style={styles.intervalRow}>
        {(
          [
            [900, '15 min'],
            [3600, '1 h'],
            [21600, '6 h'],
            [86400, '24 h'],
          ] as const
        ).map(([sec, label]) => (
          <Pressable
            key={sec}
            onPress={() => onIntervalChange(sec)}
            style={[
              styles.intervalChip,
              watchInterval === sec && styles.intervalChipOn,
            ]}
          >
            <Text
              style={[
                styles.intervalChipText,
                watchInterval === sec && styles.intervalChipTextOn,
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Button
        label="Activer la surveillance"
        onPress={onToggle}
        loading={busy}
        disabled={busy}
      />
    </LinearGradient>
  )
}

const MODALITIES_TIP =
  'Tant que le vol n’est pas réservé, tu peux changer budget, dates ou relancer un scan.'

function MobileBoardingPass({
  trip,
  passengers,
  pricePerPerson,
  priceCaption,
  priceHint,
  bookingBusy,
  flightBooked,
  canEditModalities,
  showModalities,
  modalitiesBusy,
  onToggleModalities,
  onBook,
}: {
  trip: EnrichedTripResponse
  passengers: number
  pricePerPerson?: number
  priceCaption?: string
  priceHint?: string
  bookingBusy?: boolean
  flightBooked?: boolean
  canEditModalities?: boolean
  showModalities?: boolean
  modalitiesBusy?: boolean
  onToggleModalities?: () => void
  onBook: () => void
}) {
  const safe = sanitizeTripAirports(trip)
  const originCode = primaryAirportCode(safe.aller.origin)
  const destCode = primaryAirportCode(
    safe.aller.destination || safe.destination_code,
  )
  const destination = cityDisplayNameFr(destCode, safe.aller.destinationFull)
  const image = resolveTripImageUrl({
    city: destination,
    iata: destCode || null,
    imageUrl: safe.image_url,
  })
  const formatTicketDate = (value: string) =>
    new Intl.DateTimeFormat('fr-FR', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
    })
      .format(new Date(value))
      .replace('.', '')
  const formatTicketTime = (value: string) =>
    new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value))

  return (
    <View style={[styles.ticket, shadow.lift]}>
      <ImageBackground
        source={{ uri: image }}
        style={styles.ticketHero}
        imageStyle={styles.ticketHeroImage}
      >
        <LinearGradient
          colors={['rgba(10,17,29,0.45)', 'rgba(10,17,29,0.96)']}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.ticketTop}>
          <View>
            <Text style={styles.ticketKicker}>
              {flightTicketKickerFr(Boolean(flightBooked)).toUpperCase()}
            </Text>
            <Text style={styles.ticketAirline}>{formatAirlineLabel(safe)}</Text>
          </View>
          <View style={styles.ticketChosen}>
            <Text style={styles.ticketChosenText}>
              {flightTicketBadgeFr(Boolean(flightBooked)).toUpperCase()}
            </Text>
          </View>
        </View>

        <View style={styles.ticketRoute}>
          <View>
            <Text style={styles.ticketCode}>{originCode || '—'}</Text>
            <Text style={styles.ticketCity} numberOfLines={1}>
              {cityDisplayNameFr(originCode, safe.aller.originFull)}
            </Text>
          </View>
          <View style={styles.ticketFlightLine}>
            <View style={styles.ticketDash} />
            <Text style={styles.ticketPlane}>✈</Text>
            <View style={styles.ticketDash} />
          </View>
          <View style={styles.ticketDestination}>
            <Text style={[styles.ticketCode, styles.ticketCodeAccent]}>
              {destCode || '—'}
            </Text>
            <Text style={styles.ticketCity} numberOfLines={1}>
              {destination}
            </Text>
          </View>
        </View>
      </ImageBackground>

      <View style={styles.ticketDetails}>
        {[
          { label: 'ALLER', flight: safe.aller, leg: 'aller' as const },
          { label: 'RETOUR', flight: safe.retour, leg: 'retour' as const },
        ].map(({ label, flight, leg }) => (
          <View key={label} style={styles.ticketLeg}>
            <Text style={styles.ticketLegLabel}>{label}</Text>
            <Text style={styles.ticketLegDate}>
              {formatTicketDate(String(flight.departureTime || ''))}
            </Text>
            <View style={styles.ticketLegBottom}>
              <Text style={styles.ticketLegTime}>
                {formatTicketTime(String(flight.departureTime || ''))}
              </Text>
              <Text style={styles.ticketFlightNumber}>
                {displayLegFlightNumber(
                  leg,
                  safe.aller.flightNumber,
                  safe.retour.flightNumber,
                )}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.ticketStub}>
        <View style={styles.ticketPriceBlock}>
          <Text style={styles.ticketPriceLabel}>
            {(
              priceCaption ||
              partyPriceCaptionFr(passengers, { kind: 'flight' })
            ).toUpperCase()}
          </Text>
          <Text style={styles.ticketPrice}>
            {Math.round(
              pricePerPerson != null
                ? pricePerPerson
                : Number(safe.prix_total) || 0,
            )}
            €
            {partyPriceSuffixFr(passengers) ? (
              <Text style={styles.ticketPricePer}>
                {partyPriceSuffixFr(passengers)}
              </Text>
            ) : null}
          </Text>
          <Text style={styles.ticketPassengers}>
            {priceHint ||
              (passengers === 1 ? '1 personne' : `${passengers} personnes`)}
          </Text>
        </View>
        <View style={styles.ticketActions}>
          <Pressable
            onPress={onBook}
            disabled={bookingBusy || flightBooked}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              flightBooked ? 'Vol confirmé' : 'Réserver le vol'
            }
            style={({ pressed }) => [
              styles.ticketBook,
              flightBooked && styles.ticketBookConfirmed,
              (bookingBusy || pressed) && { opacity: 0.6 },
            ]}
          >
            <Text style={styles.ticketBookText}>
              {flightBooked
                ? 'Vol confirmé ✓'
                : bookingBusy
                  ? 'Ouverture…'
                  : 'Réserver'}
            </Text>
          </Pressable>
          {canEditModalities ? (
            <>
              <Pressable
                onPress={onToggleModalities}
                disabled={modalitiesBusy}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={
                  showModalities ? 'Fermer les modalités' : 'Modifier les modalités'
                }
                style={({ pressed }) => [
                  styles.ticketModifyBtn,
                  (modalitiesBusy || pressed) && { opacity: 0.55 },
                ]}
              >
                {showModalities ? (
                  <Text style={styles.ticketModifyClose}>×</Text>
                ) : (
                  <PencilIcon size={15} color={colors.inkSoft} />
                )}
              </Pressable>
              <Pressable
                onPress={() => Alert.alert('Modalités du vol', MODALITIES_TIP)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={MODALITIES_TIP}
                style={styles.ticketInfoBtn}
              >
                <Text style={styles.ticketInfoText}>i</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    </View>
  )
}

function ProposalBlock({
  proposal,
  passengers,
  isOrganizer,
  busy,
  onAccept,
  onReject,
}: {
  proposal: TripProposal
  passengers: number
  isOrganizer: boolean
  busy: boolean
  onAccept: () => void
  onReject: () => void
}) {
  const { t } = useI18n()
  return (
    <DestinationCard
      trip={proposal.trip_data}
      passengers={passengers}
      showBook={false}
      primaryAction={
        isOrganizer
          ? {
              label: busy ? '…' : t('planner.accept'),
              onPress: onAccept,
              disabled: busy,
            }
          : undefined
      }
      secondaryAction={
        isOrganizer
          ? {
              label: t('planner.reject'),
              onPress: onReject,
              disabled: busy,
            }
          : undefined
      }
    />
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  relaunchCard: {
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: colors.ink,
  },
  relaunchHero: {
    minHeight: 220,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 20,
    justifyContent: 'flex-end',
  },
  relaunchHeroImg: {
    borderRadius: 24,
  },
  relaunchKicker: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1.6,
    color: '#FFB089',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  relaunchTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 26,
    letterSpacing: -0.7,
    color: '#fff',
    marginBottom: 8,
    lineHeight: 30,
  },
  relaunchBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.78)',
    marginBottom: 18,
    maxWidth: 320,
  },
  relaunchCta: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  relaunchCtaText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: '#fff',
  },
  fixedBackHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  fixedBackBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.shadow,
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  fixedBackChevron: {
    fontFamily: fonts.bold,
    fontSize: 30,
    lineHeight: 32,
    color: colors.inkSoft,
    marginTop: -2,
    marginLeft: -1,
  },
  scroll: { flex: 1, backgroundColor: 'transparent' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas },
  hero: {
    height: 230,
    borderRadius: 26,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    marginBottom: 2,
  },
  heroImage: { borderRadius: 26 },
  heroContent: { padding: 20, gap: 7 },
  kicker: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1.4,
    color: '#FDBA8C',
  },
  nameRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  name: {
    flexShrink: 1,
    fontFamily: fonts.extrabold,
    fontSize: 30,
    color: colors.white,
    letterSpacing: -0.8,
  },
  renameChip: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  renameOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(20,12,8,0.45)',
  },
  renameSheet: {
    borderRadius: 20,
    backgroundColor: colors.white,
    padding: 18,
    gap: 12,
  },
  renameTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 17,
    color: colors.ink,
  },
  renameInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.canvas,
  },
  renameActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  renameCancel: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  renameCancelText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.muted,
  },
  renameSave: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: colors.primary,
  },
  renameSaveText: {
    fontFamily: fonts.extrabold,
    fontSize: 14,
    color: colors.white,
  },
  heroChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  heroChip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.24)',
  },
  heroChipText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
  meta: { fontFamily: fonts.medium, fontSize: 12, color: 'rgba(255,255,255,0.74)', lineHeight: 18 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  dateEditChipHero: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  datesEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pipelineCard: {
    backgroundColor: colors.white,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryMuted,
  },
  pipelineTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 16,
    color: colors.ink,
    letterSpacing: -0.3,
    paddingHorizontal: 4,
  },
  pipelineSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.muted,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 4,
    paddingHorizontal: 4,
  },
  reservationsBtn: {
    marginTop: 10,
    marginHorizontal: 4,
    marginBottom: 8,
    minHeight: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,107,53,0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,107,53,0.28)',
    paddingHorizontal: 14,
  },
  reservationsBtnText: {
    fontFamily: fonts.extrabold,
    fontSize: 14,
    color: '#D94D1B',
  },
  skipFlightCard: {
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    padding: 16,
    gap: 10,
  },
  skipFlightTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 16,
    color: colors.ink,
  },
  skipFlightBody: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
  },
  modalitiesCard: {
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    padding: 16,
    gap: 10,
  },
  modalitiesEditor: { gap: 12 },
  modalitiesLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  budgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  budgetBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  budgetBtnText: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    color: colors.primaryDeep,
  },
  budgetValue: {
    fontFamily: fonts.extrabold,
    fontSize: 22,
    color: colors.ink,
  },
  changeFlightBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  changeFlightText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.ink,
  },
  removeFlightBtn: {
    borderColor: colors.dangerSoft,
    backgroundColor: colors.dangerSoft,
  },
  removeFlightText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.danger,
  },
  stayTotalStrip: {
    backgroundColor: colors.white,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFDCC8',
  },
  stayTotalHeader: {
    backgroundColor: '#FFF8F3',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#FFE8D6',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 14,
    gap: 2,
  },
  stayTotalKicker: {
    fontFamily: fonts.extrabold,
    fontSize: 10,
    letterSpacing: 1.5,
    color: colors.primaryDeep,
  },
  stayTotalTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 18,
    color: colors.ink,
    letterSpacing: -0.3,
  },
  stayTotalHint: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    marginTop: 1,
  },
  stayTotalBody: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 16,
  },
  stayTotalRows: {
    gap: 12,
  },
  stayTotalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
  },
  stayTotalRowLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.muted,
  },
  stayTotalRowHint: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.faint,
  },
  stayTotalRowValue: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  stayTotalFooter: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#FFE8D6',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  stayTotalFooterCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  stayTotalFooterLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.ink,
  },
  stayTotalParty: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    fontVariant: ['tabular-nums'],
  },
  stayTotalPrice: {
    fontFamily: fonts.extrabold,
    fontSize: 30,
    color: colors.primary,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  stayTotalPriceEuro: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.primary,
  },
  nextStepCard: {
    backgroundColor: '#21140D',
    borderRadius: 24,
    overflow: 'hidden',
  },
  hotelGalleryCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    overflow: 'hidden',
  },
  hotelGalleryActions: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 8,
  },
  hotelGalleryCta: {
    alignSelf: 'flex-start',
  },
  nextStepImage: {
    minHeight: 210,
    justifyContent: 'flex-end',
    borderRadius: 24,
    overflow: 'hidden',
  },
  nextStepImageRadius: { borderRadius: 24 },
  nextStepContent: { padding: 18, gap: 6 },
  hotelSkipInCard: {
    alignSelf: 'flex-start',
    marginTop: 2,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  hotelSkipInCardText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.white,
  },
  flightSkipInCard: {
    alignSelf: 'flex-start',
    marginTop: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.canvas,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  flightSkipInCardText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.inkSoft,
  },
  nextStepIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
    marginBottom: 8,
  },
  nextStepIconText: { fontSize: 20 },
  nextStepCardMuted: {
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 18,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  nextStepBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 2,
  },
  nextStepBadgeChosen: {
    backgroundColor: '#E7F6EE',
  },
  nextStepBadgeMuted: { backgroundColor: colors.primarySoft },
  nextStepBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 0.8,
    color: colors.white,
  },
  nextStepBadgeTextChosen: {
    color: '#1F6B4A',
  },
  nextStepBadgeTextMuted: { color: colors.primaryInk },
  nextStepTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    color: colors.white,
    letterSpacing: -0.4,
  },
  nextStepBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: 'rgba(255,255,255,0.88)',
    lineHeight: 20,
  },
  nextStepCta: {
    marginTop: 8,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.white,
  },
  nextStepButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  nextStepButtonText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primaryDeep,
  },
  nextStepTitleDark: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    color: colors.ink,
    letterSpacing: -0.4,
  },
  nextStepBodyDark: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.muted,
    lineHeight: 20,
  },
  section: { gap: 12 },
  extrasCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFDCC8',
  },
  extrasCardMargin: { marginTop: 12 },
  extrasHero: { height: 138, justifyContent: 'flex-end', padding: 16 },
  extrasHeroImage: { borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  extrasIcon: {
    position: 'absolute',
    top: 14,
    left: 14,
    width: 40,
    height: 40,
    textAlign: 'center',
    textAlignVertical: 'center',
    borderRadius: 13,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.17)',
    fontSize: 19,
  },
  extrasKicker: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 1.2, color: '#FDBA8C' },
  extrasTitle: { marginTop: 3, fontFamily: fonts.extrabold, fontSize: 20, color: colors.white },
  extrasSubtitle: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
  },
  extrasBody: { padding: 16, gap: 10 },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.ink },
  sectionMuted: { fontFamily: fonts.medium, fontSize: 13, color: colors.faint },
  ticket: {
    overflow: 'hidden',
    borderRadius: 24,
    backgroundColor: colors.white,
  },
  ticketHero: { minHeight: 190, padding: 18, justifyContent: 'space-between' },
  ticketHeroImage: { borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  ticketTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  ticketKicker: {
    fontFamily: fonts.bold,
    fontSize: 9,
    letterSpacing: 1.5,
    color: '#FDBA8C',
  },
  ticketAirline: { marginTop: 4, fontFamily: fonts.bold, fontSize: 13, color: colors.white },
  ticketChosen: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: 'rgba(16,185,129,0.22)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(167,243,208,0.35)',
  },
  ticketChosenText: { fontFamily: fonts.bold, fontSize: 8, letterSpacing: 0.8, color: '#D1FAE5' },
  ticketRoute: { flexDirection: 'row', alignItems: 'center', marginTop: 34 },
  ticketCode: { fontFamily: fonts.extrabold, fontSize: 38, letterSpacing: -1.5, color: colors.white },
  ticketCodeAccent: { color: '#FDBA8C', textAlign: 'right' },
  ticketCity: { maxWidth: 84, fontFamily: fonts.medium, fontSize: 10, color: 'rgba(255,255,255,0.62)' },
  ticketDestination: { alignItems: 'flex-end' },
  ticketFlightLine: { flex: 1, flexDirection: 'row', alignItems: 'center', marginHorizontal: 8 },
  ticketDash: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.28)' },
  ticketPlane: { marginHorizontal: 6, fontSize: 18, color: '#FDBA8C' },
  ticketDetails: { flexDirection: 'row', gap: 10, padding: 14, backgroundColor: '#FFFCF8' },
  ticketLeg: {
    flex: 1,
    borderRadius: 16,
    padding: 12,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  ticketLegLabel: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 0.8, color: colors.primaryDeep },
  ticketLegDate: { marginTop: 4, fontFamily: fonts.bold, fontSize: 12, color: colors.ink },
  ticketLegBottom: { marginTop: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  ticketLegTime: { fontFamily: fonts.extrabold, fontSize: 18, color: colors.ink },
  ticketFlightNumber: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 9, color: colors.muted },
  ticketStub: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.white,
    zIndex: 2,
    elevation: 2,
  },
  ticketPriceBlock: { flexShrink: 1 },
  ticketPriceLabel: { fontFamily: fonts.bold, fontSize: 8, letterSpacing: 1, color: colors.faint },
  ticketPrice: { marginTop: 1, fontFamily: fonts.extrabold, fontSize: 26, color: colors.ink },
  ticketPricePer: { fontFamily: fonts.bold, fontSize: 12, color: colors.muted },
  ticketPassengers: { fontFamily: fonts.medium, fontSize: 10, color: colors.muted },
  ticketActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    flexShrink: 0,
  },
  ticketBook: {
    minHeight: 44,
    borderRadius: 13,
    backgroundColor: '#121826',
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
    elevation: 3,
  },
  ticketBookConfirmed: {
    backgroundColor: '#059669',
  },
  ticketBookText: { fontFamily: fonts.bold, fontSize: 13, color: colors.white },
  ticketModifyBtn: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
  },
  ticketModifyClose: {
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 24,
    color: colors.inkSoft,
    marginTop: -1,
  },
  ticketInfoBtn: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticketInfoText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.muted,
    lineHeight: 14,
  },
  roleHint: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.muted,
    lineHeight: 18,
    marginTop: 4,
  },
  empty: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.ink },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
  },
  emptyBudget: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  emptyCta: {
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCtaText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#fff',
  },
  budgetEdit: { width: '100%', gap: 12, marginTop: 12 },
  budgetLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.inkSoft,
    textAlign: 'center',
  },
  budgetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  budgetChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  budgetChipOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  budgetChipText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
  budgetChipTextOn: { color: colors.white },
  errorText: { fontFamily: fonts.medium, color: colors.danger, fontSize: 14 },
  routeWarn: {
    backgroundColor: '#FFFBEB',
    borderRadius: 18,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  routeWarnTitle: { fontFamily: fonts.bold, fontSize: 15, color: '#92400E' },
  routeWarnBody: { fontFamily: fonts.regular, fontSize: 13, color: '#78350F', lineHeight: 18 },
  routeWarnBtn: {
    alignSelf: 'flex-start',
    marginTop: 4,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  routeWarnBtnText: { fontFamily: fonts.bold, fontSize: 13, color: colors.white },
  tripDangerZone: {
    marginTop: 0,
    marginBottom: 8,
    gap: 8,
  },
  archiveBtn: {
    paddingVertical: 16,
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border || '#E5E7EB',
    backgroundColor: colors.surface || '#F8FAFC',
  },
  archiveText: { fontFamily: fonts.bold, fontSize: 15, color: colors.inkSoft },
  deleteBtn: {
    paddingVertical: 16,
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.dangerSoft || '#FECACA',
    backgroundColor: colors.dangerSoft || '#FFF0EE',
  },
  deleteText: { fontFamily: fonts.bold, fontSize: 15, color: colors.danger },
  watchSell: {
    borderRadius: 22,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: '#FDBA74',
    overflow: 'hidden',
  },
  watchActive: {
    backgroundColor: '#ECFDF5',
    borderRadius: 22,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  watchLiveRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  watchLiveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  watchActiveKicker: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: '#047857',
  },
  watchActiveBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.inkSoft,
    lineHeight: 20,
  },
  watchKicker: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.primary,
  },
  watchTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    color: colors.ink,
    letterSpacing: -0.4,
    lineHeight: 26,
  },
  watchHint: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.muted,
    lineHeight: 20,
    marginBottom: 4,
  },
  watchBenefit: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  watchCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  watchCheckText: { color: colors.white, fontFamily: fonts.bold, fontSize: 11 },
  watchBenefitText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.ink,
    lineHeight: 18,
  },
  watchIntervalLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.ink,
    marginTop: 4,
  },
  watchMeta: { fontFamily: fonts.semibold, fontSize: 12, color: '#047857' },
  intervalRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  intervalChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  intervalChipOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  intervalChipText: { fontFamily: fonts.bold, fontSize: 12, color: colors.muted },
  intervalChipTextOn: { color: colors.white },
})
