/**
 * Invite landing — hero filled + organizer name + join CTA.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import toast from 'react-hot-toast'
import type { InvitePreview } from '../types'
import { getApiClient } from '../utils/apiClient'
import { getCurrentUser, onAuthStateChange } from '../lib/supabase'
import {
  cityDisplayNameFr,
  formatTripDateRangeFr,
  parseAirportCodes,
  resolveTripImageUrl,
} from '@waypop/shared'
import { useAuthSheet } from '../components/onboarding/AuthSheetHost'
import { AppPromoCard } from '../components/onboarding/AppPromoCard'
import { BrandWordmark } from '../components/BrandMark'

function routeCityLabel(value?: string | null): string {
  const codes = parseAirportCodes(value || '')
  if (!codes.length) return (value || '').trim() || '—'
  const cities = [...new Set(codes.map((c) => cityDisplayNameFr(c) || c))]
  if (cities.length === 1) {
    return codes.length > 1 ? `${cities[0]} · ${codes.join(' · ')}` : cities[0]
  }
  return cities.join(' · ')
}

function InviteLandingInner() {
  const { token = '' } = useParams<{ token: string }>()
  const navigate = useNavigate()
  const { openAuthSheet } = useAuthSheet()
  const [preview, setPreview] = useState<InvitePreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const [joined, setJoined] = useState(false)
  const autoJoinTried = useRef(false)

  useEffect(() => {
    void getCurrentUser().then((u) => setUserId(u?.id ?? null))
    return onAuthStateChange((_e, session) => {
      setUserId(session?.user?.id ?? null)
    })
  }, [])

  const load = useCallback(async () => {
    if (!token) {
      setError('Lien invalide')
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const data = await getApiClient().getInvitePreview(token)
      setPreview(data)
      void getApiClient()
        .trackActivityEvent({
          domain: 'invite',
          event: 'invite_landing_viewed',
          surface: 'invite_landing',
          platform: 'web',
          meta: { state: data.state || 'open' },
        })
        .catch(() => {})
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
      void getApiClient()
        .trackActivityEvent({
          domain: 'invite',
          event: 'invite_preview_failed',
          surface: 'invite_landing',
          platform: 'web',
          meta: {},
        })
        .catch(() => {})
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  const join = useCallback(async () => {
    if (!token) return
    setJoining(true)
    setError(null)
    void getApiClient()
      .trackActivityEvent({
        domain: 'invite',
        event: 'invite_join_clicked',
        surface: 'invite_landing',
        platform: 'web',
        meta: {},
      })
      .catch(() => {})
    try {
      const res = await getApiClient().joinInvite(token)
      setJoined(true)
      void getApiClient()
        .trackActivityEvent({
          domain: 'invite',
          event: 'invite_joined',
          surface: 'invite_landing',
          platform: 'web',
          meta: { trip_id: res.trip_id },
        })
        .catch(() => {})
      toast.success('Tu as rejoint le voyage')
      navigate(`/planner/${encodeURIComponent(res.trip_id)}`, { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
      setJoined(false)
    } finally {
      setJoining(false)
    }
  }, [token, navigate])

  useEffect(() => {
    if (!userId || !preview || joined || joining || autoJoinTried.current) return
    if (preview.state && preview.state !== 'open' && preview.state !== 'already_member')
      return
    autoJoinTried.current = true
    void join()
  }, [userId, preview, joined, joining, join])

  const organizerFull =
    (preview?.organizer_name || '').trim() ||
    (preview?.organizer?.first_name || '').trim() ||
    null
  const firstName =
    preview?.organizer?.first_name ||
    (organizerFull || '').split(/\s+/)[0] ||
    null

  const onJoinClick = () => {
    if (userId) {
      void join()
      return
    }
    openAuthSheet({
      trigger: 'invite_join',
      inviteFirstName: firstName,
      pending: {
        type: 'join_invite',
        trigger: 'invite_join',
        payload: { token },
        createdAt: Date.now(),
      },
      onAuthenticated: () => {
        void join()
      },
    })
  }

  const state = preview?.state || 'open'
  const destIata =
    parseAirportCodes(preview?.arrival_airport || '')[0] ||
    parseAirportCodes(
      preview?.accepted_trip?.aller?.destination ||
        preview?.accepted_trip?.destination_code ||
        '',
    )[0] ||
    null
  const cityLabel = useMemo(() => {
    const raw = (preview?.city || '').trim()
    if (raw && !/^[A-Z]{3}(,[A-Z]{3})*$/i.test(raw)) {
      return cityDisplayNameFr(raw) || raw
    }
    if (destIata) return cityDisplayNameFr(destIata) || destIata
    return preview?.name || 'Voyage'
  }, [preview?.city, preview?.name, destIata])

  const heroUrl = resolveTripImageUrl({
    city: cityLabel,
    iata: destIata,
    imageUrl: preview?.cover_url || preview?.accepted_trip?.image_url,
  })

  const dateLabel =
    preview?.dates_depart?.[0] && preview?.dates_retour?.[0]
      ? formatTripDateRangeFr(
          preview.dates_depart[0].date,
          preview.dates_retour[preview.dates_retour.length - 1].date,
        )
      : null

  const fromLabel = routeCityLabel(preview?.departure_airport)
  const toLabel = preview?.arrival_airport
    ? routeCityLabel(preview.arrival_airport)
    : cityLabel !== preview?.name
      ? cityLabel
      : 'Destination ouverte'

  const pax = Math.max(1, Number(preview?.passengers || 1))
  const budget = Math.max(0, Number(preview?.budget_max || 0))
  const price =
    preview?.price_estimate != null
      ? Math.round(Number(preview.price_estimate))
      : null
  const priceIsBudget =
    price != null &&
    (preview?.price_status === 'unknown' || !preview?.accepted_trip)

  const initials = (firstName || organizerFull || '?')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#FFF9F5] font-[family-name:Sora,system-ui,sans-serif]">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-28 -right-20 h-[22rem] w-[22rem] rounded-full bg-[#FF6B35]/18 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-[-6rem] h-72 w-72 rounded-full bg-[#FFB088]/25 blur-3xl"
      />

      <div className="relative mx-auto max-w-lg px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="inline-flex items-center" aria-label="WayPop">
            <BrandWordmark size="md" />
          </Link>
          <Link
            to="/sejours"
            className="text-sm font-bold text-[#E85A28] hover:text-[#FF6B35]"
          >
            Explorer
          </Link>
        </div>

        {loading ? (
          <div className="flex justify-center py-28">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-orange-200 border-t-[#FF6B35]" />
          </div>
        ) : error && !preview ? (
          <div className="mt-12 rounded-[28px] border border-orange-100 bg-white p-8 text-center shadow-lg">
            <p className="mb-2 text-lg font-extrabold text-[#1A120E]">
              Invitation introuvable
            </p>
            <p className="text-sm text-[#6B5C50]">{error}</p>
          </div>
        ) : preview ? (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 280, damping: 28 }}
            className="mt-7 space-y-5"
          >
            <section className="relative isolate min-h-[min(48vh,380px)] overflow-hidden rounded-[32px] shadow-2xl shadow-orange-950/20">
              <img
                src={heroUrl}
                alt=""
                className="absolute inset-0 h-full w-full scale-[1.02] object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#140c08]/95 via-[#1a100c]/45 to-black/25" />
              <div className="relative flex min-h-[min(48vh,380px)] flex-col justify-end p-6 sm:p-8">
                <p className="text-[11px] font-black uppercase tracking-[0.2em] text-orange-300">
                  Invitation
                </p>
                <h1 className="mt-2 max-w-[18ch] text-[2.35rem] font-black leading-[1.05] tracking-tight text-white sm:text-5xl">
                  {cityLabel}
                </h1>
                {preview.name && preview.name !== cityLabel ? (
                  <p className="mt-2 text-sm font-medium text-white/75">
                    {preview.name}
                  </p>
                ) : null}
                <div className="mt-5 flex flex-wrap gap-2">
                  {dateLabel ? (
                    <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold text-white ring-1 ring-white/25 backdrop-blur-md">
                      {dateLabel}
                    </span>
                  ) : null}
                  <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold text-white ring-1 ring-white/25 backdrop-blur-md">
                    {pax} voyageur{pax > 1 ? 's' : ''}
                  </span>
                  {price != null ? (
                    <span className="rounded-full bg-[#FF6B35]/95 px-3 py-1.5 text-xs font-extrabold text-white">
                      {priceIsBudget ? `Budget ${price} €` : `~${price} €`}
                      {!priceIsBudget ? '/pers' : '/pers'}
                    </span>
                  ) : budget > 0 ? (
                    <span className="rounded-full bg-[#FF6B35]/95 px-3 py-1.5 text-xs font-extrabold text-white">
                      Budget {budget} €/pers
                    </span>
                  ) : null}
                </div>
              </div>
            </section>

            <section className="rounded-[28px] border border-[#F0E6DC] bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center gap-3.5">
                {preview.organizer?.avatar_url ? (
                  <img
                    src={preview.organizer.avatar_url}
                    alt=""
                    className="h-14 w-14 rounded-full object-cover ring-2 ring-[#FF6B35]/25"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#FF6B35] to-[#E85A28] text-lg font-black text-white shadow-md">
                    {initials}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#E85A28]">
                    Organisateur
                  </p>
                  <p className="mt-0.5 truncate text-lg font-extrabold tracking-tight text-[#1A120E]">
                    {organizerFull
                      ? `${firstName || organizerFull} t’invite`
                      : 'On t’invite sur ce voyage'}
                  </p>
                  {organizerFull && firstName && organizerFull !== firstName ? (
                    <p className="truncate text-sm font-medium text-[#6B5C50]">
                      {organizerFull}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="mt-5 grid gap-3 border-t border-[#F0E6DC] pt-5 sm:grid-cols-2">
                <div className="rounded-2xl bg-[#FFF7F2] px-4 py-3">
                  <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#9A8778]">
                    Trajet
                  </p>
                  <p className="mt-1 text-sm font-bold leading-snug text-[#1A120E]">
                    {fromLabel}
                    <span className="mx-1.5 text-[#E85A28]">→</span>
                    {toLabel}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#FFF7F2] px-4 py-3">
                  <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#9A8778]">
                    Groupe
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#1A120E]">
                    {preview.members_count} membre
                    {preview.members_count > 1 ? 's' : ''}
                    {budget > 0 ? ` · max ${budget} €` : ''}
                  </p>
                </div>
              </div>

              {preview.program_summary && preview.program_summary.length > 0 ? (
                <ul className="mt-5 space-y-2 border-t border-[#F0E6DC] pt-5">
                  {preview.program_summary.map((step) => (
                    <li
                      key={step}
                      className="flex gap-2.5 text-sm font-medium text-[#3D3229]"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF6B35]" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-5 border-t border-[#F0E6DC] pt-5 text-sm leading-relaxed text-[#6B5C50]">
                  Rejoins le planner pour voir le vol, l’hôtel et composer ton
                  séjour avec le groupe.
                </p>
              )}
            </section>

            {state === 'expired' ? (
              <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 text-center text-sm font-semibold text-amber-900">
                Cette invitation a expiré.
              </div>
            ) : state === 'full' ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-100 p-4 text-center text-sm font-semibold text-slate-700">
                Ce voyage est complet.
              </div>
            ) : joined ? (
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 text-center text-sm font-bold text-emerald-800">
                Tu as rejoint le voyage
              </div>
            ) : (
              <button
                type="button"
                disabled={joining}
                onClick={onJoinClick}
                className="w-full rounded-2xl bg-gradient-to-br from-[#FF6B35] to-[#E85A28] py-4 text-base font-extrabold text-white shadow-lg shadow-orange-500/30 disabled:opacity-60"
              >
                {joining
                  ? '…'
                  : firstName
                    ? `Rejoindre ${firstName}`
                    : 'Rejoindre le voyage'}
              </button>
            )}

            <AppPromoCard deepLinkPath={`/planner/invite/${token}`} compact />

            {error ? (
              <p className="text-center text-sm font-medium text-red-600">
                {error}
              </p>
            ) : null}
          </motion.div>
        ) : null}
      </div>
    </div>
  )
}

export default function PlannerInvite() {
  return <InviteLandingInner />
}
