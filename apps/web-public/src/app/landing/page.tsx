import type { Metadata } from 'next'
import { fetchPublishedByCity, fetchSitemapPayload } from '@/lib/parcoursApi'
import { LandingHome } from '@/components/landing/LandingHome'
import { filterLandingPops } from '@/lib/landingHelpers'

export const revalidate = 3600

/** Temporary preview while waypop.co `/` still serves the SPA app. */
export const metadata: Metadata = {
  title: { absolute: 'Landing (preview) | Waypop' },
  robots: { index: false, follow: false },
  alternates: { canonical: 'https://waypop.co/landing' },
}

async function loadPopsForCities(cities: string[]) {
  const chunks = await Promise.all(
    cities.slice(0, 12).map((c) => fetchPublishedByCity(c).catch(() => [])),
  )
  return chunks.flat()
}

export default async function LandingPreviewPage() {
  const sitemap = await fetchSitemapPayload()
  const cityMap = sitemap.cities || {}
  const sitemapCities = Object.keys(cityMap).filter(
    (c) => (cityMap[c]?.length || 0) > 0,
  )
  const openCities = (sitemap.open_cities || sitemapCities).filter(Boolean)
  const citiesForFetch = [
    ...new Set([...(sitemapCities.length ? sitemapCities : openCities), 'paris']),
  ]
  const all = filterLandingPops(await loadPopsForCities(citiesForFetch))
  const featured = all.filter((p) => p.featured === true)
  const pool = featured.length ? featured : all
  const pops = pool.slice(0, 6)

  const popCountByCity: Record<string, number> = {}
  for (const [slug, list] of Object.entries(cityMap)) {
    popCountByCity[slug] = list?.length || 0
  }
  for (const p of all) {
    const c = String(p.city_slug || '').toLowerCase()
    if (!c) continue
    popCountByCity[c] = Math.max(popCountByCity[c] || 0, 1)
  }

  const displayCities = (
    sitemapCities.length
      ? sitemapCities
      : [...new Set(all.map((p) => String(p.city_slug || '').toLowerCase()).filter(Boolean))]
  ).slice(0, 8)

  return (
    <LandingHome
      pops={pops}
      openCities={displayCities}
      popCountByCity={popCountByCity}
    />
  )
}
