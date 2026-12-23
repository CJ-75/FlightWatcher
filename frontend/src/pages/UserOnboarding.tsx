/**
 * Onboarding web — miroir du flow mobile (Promise → How → Ville → Envie).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  TRAVEL_PREFERENCE_CARDS,
  airportSelectionLabel,
  cityImageUrl,
  countryIsoFromIata,
  defaultAirportCodesForCity,
  encodeAirportCodes,
  findCityGroupByCodes,
  groupAirportsByCity,
  loadOnboardingPrefs,
  markOnboardingCompleted,
  parseAirportCodes,
  sanitizeDepartureAirports,
  setDepartureCity,
  setTravelPreference,
  suggestCityFromLocale,
  upscaleCityHeroUrl,
  type TravelPreference,
} from '@waypop/shared'
import { BrandWordmark } from '../components/BrandMark'
import { CityAirportSelect } from '../components/CityAirportSelect'
import { loadAirportsOnce, peekAirports } from '../hooks/useAirports'
import { getCurrentSession } from '../lib/supabase'
import { getApiClient } from '../utils/apiClient'
import type { Airport } from '../types'
import './UserOnboarding.css'

/** Mobile-friendly Unsplash sizing (avoid 1600–2400px payloads). */
function sizedPhoto(url: string, w: number, q = 78): string {
  try {
    const u = new URL(url)
    if (!/images\.unsplash\.com$/i.test(u.hostname)) return url
    u.searchParams.set('auto', 'format')
    u.searchParams.set('fit', 'crop')
    u.searchParams.set('fm', 'jpg')
    u.searchParams.set('w', String(w))
    u.searchParams.set('q', String(q))
    return u.toString()
  } catch {
    return url
  }
}

function prefetchPhotos(urls: string[]) {
  if (typeof window === 'undefined') return
  for (const src of urls) {
    if (!src) continue
    const img = new Image()
    img.decoding = 'async'
    img.src = src
  }
}

const PROMISE_PHOTO = sizedPhoto(
  'https://images.unsplash.com/photo-1516483638261-f4dbaf036963?auto=format&fit=crop&w=900&q=78&fm=jpg',
  900,
)

const AIRPORT_STEP_PHOTO = sizedPhoto(
  upscaleCityHeroUrl(
    'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?auto=format&fit=crop&w=900&q=78&fm=jpg',
    900,
  ),
  900,
)

const PROMISE_FEATURES = [
  {
    title: 'Le vrai prix',
    detail: 'Vol + hôtel depuis chez toi, à jour',
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1603378995290-8d4ce0495ddd?auto=format&fit=crop&w=240&q=72&fm=jpg',
      240,
      72,
    ),
  },
  {
    title: 'Un Pop, et tout est prévu',
    detail: 'Le programme jour par jour, lieux vérifiés',
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1527631746610-bca00a040d60?auto=format&fit=crop&w=240&q=72&fm=jpg',
      240,
      72,
    ),
  },
  {
    title: 'Tes potes disent oui en un lien',
    detail: 'Chacun voit qui vient et combien ça coûte',
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1647282518004-f37573ae12d4?auto=format&fit=crop&w=240&q=72&fm=jpg',
      240,
      72,
    ),
  },
] as const

type HowIconId = 'pops' | 'sejours' | 'activites' | 'planner'

const HOW_IT_WORKS: {
  id: HowIconId
  title: string
  detail: string
  photo: string
}[] = [
  {
    id: 'pops',
    title: 'Pops',
    detail: 'Des balades et des week-ends prêts à suivre, lieux vérifiés.',
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1527631746610-bca00a040d60?auto=format&fit=crop&w=320&q=72&fm=jpg',
      320,
      72,
    ),
  },
  {
    id: 'sejours',
    title: 'Séjours',
    detail: 'Vol + hôtel au vrai prix, depuis ta ville.',
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?auto=format&fit=crop&w=320&q=72&fm=jpg',
      320,
      72,
    ),
  },
  {
    id: 'activites',
    title: 'Activités',
    detail: 'Visites et billets à réserver sur place.',
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1555881400-74d7acaacd8b?auto=format&fit=crop&w=320&q=72&fm=jpg',
      320,
      72,
    ),
  },
  {
    id: 'planner',
    title: 'Planner',
    detail: 'Invite tes potes, décidez ensemble, réservez.',
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=320&q=72&fm=jpg',
      320,
      72,
    ),
  },
]

const PREF_HERO_PHOTO = sizedPhoto(
  'https://images.unsplash.com/photo-1612278675615-7b093b07772d?auto=format&fit=crop&w=900&q=78&fm=jpg',
  900,
)

