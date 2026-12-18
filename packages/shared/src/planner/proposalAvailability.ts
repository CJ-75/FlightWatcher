import type { EnrichedTripResponse, TripProposal } from '../types'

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

/** Pending proposals whose outbound date is still today or later. */
export function filterActivePendingProposals<
  T extends { status: string; trip_data?: EnrichedTripResponse | null },
>(proposals: T[], now: Date = new Date()): T[] {
  return proposals.filter(
    (p) => p.status === 'pending' && !isProposalFlightPast(p.trip_data, now),
  )
}

/**
 * Merge scan results into the local proposal list.
 * Fresh results replace pending+rejected; empty scan with kept_previous keeps prior.
 */
export function mergeProposalsAfterScan(opts: {
  previous: TripProposal[]
  scanned: TripProposal[]
  savedNew: number
  keptPrevious: boolean
}): TripProposal[] {
  const { previous, scanned, savedNew, keptPrevious } = opts
  const acceptedKeep = previous.filter((p) => p.status === 'accepted')
  if (savedNew > 0) return [...acceptedKeep, ...scanned]
  if (keptPrevious) return previous
  if (scanned.length > 0) return [...acceptedKeep, ...scanned]
  return previous
}
