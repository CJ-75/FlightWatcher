import type { ItineraryDurationKind, ItineraryOccasion } from './types'

export const ITINERARY_OCCASION_LABELS: Record<ItineraryOccasion, string> = {
  romantique: 'En amoureux',
  ferie: 'Férié',
  soleil: 'Au soleil',
  pluie: 'Jour de pluie',
  amis: 'Entre amis',
  petit_budget: 'Petit budget',
  famille: 'En famille',
  nuit: 'Le soir',
  saison: 'De saison',
}

/** Ideal / intent labels beyond occasions (UI never shows raw enums). */
export const ITINERARY_IDEAL_LABELS: Record<string, string> = {
  ...ITINERARY_OCCASION_LABELS,
  premiere_fois: 'Première fois',
  first_time: 'Première fois',
}

export function idealLabelFr(raw: string | null | undefined): string {
  const k = String(raw || '').trim()
  if (!k) return ''
  const mapped =
    ITINERARY_IDEAL_LABELS[k] ||
    ITINERARY_OCCASION_LABELS[k as ItineraryOccasion]
  if (mapped) return mapped
  // Never surface raw snake_case in UI
  return k.replace(/_/g, ' ')
}

/** Transport mode display — capitalize FR labels, never raw english. */
export function transportLabelFr(raw: string | null | undefined): string {
  const k = String(raw || '').trim().toLowerCase()
  if (!k) return ''
  const map: Record<string, string> = {
    metro: 'Métro',
    métro: 'Métro',
    marche: 'Marche',
    walk: 'Marche',
    bus: 'Bus',
    tram: 'Tram',
    train: 'Train',
    velo: 'Vélo',
    vélo: 'Vélo',
    taxi: 'Taxi',
  }
  if (map[k]) return map[k]!
  return k.charAt(0).toUpperCase() + k.slice(1)
}

/** Tags courts pour badge carte parcours. */
export const ITINERARY_OCCASION_BADGE_LABELS: Record<ItineraryOccasion, string> =
  {
    romantique: 'Romantique',
    ferie: 'Férié',
    soleil: 'Soleil',
    pluie: 'Pluie',
    amis: 'Amis',
    petit_budget: 'Budget',
    famille: 'Famille',
    nuit: 'Soir',
    saison: 'Saison',
  }

export function itineraryBadgeLabel(
  it: {
    occasions?: Array<ItineraryOccasion | string> | null
    ideal_for?: string[] | null
  } | null | undefined,
): string | null {
  const ideals = (it?.ideal_for || []).map(String)
  if (ideals.includes('premiere_fois') || ideals.includes('first_time')) {
    return 'Première fois'
  }
  const first = (it?.occasions || []).map(String).filter(Boolean)[0]
  if (!first || first === 'ferie') return null
  if (first === 'premiere_fois' || first === 'first_time') return 'Première fois'
  return (
    ITINERARY_OCCASION_BADGE_LABELS[first as ItineraryOccasion] ||
    first.replace(/_/g, ' ')
  )
}

/** Emojis chips Envies — alignés look Séjours. */
export const ITINERARY_OCCASION_EMOJIS: Record<ItineraryOccasion, string> = {
  romantique: '💕',
  ferie: '📅',
  soleil: '☀️',
  pluie: '🌧️',
  amis: '🍻',
  petit_budget: '💶',
  famille: '👨‍👩‍👧',
  nuit: '🌙',
  saison: '✨',
}

/** Explorer Envies — pas de Férié ; Première fois à la place. */
export type ItineraryExplorerTag =
  | Exclude<ItineraryOccasion, 'ferie'>
  | 'premiere_fois'

export const ITINERARY_EXPLORER_TAGS: ItineraryExplorerTag[] = [
  'romantique',
  'premiere_fois',
  'soleil',
  'pluie',
  'amis',
  'petit_budget',
  'famille',
  'nuit',
  'saison',
]

export const ITINERARY_EXPLORER_LABELS: Record<ItineraryExplorerTag, string> = {
  romantique: ITINERARY_OCCASION_LABELS.romantique,
  premiere_fois: 'Première fois',
  soleil: ITINERARY_OCCASION_LABELS.soleil,
  pluie: ITINERARY_OCCASION_LABELS.pluie,
  amis: ITINERARY_OCCASION_LABELS.amis,
  petit_budget: ITINERARY_OCCASION_LABELS.petit_budget,
  famille: ITINERARY_OCCASION_LABELS.famille,
  nuit: ITINERARY_OCCASION_LABELS.nuit,
  saison: ITINERARY_OCCASION_LABELS.saison,
}

export function itineraryOccasionEmoji(
  occasion: ItineraryOccasion | string | null | undefined,
): string {
  if (!occasion) return '✨'
  if (occasion === 'premiere_fois' || occasion === 'first_time') return '🗺️'
  return (
    ITINERARY_OCCASION_EMOJIS[occasion as ItineraryOccasion] || '✨'
  )
}

export const ITINERARY_DURATION_LABELS: Record<ItineraryDurationKind, string> = {
  '2h': '2 h',
  half_day: 'Demi-journée',
  day: 'Une journée',
  weekend: 'Week-end',
}

export const ITINERARY_OCCASIONS = Object.keys(
  ITINERARY_OCCASION_LABELS,
) as ItineraryOccasion[]

export const ITINERARY_DURATIONS = Object.keys(
  ITINERARY_DURATION_LABELS,
) as ItineraryDurationKind[]

export function formatDurationMinutes(mins?: number | null): string | null {
  if (mins == null || !Number.isFinite(mins) || mins <= 0) return null
  if (mins < 60) return `${Math.round(mins)} min`
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  return m ? `${h} h ${m}` : `${h} h`
}

export function itineraryMetaLine(opts: {
  cityLabel?: string | null
  durationKind?: ItineraryDurationKind | string | null
  occasion?: string | null
}): string {
  const parts: string[] = []
  if (opts.cityLabel) parts.push(opts.cityLabel)
  if (opts.durationKind) {
    const d = ITINERARY_DURATION_LABELS[opts.durationKind as ItineraryDurationKind]
    parts.push(d || String(opts.durationKind))
  }
  if (opts.occasion) {
    const o = ITINERARY_OCCASION_LABELS[opts.occasion as ItineraryOccasion]
    parts.push(o || opts.occasion)
  }
  return parts.join(' · ')
}
