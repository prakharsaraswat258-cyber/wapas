import { describe, expect, test } from 'vitest'
import {
  afterApproval,
  canAnswerFollowUp,
  canWithdraw,
  checkClaimLimits,
  finderActions,
  MAX_OPEN_CLAIMS,
  standingOnItem,
} from '@/lib/claims/rules'
import { claimLimitLine, myClaimLine, sentLine } from '@/lib/claims/present'
import { claimPauseEnds, claimRejectionWindowStart, isClaimPaused } from '@/lib/rules/time'

const NOW = new Date('2026-11-06T10:00:00Z')
const DAY = 86_400_000
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString()
const claim = (status: string, attempt = 1, created_at = ago(1)) => ({ status, attempt, created_at })

describe('one claim per item, and one retry (rule C1)', () => {
  test('no claims yet: first attempt', () => {
    expect(standingOnItem([])).toEqual({ kind: 'can_claim', attempt: 1, previous: null })
  })

  test('a pending, follow-up or approved claim is shown instead of the form', () => {
    for (const status of ['pending', 'follow_up_asked', 'approved']) {
      expect(standingOnItem([claim(status)]).kind).toBe('live')
    }
  })

  test('after a rejection: one more try, attempt 2', () => {
    const rejected = claim('rejected')
    expect(standingOnItem([rejected])).toEqual({ kind: 'can_claim', attempt: 2, previous: rejected })
  })

  test('after a rejected retry: never again for this item', () => {
    const second = claim('rejected', 2, ago(0.5))
    expect(standingOnItem([claim('rejected', 1, ago(2)), second])).toEqual({ kind: 'tried_twice', last: second })
  })

  test('a withdrawn claim uses up its attempt too', () => {
    expect(standingOnItem([claim('withdrawn', 1, ago(2)), claim('withdrawn', 2, ago(1))]).kind).toBe('tried_twice')
  })

  test('a claim declined because the item moved does not use up a try', () => {
    const declined = claim('declined', 1, ago(2))
    expect(standingOnItem([declined])).toEqual({ kind: 'can_claim', attempt: 1, previous: declined })
    const rejected = claim('rejected', 1, ago(1))
    expect(standingOnItem([declined, rejected])).toEqual({ kind: 'can_claim', attempt: 2, previous: rejected })
  })

  test('a claim that timed out (lapsed, phase 10) does not use up a try', () => {
    const lapsed = claim('lapsed', 2, ago(2))
    const rejected = claim('rejected', 1, ago(3))
    expect(standingOnItem([rejected, lapsed])).toEqual({ kind: 'can_claim', attempt: 2, previous: lapsed })
  })

  test('the live claim wins even when an earlier attempt was rejected', () => {
    const live = claim('pending', 2, ago(0.1))
    expect(standingOnItem([claim('rejected', 1, ago(2)), live])).toEqual({ kind: 'live', claim: live })
  })
})