const PREF_VISUAL: Record<TravelPreference, { photo: string; line: string }> = {
  amis: {
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1647282518004-f37573ae12d4?auto=format&fit=crop&w=700&q=75&fm=jpg',
      700,
      75,
    ),
    line: 'La bande, les rires, zéro prise de tête',
  },
  couple: {
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?auto=format&fit=crop&w=700&q=75&fm=jpg',
      700,
      75,
    ),
    line: 'Deux places, une même envie',
  },
  solo: {
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1620424722820-c86c2672d7f5?auto=format&fit=crop&w=700&q=75&fm=jpg',
      700,
      75,
    ),
    line: 'Ton rythme, tes envies',
  },
  famille: {
    photo: sizedPhoto(
      'https://images.unsplash.com/photo-1742401709446-53625fca69e8?auto=format&fit=crop&w=700&q=75&fm=jpg',
      700,
      75,
    ),
    line: 'Des week-ends qui plaisent à tous',
  },
}

function isFranceOrigin(
  country: string | null | undefined,
  iata?: string | null,
): boolean {
  if (/^france$/i.test((country || '').trim())) return true
  return countryIsoFromIata(iata) === 'fr'
}

function cityStepHeroUrl(
  city: string | null | undefined,
  country: string | null | undefined,
  iata?: string | null,
): string {
  if (isFranceOrigin(country, iata)) {
    return sizedPhoto(cityImageUrl(city, iata), 900)
  }
  if ((iata || '').trim() || (city || '').trim()) return AIRPORT_STEP_PHOTO
  return sizedPhoto(cityImageUrl('Paris', 'CDG'), 900)
}

function slugifyCity(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function track(event: string, meta?: Record<string, unknown>) {
  void getApiClient()
    .trackActivityEvent({
      domain: 'onboarding',
      event,
      surface: 'onboarding',
      platform: 'web',
      meta: meta || {},
    })
    .catch(() => {})
}

function HowIcon({ id }: { id: HowIconId }) {
  const color = '#E85A28'
  if (id === 'pops') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M12 2.5c-3.6 0-6.5 2.7-6.5 6.1 0 4.4 5.2 9.8 6.1 10.7.2.2.5.2.7 0 .9-.9 6.2-6.3 6.2-10.7 0-3.4-2.9-6.1-6.5-6.1z"
          stroke={color}
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="8.6" r="2.1" stroke={color} strokeWidth="1.75" />
      </svg>
    )
  }
  if (id === 'sejours') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"
          stroke={color}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (id === 'activites') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="2.75" stroke={color} strokeWidth="1.75" />
        <path
          d="M12 3.5v2.5M12 18v2.5M4.8 4.8l1.8 1.8M17.4 17.4l1.8 1.8M3.5 12h2.5M18 12h2.5M4.8 19.2l1.8-1.8M17.4 6.6l1.8-1.8"
          stroke={color}
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M7 3.5h10a2 2 0 012 2V20l-3.2-1.6L12 20l-3.8-1.6L5 20V5.5a2 2 0 012-2z"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9 8.5h6M9 12h6M9 15.5h4"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  )
}

