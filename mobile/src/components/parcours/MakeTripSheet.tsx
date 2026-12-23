import React, { useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  ActivityIndicator,
  ScrollView,
  Platform,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  arrivalCodesForCitySlug,
  citySlugDisplayNameFr,
  defaultAirportCodesForCity,
  encodeAirportCodes,
  filterDepartureCityGroups,
  findCityGroupByCodes,
  formatDateLocal,
  generateDatesFromPreset,
  groupAirportsByCity,
  isParcoursCityWithoutFlightHub,
  parseAirportCodes,
  sanitizeDepartureAirports,
  partyModeDefaultPassengers,
  partyModeFromCount,
  seedPopularAirports,
  suggestedParcoursDates,
  loadOnboardingPrefs,
  type Itinerary,
  type PartyMode,
} from '@waypop/shared'
import { getApi } from '../../lib/client'
import { useAuth } from '../../context/AuthContext'
import { useAuthSheet } from '../onboarding/AuthSheetHost'
import { CityAirportPicker } from '../CityAirportPicker'
import { DateField } from './DateField'
import { fonts, colors, spacing } from '../../theme'

export type MakeTripCreated = {
  tripId: string
  wantFlight: boolean
  wantHotel: boolean
}

type Props = {
  visible: boolean
  itinerary: Itinerary
  onClose: () => void
  onCreated: (result: MakeTripCreated) => void
  nudge?: string | null
}

const PARTY_PILLS: { id: PartyMode; label: string }[] = [
  { id: 'solo', label: 'Solo' },
  { id: 'duo', label: 'Duo' },
  { id: 'groupe', label: 'Groupe' },
]

