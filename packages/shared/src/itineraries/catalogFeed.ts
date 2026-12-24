import { translate, type Language } from '../i18n/translations'
import type { Itinerary, ItineraryOccasion } from './types'
import {
  ITINERARY_EXPLORER_TAGS,
  ITINERARY_OCCASIONS,
  itineraryExplorerLabel,
  type ItineraryExplorerTag,
} from './labels'

export type { ItineraryExplorerTag }

export type ParcoursFeedRow =
  | {
      id: 'featured'
      kind: 'featured'
      title: string
      items: Itinerary[]
    }
  | {
      id: 'near'
      kind: 'near'
      title: string
      items: Itinerary[]
    }
  | {
      id: 'envies'
      kind: 'envies'
      title: string
      chips: { occasion: ItineraryExplorerTag; label: string; count: number }[]
    }
  | {
      id: 'weekend'
      kind: 'weekend'
      title: string
      items: Itinerary[]
    }
  | {
      id: `occasion_${string}`
      kind: 'occasion'
      occasion: ItineraryExplorerTag
      title: string
      items: Itinerary[]
    }

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Tag principal (1er occasions[]) — une carte = une section Envies. */
export function primaryOccasion(
  it: Pick<Itinerary, 'occasions'> | null | undefined,
): ItineraryOccasion | null {
  const first = (it?.occasions || []).map(String).filter(Boolean)[0]
  if (!first) return null
  return (ITINERARY_OCCASIONS as string[]).includes(first)
    ? (first as ItineraryOccasion)
    : null
}

function hasPremiereFois(
  it: Pick<Itinerary, 'occasions' | 'ideal_for'> | null | undefined,
): boolean {
  const occasions = (it?.occasions || []).map(String)
  const ideals = (it?.ideal_for || []).map(String)
  return (
    occasions.includes('premiere_fois') ||
    occasions.includes('first_time') ||
    ideals.includes('premiere_fois') ||
    ideals.includes('first_time')
  )
}

function matchesExplorerTag(
  it: Itinerary,
  tag: ItineraryExplorerTag,
): boolean {
  if (tag === 'premiere_fois') return hasPremiereFois(it)
  // Férié never surfaces as Explorer Envies section
  if (primaryOccasion(it) === 'ferie') return false
  return primaryOccasion(it) === tag
}

export function isFeaturedToday(it: Itinerary, today = todayIso()): boolean {
  if (!it.featured_from || !it.featured_to) return false
  return it.featured_from <= today && today <= it.featured_to
}

/** « Pour le férié de mercredi » when featured window is dated. */
export function featuredRowTitle(
  items: Itinerary[],
  today = todayIso(),
  language: Language = 'fr',
): string {
  if (!items.length) return translate(language, 'parcours.feed.featured')
  const first = items[0]
  const occasions = first.occasions || []
  if (occasions.includes('ferie')) {
    // Prefer featured_to (jour du férié) so the window can open earlier.
    const dayName = weekdayFromIso(
      first.featured_to || first.featured_from || today,
      language,
    )
    return dayName
      ? translate(language, 'parcours.feed.ferieDay', { day: dayName })
      : translate(language, 'parcours.feed.ferie')
  }
  if (first.duration_kind === 'weekend') {
    return translate(language, 'parcours.feed.thisWeekend')
  }
  return translate(language, 'parcours.feed.featured')
}

export function weekdayFromIso(
  iso: string | null | undefined,
  language: Language = 'fr',
): string | null {
  if (!iso) return null
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`)
  if (Number.isNaN(d.getTime())) return null
  try {
    return new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : 'en-US', {
      weekday: 'long',
    }).format(d)
  } catch {
    return null
  }
}

/** @deprecated use weekdayFromIso */
export const weekdayFrFromIso = (iso: string | null | undefined) =>
  weekdayFromIso(iso, 'fr')

/** Dated featured label — localized. */
export function itineraryDatedLabel(
  it: Pick<Itinerary, 'featured_from' | 'featured_to' | 'occasions'>,
  language: Language = 'fr',
): string | null {
  const occasions = it.occasions || []
  const iso = occasions.includes('ferie')
    ? it.featured_to || it.featured_from
    : it.featured_from
  if (!iso) return null
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`)
  if (Number.isNaN(d.getTime())) return null
  try {
    const raw = new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : 'en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(d)
    // Match legacy FR title case: « Mercredi 11 novembre »
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : null
  } catch {
    return null
  }
}

