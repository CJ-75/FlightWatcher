import { translate, type Language } from '../i18n/translations'
import type { ItineraryDurationKind, ItineraryOccasion } from './types'

const OCCASION_KEYS: Record<ItineraryOccasion, string> = {
  romantique: 'parcours.occasion.romantique',
  ferie: 'parcours.occasion.ferie',
  soleil: 'parcours.occasion.soleil',
  pluie: 'parcours.occasion.pluie',
  amis: 'parcours.occasion.amis',
  petit_budget: 'parcours.occasion.petit_budget',
  famille: 'parcours.occasion.famille',
  nuit: 'parcours.occasion.nuit',
  saison: 'parcours.occasion.saison',
}

/** @deprecated Prefer itineraryOccasionLabel(lang). Kept as FR map for legacy callers. */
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

export function itineraryOccasionLabel(
  raw: string | null | undefined,
  language: Language = 'fr',
): string {
  const k = String(raw || '').trim()
  if (!k) return ''
  if (k === 'premiere_fois' || k === 'first_time') {
    return translate(language, 'parcours.occasion.premiere_fois')
  }
  const key = OCCASION_KEYS[k as ItineraryOccasion]
  if (key) return translate(language, key)
  return k.replace(/_/g, ' ')
}

export function idealLabel(
  raw: string | null | undefined,
  language: Language = 'fr',
): string {
  return itineraryOccasionLabel(raw, language)
}

/** @deprecated use idealLabel */
export function idealLabelFr(raw: string | null | undefined): string {
  return idealLabel(raw, 'fr')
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
  language: Language = 'fr',
): string | null {
  const ideals = (it?.ideal_for || []).map(String)
  if (ideals.includes('premiere_fois') || ideals.includes('first_time')) {
    return translate(language, 'parcours.badge.firstTime')
  }
  const first = (it?.occasions || []).map(String).filter(Boolean)[0]
  if (!first || first === 'ferie') return null
  if (first === 'premiere_fois' || first === 'first_time') {
    return translate(language, 'parcours.badge.firstTime')
  }
  return itineraryOccasionLabel(first, language) || null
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

/** @deprecated Prefer itineraryExplorerLabel(lang). */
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

export function itineraryExplorerLabel(
  tag: ItineraryExplorerTag | string,
  language: Language = 'fr',
): string {
  return itineraryOccasionLabel(tag, language)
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

/** @deprecated Prefer itineraryDurationLabel(lang). */
export const ITINERARY_DURATION_LABELS: Record<ItineraryDurationKind, string> = {
  '2h': '2 h',
  half_day: 'Demi-journée',
  day: 'Une journée',
  weekend: 'Week-end',
}

const DURATION_KEYS: Record<ItineraryDurationKind, string> = {
  '2h': 'parcours.duration.2h',
  half_day: 'parcours.duration.half_day',
  day: 'parcours.duration.day',
  weekend: 'parcours.duration.weekend',
}

export function itineraryDurationLabel(
  kind: ItineraryDurationKind | string | null | undefined,
  language: Language = 'fr',
): string {
  const k = String(kind || '').trim() as ItineraryDurationKind
  const key = DURATION_KEYS[k]
  if (key) return translate(language, key)
  return k ? String(kind) : ''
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
  language?: Language
}): string {
  const language = opts.language || 'fr'
  const parts: string[] = []
  if (opts.cityLabel) parts.push(opts.cityLabel)
  if (opts.durationKind) {
    parts.push(
      itineraryDurationLabel(opts.durationKind, language) ||
        String(opts.durationKind),
    )
  }
  if (opts.occasion) {
    parts.push(itineraryOccasionLabel(opts.occasion, language) || opts.occasion)
  }
  return parts.join(' · ')
}