export function MakeTripSheet({
  visible,
  itinerary,
  onClose,
  onCreated,
  nudge = null,
}: Props) {
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const { openAuthSheet } = useAuthSheet()
  const suggested = useMemo(
    () => suggestedParcoursDates(itinerary),
    [itinerary],
  )
  const [departure, setDeparture] = useState('CDG,ORY')
  const [partyMode, setPartyMode] = useState<PartyMode>('duo')
  const [passengers, setPassengers] = useState(2)
  const [outbound, setOutbound] = useState(suggested.outbound)
  const [inbound, setInbound] = useState(suggested.inbound)
  const [budget, setBudget] = useState('200')
  const [wantFlight, setWantFlight] = useState(false)
  const [wantHotel, setWantHotel] = useState(false)
  const [canOfferFlight, setCanOfferFlight] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const todayIso = useMemo(() => formatDateLocal(new Date()), [])

  useEffect(() => {
    setOutbound(suggested.outbound)
    setInbound(suggested.inbound)
  }, [suggested])

  useEffect(() => {
    void loadOnboardingPrefs().then((p) => {
      if (p.departureAirportCodes) {
        setDeparture(sanitizeDepartureAirports(p.departureAirportCodes))
      }
    })
  }, [])

  useEffect(() => {
    if (!wantFlight) return
    const groups = filterDepartureCityGroups(
      groupAirportsByCity(seedPopularAirports()),
      { excludeCitySlug: itinerary.city_slug },
    )
    const selected = findCityGroupByCodes(
      groups,
      parseAirportCodes(departure),
    )
    if (selected) return
    const fallback = groups[0]
    if (!fallback) return
    const encoded = encodeAirportCodes(
      defaultAirportCodesForCity(fallback.airports.map((a) => a.code)),
    )
    if (encoded) setDeparture(encoded)
  }, [wantFlight, itinerary.city_slug, departure])

  useEffect(() => {
    if (!visible) return
    const dep =
      encodeAirportCodes(parseAirportCodes(departure)) || 'CDG,ORY'
    const arr = arrivalCodesForCitySlug(itinerary.city_slug)
    if (!arr) {
      setCanOfferFlight(false)
      setWantFlight(false)
      return
    }
    let cancelled = false
    setCanOfferFlight(null)
    const timer = setTimeout(() => {
      void getApi()
        .checkRouteLink({ from: dep, to: arr })
        .then((res) => {
          if (cancelled) return
          const ok = Boolean(res.linked)
          setCanOfferFlight(ok)
          if (!ok) setWantFlight(false)
        })
        .catch(() => {
          if (cancelled) return
          setCanOfferFlight(false)
          setWantFlight(false)
        })
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [visible, departure, itinerary.city_slug])

  const cityLabel =
    citySlugDisplayNameFr(itinerary.city_slug) ||
    itinerary.city_slug ||
    ''
  const noFlightHub = isParcoursCityWithoutFlightHub(itinerary.city_slug)
  const flightEnabled = canOfferFlight === true && wantFlight
  const needsDeparture = flightEnabled

  const selectParty = (mode: PartyMode) => {
    setPartyMode(mode)
    setPassengers(partyModeDefaultPassengers(mode))
  }

  const changePassengers = (n: number) => {
    const pax = Math.min(9, Math.max(1, n))
    setPassengers(pax)
    setPartyMode(partyModeFromCount(pax))
  }

  const createTrip = async () => {
    const dep = encodeAirportCodes(parseAirportCodes(departure))
    if (needsDeparture && !dep) {
      setError('Indique un aéroport de départ (ex. CDG,ORY)')
      return
    }
    const out = outbound || suggested.outbound
    const ret = inbound || suggested.inbound
    if (!out || !ret) {
      setError('Choisis des dates')
      return
    }
    setSaving(true)
    try {
      const api = getApi()
      const arrival = noFlightHub
        ? null
        : arrivalCodesForCitySlug(itinerary.city_slug)
      const trip = await api.createPlannedTrip({
        name: itinerary.title || `Week-end ${cityLabel}`,
        departure_airport: dep || 'CDG,ORY',
        arrival_airport: arrival || null,
        passengers,
        dates_depart: [
          { date: out, heure_min: '00:00', heure_max: '23:59' },
        ],
        dates_retour: [
          { date: ret, heure_min: '00:00', heure_max: '23:59' },
        ],
        budget_max: Number(budget) || 200,
        direct: false,
        want_flight: flightEnabled,
        want_hotel: wantHotel,
        source_itinerary_id: itinerary.id,
        source_city_slug: itinerary.city_slug || null,
      })
      await api.applyItinerary(itinerary.id, { planned_trip_id: trip.id })
      if (!flightEnabled) {
        await api.skipPlannedTripFlight(trip.id).catch(() => {})
      }
      if (!wantHotel) {
        await api.skipPlannedTripHotel(trip.id).catch(() => {})
      }
      void api
        .trackActivityEvent({
          domain: 'itinerary',
          event: 'itinerary_make_trip',
          surface: 'parcours',
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
          meta: {
            itinerary_id: itinerary.id,
            trip_id: trip.id,
            want_flight: flightEnabled,
            want_hotel: wantHotel,
          },
        })
        .catch(() => {})
      onCreated({
        tripId: trip.id,
        wantFlight: flightEnabled,
        wantHotel,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Création impossible')
    } finally {
      setSaving(false)
    }
  }

  const submit = async () => {
    setError(null)
    if (!user) {
      openAuthSheet({
        trigger: 'create_trip',
        pending: {
          type: 'create_trip_from_parcours',
          trigger: 'create_trip',
          payload: {
            itineraryId: itinerary.id,
            departure,
            passengers,
            outbound,
            inbound,
            budget,
          },
          createdAt: Date.now(),
        },
        onAuthenticated: () => {
          void createTrip()
        },
      })
      return
    }
    await createTrip()
  }

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              marginTop: Math.max(insets.top, 12),
              marginBottom: Math.max(insets.bottom, 12),
              maxHeight: '90%',
            },
          ]}
        >
          <Text style={[styles.title, { marginTop: 8 }]}>Ajouter au Planner</Text>
          <Text style={styles.sub}>
            {itinerary.title}
            {cityLabel ? ` · ${cityLabel}` : ''}
          </Text>
          <Text style={styles.hubHint}>
            On garde ce Pop dans ton Planner. Vol et hôtel, seulement si tu en
            as besoin.
          </Text>
          <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
            {nudge ? <Text style={styles.nudgeAccent}>{nudge}</Text> : null}
            {canOfferFlight === true ? (
              <Pressable
                onPress={() => setWantFlight((v) => !v)}
                style={styles.toggle}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleTitle}>Trouver un vol</Text>
                  {!wantFlight ? (
                    <Text style={styles.toggleHint}>Activer pour chercher un vol</Text>
                  ) : null}
                </View>
                <View
                  style={[
                    styles.switchTrack,
                    wantFlight && styles.switchTrackOn,
                  ]}
                >
                  <View
                    style={[
                      styles.switchThumb,
                      wantFlight && styles.switchThumbOn,
                    ]}
                  />
                </View>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setWantHotel((v) => !v)}
              style={styles.toggle}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.toggleTitle}>Trouver un hôtel</Text>
                {!wantHotel ? (
                  <Text style={styles.toggleHint}>Activer pour chercher un hôtel</Text>
                ) : null}
              </View>
              <View
                style={[styles.switchTrack, wantHotel && styles.switchTrackOn]}
              >
                <View
                  style={[
                    styles.switchThumb,
                    wantHotel && styles.switchThumbOn,
                  ]}
                />
              </View>
            </Pressable>

            <Text style={styles.label}>Qui voyage ?</Text>
            <View style={styles.row}>
              {PARTY_PILLS.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => selectParty(p.id)}
                  style={[styles.pill, partyMode === p.id && styles.pillOn]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.pillText,
                      partyMode === p.id && styles.pillTextOn,
                    ]}
                  >
                    {p.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Voyageurs · {passengers}</Text>
            <View style={styles.row}>
              <Pressable
                style={styles.stepBtn}
                onPress={() => changePassengers(passengers - 1)}
              >
                <Text style={styles.stepBtnText}>−</Text>
              </Pressable>
              <Pressable
                style={styles.stepBtn}
                onPress={() => changePassengers(passengers + 1)}
              >
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>

            {needsDeparture ? (
              <>
                <Text style={styles.label}>Départ</Text>
                <View style={{ marginTop: 6 }}>
                  <CityAirportPicker
                    airports={seedPopularAirports()}
                    value={departure}
                    onChange={setDeparture}
                    excludeCitySlug={itinerary.city_slug}
                  />
                </View>
              </>
            ) : null}

            <Text style={styles.label}>Aller</Text>
            <DateField
              value={outbound}
              minDate={todayIso}
              onChange={(d) => {
                setOutbound(d)
                if (inbound && inbound < d) setInbound(d)
              }}
            />
            <Text style={styles.label}>Retour</Text>
            <DateField
              value={inbound}
              minDate={outbound || todayIso}
              onChange={setInbound}
            />
            <Pressable
              onPress={() => {
                const d = generateDatesFromPreset('next-weekend')
                if (d.dates_depart[0]?.date) setOutbound(d.dates_depart[0].date)
                if (d.dates_retour[0]?.date) setInbound(d.dates_retour[0].date)
              }}
            >
              <Text style={styles.link}>Week-end prochain</Text>
            </Pressable>

            {flightEnabled ? (
              <>
                <Text style={styles.label}>Budget max / pers. (€)</Text>
                <TextInput
                  value={budget}
                  onChangeText={setBudget}
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </>
            ) : null}

            {error ? <Text style={styles.error}>{error}</Text> : null}
          </ScrollView>

          <Pressable
            style={[styles.cta, saving && { opacity: 0.6 }]}
            disabled={saving}
            onPress={() => void submit()}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.ctaText}>Créer le voyage</Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  sheet: {
    backgroundColor: '#fff',
    borderRadius: 24,
    paddingHorizontal: spacing.xl,
    paddingTop: 14,
    paddingBottom: 16,
    gap: 10,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    zIndex: 1,
  },
  title: { fontFamily: fonts.extrabold, fontSize: 20, color: colors.ink },
  sub: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted, marginBottom: 8 },
  hubHint: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.primaryInk,
    lineHeight: 17,
    marginBottom: 10,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 8,
    backgroundColor: '#fff',
  },
  toggleTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: colors.ink },
  toggleHint: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
  },
  switchTrack: {
    width: 48,
    height: 28,
    borderRadius: 999,
    backgroundColor: '#EDE8E1',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  switchTrackOn: {
    backgroundColor: '#2F9E5C',
  },
  switchThumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#fff',
    alignSelf: 'flex-start',
  },
  switchThumbOn: {
    alignSelf: 'flex-end',
  },
  nudgeAccent: {
    marginTop: 8,
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.primary,
  },
  label: {
    marginTop: 10,
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  row: { flexDirection: 'row', gap: 8, marginTop: 8 },
  pill: {
    flex: 1,
    minWidth: 0,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#fff',
  },
  pillOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  pillText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
  },
  pillTextOn: { color: '#fff' },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F7F4EF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink },
  input: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  link: {
    marginTop: 8,
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primary,
  },
  error: { marginTop: 8, fontFamily: fonts.semibold, color: colors.danger },
  cta: {
    marginTop: 12,
    backgroundColor: colors.ink,
    borderRadius: 999,
    paddingVertical: 16,
    alignItems: 'center',
  },
  ctaText: { color: '#fff', fontFamily: fonts.bold, fontSize: 15 },
})