/** @deprecated use itineraryDatedLabel */
export const itineraryDatedLabelFr = (
  it: Pick<Itinerary, 'featured_from' | 'featured_to' | 'occasions'>,
) => itineraryDatedLabel(it, 'fr')

/** Primary occasion badge for detail hero (e.g. FÉRIÉ). */
export function itineraryOccasionPhaseLabel(
  it: Pick<Itinerary, 'occasions'>,
  language: Language = 'fr',
): string {
  const first = (it.occasions || [])[0]
  if (!first) return translate(language, 'parcours.phase.default')
  return itineraryExplorerLabel(String(first), language)
}

/** Compose catalogue rows §6.2 — empty rows omitted; featured excluded from later rows. */
export function buildParcoursFeed(
  itineraries: Itinerary[],
  opts: {
    citySlug: string
    occasionFilter?: ItineraryExplorerTag | null
    today?: string
    language?: Language
  },
): ParcoursFeedRow[] {
  const language = opts.language || 'fr'
  const city = (opts.citySlug || 'paris').trim().toLowerCase()
  const filter = opts.occasionFilter || null
  const today = opts.today || todayIso()
  // Filtre chip = tag Explorer (Férié exclu ; Première fois via ideal_for)
  const pool = filter
    ? itineraries.filter((it) => matchesExplorerTag(it, filter))
    : itineraries

  if (filter) {
    return [
      {
        id: `occasion_${filter}`,
        kind: 'occasion',
        occasion: filter,
        title: itineraryExplorerLabel(filter, language),
        items: sortNearFirst(pool, city),
      },
    ]
  }

  const rows: ParcoursFeedRow[] = []
  const featured = pool.filter((it) => isFeaturedToday(it, today))
  const featuredIds = new Set(featured.map((it) => it.id))
  const rest = pool.filter((it) => !featuredIds.has(it.id))

  // City pops sit right under the city picker, before weekend / occasion rows.
  const near = pool.filter((it) => (it.city_slug || '').toLowerCase() === city)
  if (near.length) {
    rows.push({
      id: 'near',
      kind: 'near',
      title: translate(language, 'parcours.feed.near'),
      items: sortNearFirst(near, city),
    })
  }

  if (featured.length) {
    rows.push({
      id: 'featured',
      kind: 'featured',
      title: featuredRowTitle(featured, today, language),
      items: featured,
    })
  }

  const chips = ITINERARY_EXPLORER_TAGS.map((occasion) => {
    const count = itineraries.filter((it) =>
      matchesExplorerTag(it, occasion),
    ).length
    return {
      occasion,
      label: itineraryExplorerLabel(occasion, language),
      count,
    }
  }).filter((c) => c.count > 0)

  if (chips.length) {
    rows.push({
      id: 'envies',
      kind: 'envies',
      title: translate(language, 'parcours.feed.envies'),
      chips,
    })
  }

  const elsewhere = rest.filter(
    (it) => (it.city_slug || '').toLowerCase() !== city,
  )
  if (elsewhere.length) {
    rows.push({
      id: 'weekend',
      kind: 'weekend',
      title: translate(language, 'parcours.feed.weekend'),
      items: elsewhere,
    })
  }

  for (const occasion of ITINERARY_EXPLORER_TAGS) {
    const items = sortNearFirst(
      rest.filter((it) => matchesExplorerTag(it, occasion)),
      city,
    )
    if (!items.length) continue
    rows.push({
      id: `occasion_${occasion}`,
      kind: 'occasion',
      occasion,
      title: itineraryExplorerLabel(occasion, language),
      items,
    })
  }

  return rows
}

function sortNearFirst(items: Itinerary[], city: string): Itinerary[] {
  return [...items].sort((a, b) => {
    const aNear = (a.city_slug || '').toLowerCase() === city ? 0 : 1
    const bNear = (b.city_slug || '').toLowerCase() === city ? 0 : 1
    if (aNear !== bNear) return aNear - bNear
    return (b.sort_weight || 0) - (a.sort_weight || 0)
  })
}
