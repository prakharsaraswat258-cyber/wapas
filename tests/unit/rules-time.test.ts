import { describe, expect, test } from 'vitest'
import { closesAtFor, isInRecentFeed, isOpen, recentFeedSince } from '@/lib/rules/time'

const now = new Date('2026-11-04T10:00:00Z')
const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000).toISOString()

describe('closesAtFor', () => {
  test('open posts close 60 days after posting', () => {
    expect(closesAtFor(new Date('2026-11-01T00:00:00Z'), 'with_finder').toISOString()).toBe('2026-12-31T00:00:00.000Z')
    expect(closesAtFor(new Date('2026-11-01T00:00:00Z'), 'at_desk').toISOString()).toBe('2026-12-31T00:00:00.000Z')
  })

  test('left where found closes after 3 days', () => {
    expect(closesAtFor(new Date('2026-11-01T00:00:00Z'), 'left_in_place').toISOString()).toBe('2026-11-04T00:00:00.000Z')
  })
})

describe('isOpen', () => {
  test('open statuses before closes_at are open', () => {
    for (const status of ['with_finder', 'at_desk', 'left_in_place']) {
      expect(isOpen({ status, closes_at: '2026-11-05T00:00:00Z' }, now)).toBe(true)
    }
  })

  test('closes exactly at closes_at', () => {
    expect(isOpen({ status: 'with_finder', closes_at: now.toISOString() }, now)).toBe(false)
  })

  test('other statuses are never open', () => {
    for (const status of ['claimed', 'returned', 'returned_unconfirmed', 'unclaimed_closed', 'hidden']) {
      expect(isOpen({ status, closes_at: '2027-01-01T00:00:00Z' }, now)).toBe(false)
    }
  })
})

describe('recent feed', () => {
  test('covers the last 7 days', () => {
    expect(recentFeedSince(now).toISOString()).toBe('2026-10-28T10:00:00.000Z')
  })

  test('includes open posts up to 7 days old, not older', () => {
    const post = (createdDaysAgo: number) => ({
      status: 'with_finder',
      created_at: daysAgo(createdDaysAgo),
      closes_at: '2027-01-01T00:00:00Z',
    })
    expect(isInRecentFeed(post(0), now)).toBe(true)
    expect(isInRecentFeed(post(7), now)).toBe(true)
    expect(isInRecentFeed(post(7.01), now)).toBe(false)
    expect(isInRecentFeed(post(10), now)).toBe(false)
  })

  test('excludes recent posts that are no longer open', () => {
    expect(isInRecentFeed({ status: 'claimed', created_at: daysAgo(1), closes_at: '2027-01-01T00:00:00Z' }, now)).toBe(false)
  })
})
