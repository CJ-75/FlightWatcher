/**
 * Onboarding web (nouveaux comptes) — ville de départ + envie.
 * Miroir léger du flow mobile ; persiste prefs locales + profil API.
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  TRAVEL_PREFERENCE_CARDS,
  loadOnboardingPrefs,
  markOnboardingCompleted,
  setDepartureCity,
  setTravelPreference,
  suggestCityFromLocale,
  type TravelPreference,
} from '@waypop/shared'
import { BrandWordmark } from '../components/BrandMark'
import { getApiClient } from '../utils/apiClient'
import { getCurrentSession } from '../lib/supabase'

const CITIES = [
  { slug: 'paris', label: 'Paris', codes: 'CDG,ORY' },
  { slug: 'lyon', label: 'Lyon', codes: 'LYS' },
  { slug: 'marseille', label: 'Marseille', codes: 'MRS' },
  { slug: 'bordeaux', label: 'Bordeaux', codes: 'BOD' },
  { slug: 'toulouse', label: 'Toulouse', codes: 'TLS' },
  { slug: 'nantes', label: 'Nantes', codes: 'NTE' },
  { slug: 'nice', label: 'Nice', codes: 'NCE' },
  { slug: 'lille', label: 'Lille', codes: 'LIL' },
] as const

type Step = 'city' | 'pref'

export default function UserOnboarding() {
  const navigate = useNavigate()
  const suggested = useMemo(
    () =>
      suggestCityFromLocale(
        typeof navigator !== 'undefined' ? navigator.language : null,
        typeof Intl !== 'undefined'
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : null,
      ),
    [],
  )
  const [step, setStep] = useState<Step>('city')
  const [citySlug, setCitySlug] = useState(suggested.slug)
  const [pref, setPref] = useState<TravelPreference | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void (async () => {
      const session = await getCurrentSession()
      if (!session?.user) {
        navigate('/login?redirect=/onboarding', { replace: true })
        return
      }
      const prefs = await loadOnboardingPrefs()
      if (prefs.onboardingCompletedAt) {
        navigate('/vols', { replace: true })
        return
      }
      if (prefs.departureCitySlug) setCitySlug(prefs.departureCitySlug)
      if (prefs.travelPreference) setPref(prefs.travelPreference)
    })()
  }, [navigate])

  const selectedCity =
    CITIES.find((c) => c.slug === citySlug) ||
    CITIES.find((c) => c.slug === suggested.slug) ||
    CITIES[0]

  const goPref = () => {
    void setDepartureCity({
      slug: selectedCity.slug,
      label: selectedCity.label,
      airportCodes: selectedCity.codes,
    })
    void getApiClient()
      .trackActivityEvent({
        domain: 'onboarding',
        event: 'onboarding_city_set',
        surface: 'onboarding',
        platform: 'web',
        meta: { slug: selectedCity.slug },
      })
      .catch(() => {})
    void getApiClient()
      .updateProfile({
        home_city_slug: selectedCity.slug,
        home_airport: selectedCity.codes.split(',')[0],
        preferred_airports: selectedCity.codes.split(','),
        last_onboarding_step: 'city',
      })
      .catch(() => {})
    setStep('pref')
  }

  const finish = async () => {
    if (!pref) return
    setBusy(true)
    try {
      await setTravelPreference(pref)
      const completedAt = new Date().toISOString()
      await markOnboardingCompleted()
      void getApiClient()
        .trackActivityEvent({
          domain: 'onboarding',
          event: 'onboarding_completed',
          surface: 'onboarding',
          platform: 'web',
          meta: { city: selectedCity.slug, preference: pref },
        })
        .catch(() => {})
      await getApiClient()
        .updateProfile({
          travel_preference: pref,
          home_city_slug: selectedCity.slug,
          home_airport: selectedCity.codes.split(',')[0],
          onboarding_completed: true,
          onboarding_completed_at: completedAt,
          last_onboarding_step: 'done',
        })
        .catch(() => {})
      navigate('/vols', { replace: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#FFF9F5]">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -right-16 h-80 w-80 rounded-full bg-[#FF6B35]/15 blur-3xl"
      />
      <div className="relative mx-auto max-w-lg px-4 py-10 sm:px-6 sm:py-14">
        <div className="mb-8 flex items-center justify-between">
          <BrandWordmark size="md" />
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#E85A28]">
            {step === 'city' ? '1 / 2' : '2 / 2'}
          </p>
        </div>

        <div className="app-card space-y-6 p-6 sm:p-8">
          {step === 'city' ? (
            <>
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[#E85A28]">
                  Départ
                </p>
                <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                  Tu pars d’où ?
                </h1>
                <p className="mt-2 text-sm text-muted">
                  On calcule les prix depuis ta ville.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {CITIES.map((c) => {
                  const active = c.slug === selectedCity.slug
                  return (
                    <button
                      key={c.slug}
                      type="button"
                      onClick={() => setCitySlug(c.slug)}
                      className={`rounded-2xl border-2 px-3 py-3 text-sm font-bold transition-all min-h-[52px] ${
                        active
                          ? 'border-[#FF6B35] bg-[#FFE7DC] text-ink shadow-sm'
                          : 'border-line bg-white text-ink-soft hover:border-[#FF6B35]/40'
                      }`}
                    >
                      {c.label}
                    </button>
                  )
                })}
              </div>
              <button
                type="button"
                onClick={goPref}
                className="app-btn-primary w-full rounded-full py-3.5 text-base font-extrabold min-h-[52px]"
              >
                Continuer
              </button>
            </>
          ) : (
            <>
              <div>
                <button
                  type="button"
                  onClick={() => setStep('city')}
                  className="text-sm font-bold text-[#E85A28]"
                >
                  ← {selectedCity.label}
                </button>
                <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                  Tu voyages comment ?
                </h1>
                <p className="mt-2 text-sm text-muted">
                  On adapte les idées à ton style.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {TRAVEL_PREFERENCE_CARDS.map((card) => {
                  const active = pref === card.id
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setPref(card.id)}
                      className={`rounded-2xl border-2 px-3 py-4 text-sm font-bold transition-all min-h-[72px] ${
                        active
                          ? 'border-[#FF6B35] bg-[#FFE7DC] text-ink shadow-sm'
                          : 'border-line bg-white text-ink-soft hover:border-[#FF6B35]/40'
                      }`}
                    >
                      {card.label}
                    </button>
                  )
                })}
              </div>
              <button
                type="button"
                disabled={!pref || busy}
                onClick={() => void finish()}
                className={`app-btn-primary w-full rounded-full py-3.5 text-base font-extrabold min-h-[52px] ${
                  !pref || busy ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                {busy ? '…' : 'C’est parti'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
