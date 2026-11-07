import { describe, expect, test } from 'vitest'
import {
  badgeFor,
  badgeName,
  badgesFor,
  canSendThankYou,
  cleanThankYou,
  handoverKey,
  handoverState,
  nextBadge,
  ownerItemNoun,
  returnCountLine,
  type ReturnRow,
} from '@/lib/returns/rules'
import { pointsForReturn, RETURN_POINTS, type EarlierReturn } from '@/lib/rules/time'

const now = new Date('2026-11-06T10:00:00Z')
const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000).toISOString()
const pair = { finderId: 'asha', ownerId: 'riya' }

describe('pointsForReturn (R1, R3)', () => {
  test('the first confirmed return earns 10 points', () => {
    expect(RETURN_POINTS).toBe(10)
    expect(pointsForReturn(pair, [], now)).toBe(10)
  })

  test('the same pair within 30 days earns 0', () => {
    const earlier: EarlierReturn[] = [{ finderId: 'asha', ownerId: 'riya', confirmedAt: daysAgo(10), pointsGiven: 10 }]
    expect(pointsForReturn(pair, earlier, now)).toBe(0)
  })

  test('the pair counts either way round', () => {
    const earlier: EarlierReturn[] = [{ finderId: 'riya', ownerId: 'asha', confirmedAt: daysAgo(3), pointsGiven: 10 }]
    expect(pointsForReturn(pair, earlier, now)).toBe(0)
  })

  test('after 30 days the pair earns points again', () => {
    const earlier: EarlierReturn[] = [{ finderId: 'asha', ownerId: 'riya', confirmedAt: daysAgo(31), pointsGiven: 10 }]
    expect(pointsForReturn(pair, earlier, now)).toBe(10)
    const exactly: EarlierReturn[] = [{ finderId: 'asha', ownerId: 'riya', confirmedAt: daysAgo(30), pointsGiven: 10 }]
    expect(pointsForReturn(pair, exactly, now)).toBe(10)
  })

  test('only rewarded, confirmed returns block points', () => {
    const earlier: EarlierReturn[] = [
      // Second return in the window: 0 points, so it doesn't start a new window.
      { finderId: 'asha', ownerId: 'riya', confirmedAt: daysAgo(40), pointsGiven: 10 },
      { finderId: 'asha', ownerId: 'riya', confirmedAt: daysAgo(15), pointsGiven: 0 },
      // Marked by the finder, never confirmed.
      { finderId: 'asha', ownerId: 'riya', confirmedAt: null, pointsGiven: 0 },
    ]
    expect(pointsForReturn(pair, earlier, now)).toBe(10)
  })

  test('returns with other people never block points', () => {
    const earlier: EarlierReturn[] = [
      { finderId: 'asha', ownerId: 'kabir', confirmedAt: daysAgo(1), pointsGiven: 10 },
      { finderId: 'dev', ownerId: 'riya', confirmedAt: daysAgo(1), pointsGiven: 10 },
    ]
    expect(pointsForReturn(pair, earlier, now)).toBe(10)
  })
})

describe('badges (R2)', () => {
  test('a badge at exactly 1, 5, 10 and 25 confirmed returns', () => {
    const earned = Array.from({ length: 30 }, (_, i) => i + 1).filter((n) => badgeFor(n) !== null)
    expect(earned).toEqual([1, 5, 10, 25])
    expect(badgeFor(0)).toBeNull()
  })

  test('badges so far and the next one', () => {
    expect(badgesFor(0)).toEqual([])
    expect(badgesFor(7)).toEqual([1, 5])
    expect(badgesFor(40)).toEqual([1, 5, 10, 25])
    expect(nextBadge(0)).toBe(1)
    expect(nextBadge(1)).toBe(5)
    expect(nextBadge(24)).toBe(25)
    expect(nextBadge(25)).toBeNull()
  })

  test('names', () => {
    expect(badgeName(1)).toBe('First return')
    expect(badgeName(10)).toBe('10 returns')
  })
})

describe('handoverState (RT1-RT4)', () => {
  const row = (over: Partial<ReturnRow>): ReturnRow => ({
    marked_by: 'finder',
    owner_confirmed_at: null,
    disputed: false,
    thank_you: null,
    points_given: 0,
    badge_level: null,
    ...over,
  })

  test('no row: nobody has marked it', () => {
    expect(handoverState(null)).toEqual({ kind: 'none' })
  })

  test('finder marked: the owner is asked', () => {
    expect(handoverState(row({}))).toEqual({ kind: 'asked' })
  })

  test('owner said not yet: disputed', () => {
    expect(handoverState(row({ disputed: true }))).toEqual({ kind: 'disputed' })
  })

  test('owner confirmed: returned, even after a dispute', () => {
    expect(
      handoverState(row({ owner_confirmed_at: now.toISOString(), disputed: true, points_given: 10, badge_level: 1, thank_you: 'Thanks!' })),
    ).toEqual({ kind: 'returned', thankYou: 'Thanks!', points: 10, badge: 1 })
  })
})

describe('thank-you and the count line', () => {
  test('thank-you is one trimmed line of 1-140 characters', () => {
    expect(cleanThankYou('  Thank  you\nso much ')).toBe('Thank you so much')
    expect(canSendThankYou('   ')).toBe(false)
    expect(canSendThankYou('x'.repeat(140))).toBe(true)
    expect(canSendThankYou('x'.repeat(141))).toBe(false)
  })

  test('the count line only appears for real returns', () => {
    expect(returnCountLine(0)).toBeNull()
    expect(returnCountLine(-1)).toBeNull()
    expect(returnCountLine(1)).toBe('1 item returned through Wapas')
    expect(returnCountLine(12)).toBe('12 items returned through Wapas')
  })
})

describe('ownerItemNoun and handoverKey', () => {
  test('matches the database words', () => {
    expect(ownerItemNoun('water-bottle')).toBe('bottle')
    expect(ownerItemNoun('id-card')).toBe('ID card')
    expect(ownerItemNoun('umbrella-clothing')).toBe('item')
    expect(ownerItemNoun(null)).toBe('item')
  })

  test('the key changes with every step', () => {
    const base: ReturnRow = { marked_by: 'finder', owner_confirmed_at: null, disputed: false, thank_you: null, points_given: 0, badge_level: null }
    const keys = [
      handoverKey(null),
      handoverKey(base),
      handoverKey({ ...base, disputed: true }),
      handoverKey({ ...base, disputed: true, owner_confirmed_at: '2026-11-06T10:00:00Z' }),
      handoverKey({ ...base, disputed: true, owner_confirmed_at: '2026-11-06T10:00:00Z', thank_you: 'Thanks' }),
    ]
    expect(new Set(keys).size).toBe(keys.length)
  })
})
