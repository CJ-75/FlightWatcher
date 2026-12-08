import type { DateAvecHoraire } from '../types'
import { formatAirlineLabel } from '../airlines'

export type DatePresetId = 'weekend' | 'next-weekend' | 'next-week' | 'flexible'

export type FlexibleDates = {
  dates_depart: DateAvecHoraire[]
  dates_retour: DateAvecHoraire[]
}

/** Format local YYYY-MM-DD (évite les décalages toISOString). */
export function formatDateLocal(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Affichage JJ/MM/AAAA depuis un ISO YYYY-MM-DD. */
export function formatIsoDateFrSlash(iso: string | null | undefined): string {
  const s = String(iso || '').slice(0, 10)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return ''
  return `${m[3]}/${m[2]}/${m[1]}`
}

/** Parse JJ/MM/AAAA (ou JJ.MM.AAAA) → YYYY-MM-DD, sinon null. */
export function parseFrSlashDateToIso(fr: string | null | undefined): string | null {
  const t = String(fr || '').trim()
  const m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(t)
  if (!m) return null
  const day = Number(m[1])
  const month = Number(m[2])
  const year = Number(m[3])
  if (
    !Number.isFinite(day) ||
    !Number.isFinite(month) ||
    !Number.isFinite(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    year < 2000 ||
    year > 2100
  ) {
    return null
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** 1=lundi … 7=dimanche */
export function getDayOfWeekMondayBased(date: Date): number {
  const jsDay = date.getDay()
  return jsDay === 0 ? 7 : jsDay
}

function parseDateLocalNoon(dateStr: string): Date {
  const s = String(dateStr || '').slice(0, 10)
  return new Date(`${s}T12:00:00`)
}

/**
 * Affiche l’année seulement si demandée, ou si l’année de la date est passée.
 * Pour une plage aller/retour, préférer `formatTripDateRangeFr`.
 */
export function formatDateFr(
  dateStr: string,
  opts?: { withYear?: boolean; now?: Date },
): string {
  const date = parseDateLocalNoon(dateStr)
  const days = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']
  const months = [
    'janv.',
    'févr.',
    'mars',
    'avr.',
    'mai',
    'juin',
    'juil.',
    'août',
    'sept.',
    'oct.',
    'nov.',
    'déc.',
  ]
  const base = `${days[date.getDay()]} ${date.getDate()} ${months[date.getMonth()]}`
  const now = opts?.now ?? new Date()
  const withYear =
    opts?.withYear ?? date.getFullYear() < now.getFullYear()
  return withYear ? `${base} ${date.getFullYear()}` : base
}

/**
 * Plage aller → retour : année si passée, ou si le séjour chevauche deux années
 * (ex. déc. → janv.).
 */
export function formatTripDateRangeFr(
  outDate: string,
  retDate: string,
  opts?: { now?: Date; separator?: string },
): string {
  const out = parseDateLocalNoon(outDate)
  const ret = parseDateLocalNoon(retDate)
  const now = opts?.now ?? new Date()
  const nowYear = now.getFullYear()
  const spansYears = out.getFullYear() !== ret.getFullYear()
  const showOut = spansYears || out.getFullYear() < nowYear
  const showRet = spansYears || ret.getFullYear() < nowYear
  const sep = opts?.separator ?? ' → '
  return `${formatDateFr(outDate, { withYear: showOut, now })}${sep}${formatDateFr(retDate, { withYear: showRet, now })}`
}

/** Default when tapping a day: whole day, not « matin » 06–12. */
export const DEFAULT_DAY_HOURS = {
  heure_min: '06:00',
  heure_max: '23:59',
} as const

const defaultHours = DEFAULT_DAY_HOURS

/**
 * Génère les dates aller/retour selon le preset (logique alignée web DateWithTimes).
 * `flexible` retourne des listes vides — à remplir manuellement.
 */
export function generateDatesFromPreset(preset: DatePresetId): FlexibleDates {
  if (preset === 'flexible') {
    return { dates_depart: [], dates_retour: [] }
  }

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const currentDay = getDayOfWeekMondayBased(today)
  const dates_depart: DateAvecHoraire[] = []
  const dates_retour: DateAvecHoraire[] = []

  if (preset === 'weekend') {
    let departureDate: Date
    let returnDate: Date

    if (currentDay === 5) {
      departureDate = new Date(today)
      returnDate = new Date(today)
      returnDate.setDate(today.getDate() + (7 - currentDay))
    } else {
      const saturdayOffset = 6 - currentDay
      const sundayOffset = 7 - currentDay
      const finalSaturdayOffset =
        currentDay === 7 ? saturdayOffset + 7 : saturdayOffset < 0 ? saturdayOffset + 7 : saturdayOffset
      const finalSundayOffset =
        currentDay === 7 ? sundayOffset + 7 : sundayOffset < 0 ? sundayOffset + 7 : sundayOffset
      departureDate = new Date(today)
      departureDate.setDate(today.getDate() + finalSaturdayOffset)
      returnDate = new Date(today)
      returnDate.setDate(today.getDate() + finalSundayOffset)
    }

    dates_depart.push({ date: formatDateLocal(departureDate), ...defaultHours })
    dates_retour.push({ date: formatDateLocal(returnDate), ...defaultHours })
  } else if (preset === 'next-weekend') {
    if (currentDay === 5) {
      const fridayDate = new Date(today)
      fridayDate.setDate(today.getDate() + 7)
      const sundayDate = new Date(today)
      sundayDate.setDate(today.getDate() + (14 - currentDay))
      dates_depart.push({ date: formatDateLocal(fridayDate), ...defaultHours })
      dates_retour.push({ date: formatDateLocal(sundayDate), ...defaultHours })
    } else if (currentDay === 6 || currentDay === 7) {
      const fridayDate = new Date(today)
      fridayDate.setDate(today.getDate() + (12 - currentDay))
      const sundayDate = new Date(today)
      sundayDate.setDate(today.getDate() + (14 - currentDay))
      dates_depart.push({ date: formatDateLocal(fridayDate), ...defaultHours })
      dates_retour.push({ date: formatDateLocal(sundayDate), ...defaultHours })
    } else {
      const saturdayDate = new Date(today)
      saturdayDate.setDate(today.getDate() + (13 - currentDay))
      const sundayDate = new Date(today)
      sundayDate.setDate(today.getDate() + (14 - currentDay))
      dates_depart.push({ date: formatDateLocal(saturdayDate), ...defaultHours })
      dates_retour.push({ date: formatDateLocal(sundayDate), ...defaultHours })
    }
  } else if (preset === 'next-week') {
    const nextMonday = new Date(today)
    nextMonday.setDate(today.getDate() + (8 - currentDay))
    const add = (base: Date, offset: number) => {
      const d = new Date(base)
      d.setDate(base.getDate() + offset)
      return { date: formatDateLocal(d), ...defaultHours }
    }
    dates_depart.push(add(nextMonday, 0), add(nextMonday, 1), add(nextMonday, 2))
    dates_retour.push(add(nextMonday, 3), add(nextMonday, 4), add(nextMonday, 5))
  }

  return { dates_depart, dates_retour }
}

export const TIME_PRESETS = [
  { id: 'nuit', label: 'Nuit', emoji: '🌙', min: '00:00', max: '06:00' },
  { id: 'matin', label: 'Matin', emoji: '🌅', min: '06:00', max: '12:00' },
  { id: 'apres-midi', label: 'Après-midi', emoji: '☀️', min: '12:00', max: '18:00' },
  { id: 'soir', label: 'Soir', emoji: '🌆', min: '18:00', max: '23:59' },
  { id: 'journee', label: 'Journée', emoji: '🕐', min: '06:00', max: '23:59' },
] as const

export function toRyanairDate(value: string | undefined | null): string {
  if (!value) return ''
  const s = String(value).trim()
  const matched = s.match(/(\d{4}-\d{2}-\d{2})/)
  if (matched) return matched[1]!
  return s.split('T')[0]?.split(' ')[0] || ''
}

/**
 * Deep-link Ryanair round-trip search (same format as working search / BookingSas).
 * Includes both classic + `tp*` params Ryanair expects on current booking flow.
 */
export function buildRyanairBookingUrl(
  trip: {
    aller: { origin: string; destination: string; departureTime: string }
    retour: { departureTime: string }
  },
  passengers = 1,
): string {
  const adults = Math.min(6, Math.max(1, Math.round(passengers) || 1))
  // Ryanair selects one airport — never pass CDG,ORY,BVA criteria.
  const origin = String(trip.aller?.origin || '')
    .split(/[,;|/]/)[0]
    .trim()
    .toUpperCase()
  const destination = String(trip.aller?.destination || '')
    .split(/[,;|/]/)[0]
    .trim()
    .toUpperCase()
  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination)) {
    throw new Error('Ryanair deeplink needs single origin and destination IATA')
  }
  const departureDate = toRyanairDate(trip.aller?.departureTime)
  const returnDate = toRyanairDate(trip.retour?.departureTime)

  const params = new URLSearchParams({
    adults: String(adults),
    teens: '0',
    children: '0',
    infants: '0',
    dateOut: departureDate,
    dateIn: returnDate,
    isConnectedFlight: 'false',
    isReturn: 'true',
    discount: '0',
    promoCode: '',
    originIata: origin,
    destinationIata: destination,
    tpAdults: String(adults),
    tpTeens: '0',
    tpChildren: '0',
    tpInfants: '0',
    tpStartDate: departureDate,
    tpEndDate: returnDate,
    tpDiscount: '0',
    tpPromoCode: '',
    tpOriginIata: origin,
    tpDestinationIata: destination,
  })

  return `https://www.ryanair.com/fr/fr/trip/flights/select?${params.toString()}`
}

export type BookableTrip = {
  provider?: string | null
  booking_url?: string | null
  aller: { origin: string; destination: string; departureTime: string }
  retour: { departureTime: string }
}

/**
 * Force Aviasales UI language to match the app (FR → aviasales.fr + locale=fr).
 * Safe no-op for non-Aviasales URLs.
 */
export function localizeAviasalesBookingUrl(
  url: string,
  language: string = 'fr',
): string {
  const raw = (url || '').trim()
  if (!raw || !/aviasales/i.test(raw)) return raw
  try {
    const u = new URL(raw)
    const fr = (language || 'fr').toLowerCase().startsWith('fr')
    if (fr) {
      if (/aviasales\.com$/i.test(u.hostname)) {
        u.hostname = u.hostname.replace(/aviasales\.com$/i, 'aviasales.fr')
      }
      u.searchParams.set('locale', 'fr')
      u.searchParams.set('language', 'fr')
    } else {
      if (/aviasales\.fr$/i.test(u.hostname)) {
        u.hostname = u.hostname.replace(/aviasales\.fr$/i, 'aviasales.com')
      }
      u.searchParams.set('locale', 'en')
      u.searchParams.set('language', 'en')
    }
    return u.toString()
  } catch {
    return raw
  }
}

/** Prefer Travelpayouts/Aviasales booking_url when present; else Ryanair deep-link. */
export function buildBookingUrl(
  trip: BookableTrip,
  passengers = 1,
  language: string = 'fr',
): string {
  const provider = String(trip.provider || '').toLowerCase()
  const url = (trip.booking_url || '').trim()
  if ((provider === 'travelpayouts' || url) && url.startsWith('http')) {
    return localizeAviasalesBookingUrl(url, language)
  }
  return buildRyanairBookingUrl(trip, passengers)
}

export function bookingPartnerMeta(trip: {
  provider?: string | null
  booking_url?: string | null
  airline?: string | null
}): { partner_id: string; partner_name: string } {
  const provider = String(trip.provider || '').toLowerCase()
  if (provider === 'travelpayouts' || (trip.booking_url || '').includes('aviasales')) {
    const airline = formatAirlineLabel(trip)
    return {
      partner_id: 'aviasales',
      partner_name:
        airline && airline !== 'Multi-compagnies' ? `Aviasales · ${airline}` : 'Aviasales',
    }
  }
  return { partner_id: 'ryanair', partner_name: 'Ryanair' }
}

export function tripFavoriteKey(trip: {
  aller: { flightNumber?: string; departureTime: string }
  retour: { flightNumber?: string; departureTime: string }
}): string {
  return `${trip.aller.flightNumber || ''}|${trip.aller.departureTime}|${trip.retour.flightNumber || ''}|${trip.retour.departureTime}`
}
