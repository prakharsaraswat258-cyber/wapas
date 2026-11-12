import { describe, expect, test } from 'vitest'
import { dayLabel, formatDate, formatShortDate, monthLabel, shortTimeAgo, timeAgo } from '@/lib/format/time'

// 4 Nov 2026, 00:30 in Kolkata (UTC+5:30) is still 3 Nov in UTC.
const now = new Date('2026-11-03T19:00:00Z')
const minutesAgo = (n: number) => new Date(now.getTime() - n * 60 * 1000)

describe('formatDate', () => {
  test('uses Kolkata time, not UTC', () => {
    expect(formatDate(now)).toBe('4 Nov 2026')
    expect(formatShortDate(now)).toBe('4 Nov')
  })

  test('months are three letters, September included', () => {
    expect(formatDate('2026-09-02')).toBe('2 Sep 2026')
    expect(formatShortDate(new Date('2026-09-02T12:00:00Z'))).toBe('2 Sep')
  })

  test('date-only strings keep their calendar day', () => {
    expect(formatDate('2026-11-02')).toBe('2 Nov 2026')
  })
})

describe('timeAgo', () => {
  test('minutes and hours', () => {
    expect(timeAgo(minutesAgo(0), now)).toBe('just now')
    expect(timeAgo(minutesAgo(1), now)).toBe('1 minute ago')
    expect(timeAgo(minutesAgo(35), now)).toBe('35 minutes ago')
    expect(timeAgo(minutesAgo(60), now)).toBe('1 hour ago')
    expect(timeAgo(minutesAgo(150), now)).toBe('2 hours ago')
  })

  test('days are counted on the Kolkata calendar', () => {
    // 24 h 10 min before 00:30 on 4 Nov is 00:20 on 3 Nov: yesterday.
    expect(timeAgo(minutesAgo(24 * 60 + 10), now)).toBe('yesterday')
    // 25 h before is 23:30 on 2 Nov: two calendar days back.
    expect(timeAgo(minutesAgo(25 * 60), now)).toBe('2 days ago')
    expect(timeAgo(minutesAgo(3 * 24 * 60), now)).toBe('3 days ago')
    expect(timeAgo(new Date('2026-10-20T06:00:00Z'), now)).toBe('on 20 Oct')
  })
})

describe('shortTimeAgo', () => {
  test('compact card form', () => {
    expect(shortTimeAgo(minutesAgo(0), now)).toBe('now')
    expect(shortTimeAgo(minutesAgo(35), now)).toBe('35 min ago')
    expect(shortTimeAgo(minutesAgo(120), now)).toBe('2 h ago')
    expect(shortTimeAgo(minutesAgo(3 * 24 * 60), now)).toBe('3 d ago')
    expect(shortTimeAgo(new Date('2026-10-20T06:00:00Z'), now)).toBe('20 Oct')
  })
})

describe('dayLabel', () => {
  test('today and yesterday follow the Kolkata day boundary', () => {
    // 23:00 UTC on 3 Nov would be "yesterday" in UTC terms, but it's 4:30 am on 4 Nov in Kolkata.
    expect(dayLabel(new Date('2026-11-03T18:45:00Z'), now)).toBe('today')
    expect(dayLabel(new Date('2026-11-03T18:00:00Z'), now)).toBe('yesterday')
    expect(dayLabel(new Date('2026-11-01T06:00:00Z'), now)).toBe('1 Nov')
  })
})

describe('monthLabel', () => {
  test('uses the Kolkata month, not the UTC one', () => {
    // 30 Nov 2026 20:00 UTC is already 1 Dec in Kolkata.
    expect(monthLabel(new Date('2026-11-30T20:00:00Z'))).toBe('December 2026')
    expect(monthLabel(new Date('2026-11-30T18:00:00Z'))).toBe('November 2026')
  })
  test('the month before crosses the year', () => {
    expect(monthLabel(new Date('2027-01-10T06:00:00Z'), 1)).toBe('December 2026')
    expect(monthLabel(new Date('2026-11-12T06:00:00Z'), 1)).toBe('October 2026')
  })
})
