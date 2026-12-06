import React, { useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import './landing.css'
import { LandingHome } from '@/components/landing/LandingHome'
import { filterLandingPops } from '@/lib/landingHelpers'
import type { PublicItinerary } from '@/lib/parcoursApi'

const API = (
  (import.meta as { env?: Record<string, string> }).env?.VITE_API_URL ||
  'https://api.waypop.co'
).replace(/\/$/, '')

type SitemapPayload = {
  cities?: Record<string, Array<{ slug: string }>>
  open_cities?: string[]
}

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API}${path}`, { credentials: 'omit' })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

async function loadLandingProps() {
  const sitemap =
    (await fetchJson<SitemapPayload>('/api/pop/sitemap')) || {
      cities: {},
      open_cities: [],
    }
  const cityMap = sitemap.cities || {}
  const sitemapCities = Object.keys(cityMap).filter(
    (c) => (cityMap[c]?.length || 0) > 0,
  )
  const openCities = (sitemap.open_cities || sitemapCities).filter(Boolean)
  const citiesForFetch = [
    ...new Set([...(sitemapCities.length ? sitemapCities : openCities), 'paris']),
  ].slice(0, 12)

  const chunks = await Promise.all(
    citiesForFetch.map(async (c) => {
      const data = await fetchJson<{ itineraries?: PublicItinerary[] }>(
        `/api/parcours?city=${encodeURIComponent(c)}&limit=50`,
      )
      return data?.itineraries || []
    }),
  )
  const all = filterLandingPops(chunks.flat())
  const featured = all.filter((p) => p.featured === true)
  const pool = featured.length ? featured : all
  const pops = pool.slice(0, 6)

  const fetchedByCity: Record<string, number> = {}
  for (const p of all) {
    const c = String(p.city_slug || '').toLowerCase()
    if (!c) continue
    fetchedByCity[c] = (fetchedByCity[c] || 0) + 1
  }
  const popCountByCity: Record<string, number> = {}
  for (const [slug, list] of Object.entries(cityMap)) {
    const key = slug.toLowerCase()
    popCountByCity[key] = Math.max(list?.length || 0, fetchedByCity[key] || 0)
  }
  for (const [slug, n] of Object.entries(fetchedByCity)) {
    popCountByCity[slug] = Math.max(popCountByCity[slug] || 0, n)
  }

  const displayCities = (
    sitemapCities.length
      ? sitemapCities
      : [
          ...new Set(
            all
              .map((p) => String(p.city_slug || '').toLowerCase())
              .filter(Boolean),
          ),
        ]
  )
    .filter((c) => (popCountByCity[c.toLowerCase()] || 0) > 0)
    .slice(0, 8)

  return { pops, openCities: displayCities, popCountByCity }
}

function LandingRoot() {
  const [props, setProps] = useState<Awaited<
    ReturnType<typeof loadLandingProps>
  > | null>(null)

  useEffect(() => {
    void loadLandingProps().then(setProps)
  }, [])

  if (!props) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-ink">
        <p className="text-sm font-semibold text-ink-muted">Chargement…</p>
      </div>
    )
  }

  return (
    <LandingHome
      pops={props.pops}
      openCities={props.openCities}
      popCountByCity={props.popCountByCity}
    />
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LandingRoot />
  </React.StrictMode>,
)
