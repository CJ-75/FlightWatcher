import type { EnrichedTripResponse } from '../types'

/** True when the outbound leg date is before today (local calendar day). */
export function isProposalFlightPast(
  tripData?: EnrichedTripResponse | null,
  now: Date = new Date(),
): boolean {
  const raw = String(tripData?.aller?.departureTime || '').trim()
  if (!raw) return false
  const dep = new Date(raw)
  if (Number.isNaN(dep.getTime())) return false
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  return dep.getTime() < start.getTime()
}