const stepMotion = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.34, ease: [0.22, 1, 0.36, 1] as const },
}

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
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0)
  const [airports, setAirports] = useState<Airport[]>(() => peekAirports())
  const [airport, setAirport] = useState('')
  const [pref, setPref] = useState<TravelPreference | null>(null)
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const defaultedOriginRef = useRef(false)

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
      if (prefs.departureAirportCodes) {
        setAirport(sanitizeDepartureAirports(prefs.departureAirportCodes))
      }
      if (prefs.travelPreference) setPref(prefs.travelPreference)
      track('onboarding_started')
      setReady(true)
    })()
  }, [navigate])

  useEffect(() => {
    let cancelled = false
    void loadAirportsOnce()
      .then((list) => {
        if (!cancelled && list.length) setAirports(list)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!airports.length || defaultedOriginRef.current) return
    if (airport) {
      defaultedOriginRef.current = true
      return
    }
    defaultedOriginRef.current = true
    const groups = groupAirportsByCity(airports)
    const encodeDefaults = (codes: string[]) =>
      encodeAirportCodes(defaultAirportCodesForCity(codes))
    const paris = groups.find((g) => g.city.toLowerCase() === 'paris')
    if (paris) {
      const encoded = encodeDefaults(paris.airports.map((a) => a.code))
      if (encoded) {
        setAirport(encoded)
        return
      }
    }
    const want = suggested.label.toLowerCase()
    const match = groups.find((g) => g.city.toLowerCase() === want)
    if (match) {
      const encoded = encodeDefaults(match.airports.map((a) => a.code))
      if (encoded) setAirport(encoded)
      return
    }
    const fallback = findCityGroupByCodes(groups, ['CDG', 'ORY', 'BVA'])
    if (fallback) {
      const encoded = encodeDefaults(fallback.airports.map((a) => a.code))
      if (encoded) setAirport(encoded)
    }
  }, [airports, airport, suggested.label])

  const cityGroups = useMemo(() => groupAirportsByCity(airports), [airports])
  const codes = useMemo(() => parseAirportCodes(airport), [airport])
  const selectedCityGroup = useMemo(
    () => findCityGroupByCodes(cityGroups, codes),
    [cityGroups, codes],
  )
  const cityLabel = useMemo(() => {
    if (selectedCityGroup) return selectedCityGroup.city
    return airportSelectionLabel(airport, cityGroups) || suggested.label
  }, [airport, cityGroups, selectedCityGroup, suggested.label])
  const cityHeroUri = useMemo(
    () =>
      cityStepHeroUrl(
        selectedCityGroup?.city || cityLabel,
        selectedCityGroup?.country,
        codes[0] || null,
      ),
    [selectedCityGroup, cityLabel, codes],
  )

  // Warm step-0 assets ASAP, then prefetch upcoming steps.
  useEffect(() => {
    prefetchPhotos([PROMISE_PHOTO, ...PROMISE_FEATURES.map((f) => f.photo)])
    const t = window.setTimeout(() => {
      prefetchPhotos([
        ...HOW_IT_WORKS.map((f) => f.photo),
        PREF_HERO_PHOTO,
        ...Object.values(PREF_VISUAL).map((v) => v.photo),
      ])
    }, 250)
    return () => window.clearTimeout(t)
  }, [])

  useEffect(() => {
    if (cityHeroUri) prefetchPhotos([cityHeroUri])
  }, [cityHeroUri])

  useEffect(() => {
    if (step === 1) prefetchPhotos([cityHeroUri, PREF_HERO_PHOTO])
    if (step === 2) {
      prefetchPhotos([
        PREF_HERO_PHOTO,
        ...Object.values(PREF_VISUAL).map((v) => v.photo),
      ])
    }
  }, [step, cityHeroUri])

  const persistCity = () => {
    const slug = slugifyCity(cityLabel) || suggested.slug
    void setDepartureCity({
      slug,
      label: cityLabel,
      airportCodes: airport || null,
    })
    track('onboarding_city_set', { slug, codes: airport })
    void getApiClient()
      .updateProfile({
        home_city_slug: slug,
        home_airport: airport || codes[0] || null,
        preferred_airports: codes.length ? codes : undefined,
        last_onboarding_step: 'city',
      })
      .catch(() => {})
  }

  const finish = async (selectedPref: TravelPreference | null) => {
    setBusy(true)
    try {
      persistCity()
      await setTravelPreference(selectedPref)
      const completedAt = new Date().toISOString()
      await markOnboardingCompleted()
      track('onboarding_completed', {
        city: slugifyCity(cityLabel),
        preference: selectedPref,
      })
      await getApiClient()
        .updateProfile({
          travel_preference: selectedPref,
          home_city_slug: slugifyCity(cityLabel) || suggested.slug,
          home_airport: airport || codes[0] || null,
          preferred_airports: codes.length ? codes : undefined,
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

  if (!ready) {
    return (
      <div className="ob-root">
        <div className="ob-shell">
          <div className="ob-top">
            <BrandWordmark size="sm" />
          </div>
        </div>
      </div>
    )
  }

  const progressPct = ((step + 1) / 4) * 100

  return (
    <div className="ob-root">
      <div className="ob-orb ob-orb-a" aria-hidden />
      <div className="ob-orb ob-orb-b" aria-hidden />

      <div className="ob-shell">
        <div className="ob-top">
          <BrandWordmark size="sm" />
          <div className="ob-progress-track" aria-hidden>
            <div
              className="ob-progress-fill"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="ob-step-count">
            {step + 1}
            <span> / 4</span>
          </p>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            className="ob-pane"
            {...stepMotion}
          >
            {step === 0 ? (
              <>
                <div className="ob-body">
                  <div className="ob-hero">
                    <img
                      className="ob-hero-img"
                      src={PROMISE_PHOTO}
                      alt=""
                      decoding="async"
                      fetchPriority="high"
                    />
                    <div className="ob-hero-grad">
                      <span className="ob-hero-badge">Explorer</span>
                      <p className="ob-hero-eyebrow">WAYPOP</p>
                      <h1 className="ob-hero-title">
                        Ce week-end,
                        <br />
                        tu es ailleurs.
                      </h1>
                      <p className="ob-hero-lead">
                        Des week-ends au vrai prix depuis ta ville, déjà
                        organisés. Tu n’as plus qu’à dire oui.
                      </p>
                    </div>
                  </div>

                  <div className="ob-feature-card">
                    {PROMISE_FEATURES.map((f, i) => (
                      <div
                        key={f.title}
                        className={`ob-feature-row${
                          i < PROMISE_FEATURES.length - 1
                            ? ' ob-feature-row-border'
                            : ''
                        }`}
                      >
                        <div className="ob-feature-thumb">
                          <img src={f.photo} alt="" decoding="async" />
                        </div>
                        <div className="ob-feature-copy">
                          <p className="ob-feature-title">{f.title}</p>
                          <p className="ob-feature-detail">{f.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className="ob-cta"
                  onClick={() => setStep(1)}
                >
                  C’est parti
                </button>
              </>
            ) : null}

            {step === 1 ? (
              <>
                <div className="ob-body">
                  <div className="ob-how-header">
                    <h1 className="ob-how-title">Comment ça marche</h1>
                    <p className="ob-how-lead">
                      De l’idée à la réservation, au même endroit.
                    </p>
                  </div>
                  <div className="ob-how-stack">
                    {HOW_IT_WORKS.map((f, i) => (
                      <div key={f.id} className="ob-how-card">
                        <div className="ob-how-photo">
                          <img src={f.photo} alt="" decoding="async" />
                        </div>
                        <div className="ob-how-card-body">
                          <div className="ob-how-card-top">
                            <span className="ob-how-icon">
                              <HowIcon id={f.id} />
                            </span>
                            <span className="ob-how-index">
                              0{i + 1}
                            </span>
                          </div>
                          <p className="ob-how-card-title">{f.title}</p>
                          <p className="ob-how-card-detail">{f.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className="ob-cta"
                  onClick={() => {
                    track('onboarding_how_viewed')
                    setStep(2)
                  }}
                >
                  Compris
                </button>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <div className="ob-body">
                  <div className="ob-hero ob-hero-city">
                    <img
                      className="ob-hero-img"
                      src={cityHeroUri}
                      alt=""
                      decoding="async"
                      fetchPriority="high"
                    />
                    <div className="ob-hero-grad">
                      <p className="ob-hero-eyebrow">CHEZ TOI</p>
                      <h1 className="ob-hero-title">
                        Tu pars
                        <br />
                        d’où ?
                      </h1>
                    </div>
                  </div>
                  <div className="ob-card">
                    <p className="ob-field-label">Ta ville</p>
                    <CityAirportSelect
                      value={airport}
                      onChange={setAirport}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className="ob-cta"
                  disabled={!codes.length}
                  onClick={() => {
                    persistCity()
                    setStep(3)
                  }}
                >
                  Continuer
                </button>
              </>
            ) : null}

            {step === 3 ? (
              <>
                <div className="ob-body">
                  <div className="ob-pref-hero">
                    <img
                      className="ob-pref-hero-img"
                      src={pref ? PREF_VISUAL[pref].photo : PREF_HERO_PHOTO}
                      alt=""
                      decoding="async"
                      fetchPriority="high"
                    />
                    <div className="ob-pref-hero-grad">
                      <p className="ob-hero-eyebrow">AVEC QUI</p>
                      <h1 className="ob-pref-hero-title">
                        Tu voyages plutôt…
                      </h1>
                      {pref ? (
                        <p className="ob-hero-lead">
                          {PREF_VISUAL[pref].line}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="ob-pref-grid">
                    {TRAVEL_PREFERENCE_CARDS.map((c) => {
                      const on = pref === c.id
                      const visual = PREF_VISUAL[c.id]
                      return (
                        <button
                          key={c.id}
                          type="button"
                          className={`ob-pref-tile${on ? ' is-on' : ''}`}
                          onClick={() => setPref(c.id)}
                        >
                          <div className="ob-pref-bg">
                            <img src={visual.photo} alt="" decoding="async" />
                            <div
                              className={`ob-pref-overlay${
                                on ? ' is-on' : ''
                              }`}
                            >
                              <p className="ob-pref-label">{c.label}</p>
                              <p className="ob-pref-line">{visual.line}</p>
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  className="ob-cta"
                  disabled={!pref || busy}
                  onClick={() => {
                    if (!pref) return
                    track('onboarding_pref_set', { preference: pref })
                    void finish(pref)
                  }}
                >
                  {busy ? '…' : 'Voir des idées'}
                </button>
                <button
                  type="button"
                  className="ob-skip"
                  disabled={busy}
                  onClick={() => void finish(null)}
                >
                  Passer
                </button>
              </>
            ) : null}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
