import { describe, expect, it } from 'vitest'
import type { TripProposal } from '../types'
import {
  filterActivePendingProposals,
  isProposalFlightPast,
  mergeProposalsAfterScan,
} from './proposalAvailability'

function proposal(
  partial: Partial<TripProposal> & { id: string; status: TripProposal['status'] },
): TripProposal {
  return {
    trip_id: 't1',
    trip_data: partial.trip_data || {},
    created_at: '2026-01-01T00:00:00Z',
    ...partial,
  } as TripProposal
}

describe('isProposalFlightPast', () => {
  const noon = new Date('2026-06-15T12:00:00')

  it('returns false without departure time', () => {
    expect(isProposalFlightPast(null, noon)).toBe(false)
    expect(isProposalFlightPast({}, noon)).toBe(false)
  })

  it('hides pending when outbound day is before today', () => {
    expect(
      isProposalFlightPast(
        { aller: { departureTime: '2026-06-14T08:00:00' } } as never,
        noon,
      ),
    ).toBe(true)
  })

  it('keeps same-day and future outbound', () => {
    expect(
      isProposalFlightPast(
        { aller: { departureTime: '2026-06-15T06:00:00' } } as never,
        noon,
      ),
    ).toBe(false)
    expect(
      isProposalFlightPast(
        { aller: { departureTime: '2026-06-20T10:00:00' } } as never,
        noon,
      ),
    ).toBe(false)
  })
})

describe('filterActivePendingProposals', () => {
  const noon = new Date('2026-06-15T12:00:00')

  it('drops past pending and keeps future pending', () => {
    const list = [
      proposal({
        id: 'past',
        status: 'pending',
        trip_data: {
          aller: { departureTime: '2026-06-10T08:00:00' },
        } as never,
      }),
      proposal({
        id: 'ok',
        status: 'pending',
        trip_data: {
          aller: { departureTime: '2026-06-20T08:00:00' },
        } as never,
      }),
      proposal({
        id: 'acc',
        status: 'accepted',
        trip_data: {
          aller: { departureTime: '2026-06-10T08:00:00' },
        } as never,
      }),
    ]
    expect(filterActivePendingProposals(list, noon).map((p) => p.id)).toEqual([
      'ok',
    ])
  })
})

describe('mergeProposalsAfterScan', () => {
  const accepted = proposal({
    id: 'a1',
    status: 'accepted',
    trip_data: { destination_code: 'BCN' } as never,
  })
  const pendingOld = proposal({
    id: 'p1',
    status: 'pending',
    trip_data: { destination_code: 'MAD' } as never,
  })
  const rejected = proposal({
    id: 'r1',
    status: 'rejected',
    trip_data: { destination_code: 'LIS' } as never,
  })
  const pendingNew = proposal({
    id: 'p2',
    status: 'pending',
    trip_data: { destination_code: 'OPO' } as never,
  })

  it('keeps previous pending when empty scan returns kept_previous', () => {
    const next = mergeProposalsAfterScan({
      previous: [accepted, pendingOld, rejected],
      scanned: [],
      savedNew: 0,
      keptPrevious: true,
    })
    expect(next.map((p) => p.id)).toEqual(['a1', 'p1', 'r1'])
  })

  it('replaces pending+rejected when fresh results arrive (revive path)', () => {
    const next = mergeProposalsAfterScan({
      previous: [accepted, pendingOld, rejected],
      scanned: [pendingNew],
      savedNew: 1,
      keptPrevious: false,
    })
    expect(next.map((p) => p.id)).toEqual(['a1', 'p2'])
    expect(next.some((p) => p.status === 'rejected')).toBe(false)
  })
})