describe('claim limits (rule C2)', () => {
  const open = (n: number) => Array.from({ length: n }, () => ({ status: 'pending', decided_at: null }))
  const rejectedDaysAgo = (days: number) => ({ status: 'rejected', decided_at: ago(days) })

  test('up to 3 open claims is fine', () => {
    expect(checkClaimLimits({ claims: open(2), pausedUntil: null }, NOW)).toEqual({ kind: 'ok' })
  })

  test('a 4th open claim is refused and pauses claiming for 7 days', () => {
    expect(MAX_OPEN_CLAIMS).toBe(3)
    const result = checkClaimLimits({ claims: open(3), pausedUntil: null }, NOW)
    expect(result).toEqual({ kind: 'limit_reached', until: new Date(NOW.getTime() + 7 * DAY), reason: 'open_claims' })
  })

  test('follow-up claims count as open; decided ones do not', () => {
    const claims = [
      { status: 'follow_up_asked', decided_at: null },
      { status: 'pending', decided_at: null },
      { status: 'approved', decided_at: ago(1) },
      { status: 'declined', decided_at: ago(1) },
    ]
    expect(checkClaimLimits({ claims, pausedUntil: null }, NOW)).toEqual({ kind: 'ok' })
  })

  test('5 rejections in 30 days pauses claiming', () => {
    const claims = [1, 3, 10, 20, 29].map(rejectedDaysAgo)
    expect(checkClaimLimits({ claims, pausedUntil: null }, NOW)).toMatchObject({ kind: 'limit_reached', reason: 'rejections' })
  })

  test('rejections older than 30 days no longer count', () => {
    const claims = [1, 3, 10, 20, 31].map(rejectedDaysAgo)
    expect(checkClaimLimits({ claims, pausedUntil: null }, NOW)).toEqual({ kind: 'ok' })
  })

  test('while paused, claiming waits until the pause ends', () => {
    const until = new Date(NOW.getTime() + 2 * DAY).toISOString()
    expect(checkClaimLimits({ claims: [], pausedUntil: until }, NOW)).toEqual({ kind: 'paused', until: new Date(until) })
  })

  test('a pause in the past is over', () => {
    expect(checkClaimLimits({ claims: [], pausedUntil: ago(1) }, NOW)).toEqual({ kind: 'ok' })
  })

  test('time helpers take "now"', () => {
    expect(claimPauseEnds(NOW).toISOString()).toBe('2026-11-13T10:00:00.000Z')
    expect(claimRejectionWindowStart(NOW).toISOString()).toBe('2026-10-07T10:00:00.000Z')
    expect(isClaimPaused(null, NOW)).toBe(false)
    expect(isClaimPaused(NOW.toISOString(), NOW)).toBe(false)
  })

  test('the limit message names the date', () => {
    expect(claimLimitLine('13 Nov 2026')).toBe("You've reached the claim limit for now. You can claim again on 13 Nov 2026.")
  })
})

describe('finder decisions (rule C3)', () => {
  test('approving one declines every other open claim, and leaves decided ones alone', () => {
    const claims = [
      { id: 'a', status: 'pending' },
      { id: 'b', status: 'pending' },
      { id: 'c', status: 'follow_up_asked' },
      { id: 'd', status: 'rejected' },
      { id: 'e', status: 'withdrawn' },
    ]
    expect(afterApproval(claims, 'a').map((c) => c.status)).toEqual(['approved', 'declined', 'declined', 'rejected', 'withdrawn'])
  })

  test('only an open claim can be approved', () => {
    expect(() => afterApproval([{ id: 'a', status: 'rejected' }], 'a')).toThrow()
  })

  test('the finder may ask one follow-up, then only approve or reject', () => {
    expect(finderActions({ status: 'pending', follow_up_question: null }, 'with_finder')).toEqual(['approve', 'reject', 'ask_follow_up'])
    expect(finderActions({ status: 'follow_up_asked', follow_up_question: 'Q?' }, 'with_finder')).toEqual(['approve', 'reject'])
    expect(finderActions({ status: 'pending', follow_up_question: 'Q?' }, 'with_finder')).toEqual(['approve', 'reject'])
  })

  test('nothing to decide once the item is claimed, at a desk, or the claim is decided', () => {
    expect(finderActions({ status: 'pending', follow_up_question: null }, 'claimed')).toEqual([])
    expect(finderActions({ status: 'pending', follow_up_question: null }, 'at_desk')).toEqual([])
    expect(finderActions({ status: 'rejected', follow_up_question: null }, 'with_finder')).toEqual([])
  })

  test('the claimant answers the follow-up once and may withdraw while open', () => {
    expect(canAnswerFollowUp({ status: 'follow_up_asked', follow_up_answer: null })).toBe(true)
    expect(canAnswerFollowUp({ status: 'pending', follow_up_answer: 'Blue' })).toBe(false)
    expect(canWithdraw({ status: 'pending' })).toBe(true)
    expect(canWithdraw({ status: 'approved' })).toBe(false)
  })
})

describe('claim copy', () => {
  test('warm status lines, first names only', () => {
    expect(sentLine('Asha')).toBe("Sent. We'll tell you when Asha decides.")
    expect(myClaimLine({ status: 'approved', follow_up_answer: null }, 'Asha')).toBe("Asha says it's yours.")
    expect(myClaimLine({ status: 'rejected', follow_up_answer: null }, 'Asha')).toBe('Not a match this time.')
    expect(myClaimLine({ status: 'pending', follow_up_answer: 'Blue' }, 'Asha')).toBe('Answered. Waiting for Asha to decide.')
  })
})
