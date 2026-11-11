import { describe, expect, test } from 'vitest'
import { formatDayRange, lostDaysLabel } from '@/lib/format/time'
import { blockList, lookingHint, olderTag, savedLine, toldLine } from '@/lib/lost/present'
import {
  canSaveLostReport,
  isLostMatch,
  lostInputProblem,
  MAX_OPEN_LOST_REPORTS,
  nearBlockIds,
  toggleBlock,
  type BlockNeighbours,
} from '@/lib/lost/rules'
import {
  addDays,
  isDayKey,
  isOlderResult,
  isWithinLostWindow,
  kolkataDayKey,
  lostDayBounds,
  lostRangeFor,
  lostRangeProblem,
  lostReportExpiresAt,
} from '@/lib/rules/time'

// 11 Nov 2026, 3:30 pm in Kolkata.
const now = new Date('2026-11-11T10:00:00Z')

// Neighbour lists as in the sample data: 33 <-> 34, and Library lists 34 one-sidedly here.
const blocks: BlockNeighbours[] = [
  { id: 'b32', slug: 'block-32', neighbour_slugs: ['block-33'] },
  { id: 'b33', slug: 'block-33', neighbour_slugs: ['block-32', 'block-34'] },
  { id: 'b34', slug: 'block-34', neighbour_slugs: ['block-33'] },
  { id: 'lib', slug: 'library', neighbour_slugs: ['block-34'] },
  { id: 'bh1', slug: 'bh-1', neighbour_slugs: [] },
]

const bottle = 'cat-bottle'
const report = { categoryId: bottle, blockIds: ['b34'], lostFrom: '2026-11-09', lostTo: '2026-11-09' }
const foundToday = '2026-11-11T05:00:00Z'

describe('L3: what counts as a match', () => {
  test('same block, same category, inside the window', () => {
    expect(isLostMatch(report, { categoryId: bottle, blockId: 'b34', foundAt: foundToday }, blocks)).toBe(true)
  })

  test('a neighbouring block matches', () => {
    expect(isLostMatch(report, { categoryId: bottle, blockId: 'b33', foundAt: foundToday }, blocks)).toBe(true)
  })

  test('a block listed one-sidedly as a neighbour still matches, both ways', () => {
    // Block 34 doesn't list Library, but Library lists Block 34.
    expect(isLostMatch(report, { categoryId: bottle, blockId: 'lib', foundAt: foundToday }, blocks)).toBe(true)
    expect(isLostMatch({ ...report, blockIds: ['lib'] }, { categoryId: bottle, blockId: 'b34', foundAt: foundToday }, blocks)).toBe(true)
  })

  test('a block that is not a neighbour does not match', () => {
    expect(isLostMatch(report, { categoryId: bottle, blockId: 'b32', foundAt: foundToday }, blocks)).toBe(false)
    expect(isLostMatch(report, { categoryId: bottle, blockId: 'bh1', foundAt: foundToday }, blocks)).toBe(false)
  })

  test('a different category does not match', () => {
    expect(isLostMatch(report, { categoryId: 'cat-phone', blockId: 'b34', foundAt: foundToday }, blocks)).toBe(false)
  })

  test('any of the 1-3 blocks can match', () => {
    const multi = { ...report, blockIds: ['bh1', 'b32'] }
    expect(isLostMatch(multi, { categoryId: bottle, blockId: 'b33', foundAt: foundToday }, blocks)).toBe(true)
    expect(isLostMatch(multi, { categoryId: bottle, blockId: 'lib', foundAt: foundToday }, blocks)).toBe(false)
  })

  test('window + 2 days: the last Kolkata minute of day +2 matches, the first minute of day +3 does not', () => {
    // Lost on 9 Nov: found up to the end of 11 Nov (Kolkata) matches.
    expect(isWithinLostWindow('2026-11-11T18:29:59Z', '2026-11-09', '2026-11-09')).toBe(true)
    expect(isWithinLostWindow('2026-11-11T18:30:00Z', '2026-11-09', '2026-11-09')).toBe(false)
    const post = (foundAt: string) => ({ categoryId: bottle, blockId: 'b34', foundAt })
    expect(isLostMatch(report, post('2026-11-11T18:29:59Z'), blocks)).toBe(true)
    expect(isLostMatch(report, post('2026-11-11T18:30:00Z'), blocks)).toBe(false)
  })

  test('found before the first lost day does not match (Kolkata midnight edge)', () => {
    // 8 Nov 11:59 pm in Kolkata is still before 9 Nov.
    expect(isWithinLostWindow('2026-11-08T18:29:59Z', '2026-11-09', '2026-11-09')).toBe(false)
    expect(isWithinLostWindow('2026-11-08T18:30:00Z', '2026-11-09', '2026-11-09')).toBe(true)
  })

  test('nearBlockIds includes the block itself', () => {
    expect([...nearBlockIds('bh1', blocks)]).toEqual(['bh1'])
    expect(nearBlockIds('b34', blocks)).toEqual(new Set(['b34', 'b33', 'lib']))
  })
})

describe('L2: at most 3 open lost reports', () => {
  test('a 4th open report is refused', () => {
    expect(MAX_OPEN_LOST_REPORTS).toBe(3)
    expect(canSaveLostReport(0)).toBe(true)
    expect(canSaveLostReport(2)).toBe(true)
    expect(canSaveLostReport(3)).toBe(false)
    expect(canSaveLostReport(4)).toBe(false)
  })
})

describe('L1: blocks and days', () => {
  test('1-3 blocks; a 4th pick is ignored', () => {
    expect(toggleBlock([], 'a')).toEqual(['a'])
    expect(toggleBlock(['a', 'b', 'c'], 'd')).toEqual(['a', 'b', 'c'])
    expect(toggleBlock(['a', 'b', 'c'], 'b')).toEqual(['a', 'c'])
  })

  test('days go back at most 14 days and never into the future', () => {
    expect(lostDayBounds(now)).toEqual({ min: '2026-10-28', max: '2026-11-11' })
    expect(lostRangeProblem('2026-10-28', '2026-11-11', now)).toBeNull()
    expect(lostRangeProblem('2026-10-27', '2026-11-01', now)).toBe('Pick days in the last 14 days.')
    expect(lostRangeProblem('2026-11-10', '2026-11-12', now)).toBe('Pick days that have already happened.')
    expect(lostRangeProblem('2026-11-10', '2026-11-09', now)).toBe('The first day should come before the last.')
    expect(lostRangeProblem('2026-02-30', '2026-11-09', now)).toBe('Say roughly when you lost it.')
  })

  test('an edited report counts 14 days back from the day it was made', () => {
    const made = new Date('2026-11-05T10:00:00Z')
    expect(lostRangeProblem('2026-10-22', '2026-11-05', now, made)).toBeNull()
    expect(lostRangeProblem('2026-10-21', '2026-11-05', now, made)).toBe('Pick days in the last 14 days.')
    // Still at most 15 days in all (the table's constraint).
    expect(lostRangeProblem('2026-10-22', '2026-11-11', now, made)).toBe('Pick 15 days or fewer.')
  })

  test('quick choices', () => {
    expect(lostRangeFor('today', now)).toEqual({ from: '2026-11-11', to: '2026-11-11' })
    expect(lostRangeFor('yesterday', now)).toEqual({ from: '2026-11-10', to: '2026-11-10' })
    expect(lostRangeFor('week', now)).toEqual({ from: '2026-11-05', to: '2026-11-11' })
  })

  test('lostInputProblem checks everything in order', () => {
    const ok = { categoryId: bottle, blockIds: ['b34'], from: '2026-11-10', to: '2026-11-11' }
    expect(lostInputProblem(ok, now)).toBeNull()
    expect(lostInputProblem({ ...ok, categoryId: null }, now)).toBe('Pick what you lost.')
    expect(lostInputProblem({ ...ok, blockIds: [] }, now)).toBe('Pick where you lost it.')
    expect(lostInputProblem({ ...ok, blockIds: ['a', 'b', 'c', 'd'] }, now)).toBe('Pick up to 3 blocks.')
  })

  test('day keys are Kolkata days', () => {
    expect(kolkataDayKey('2026-11-10T18:29:59Z')).toBe('2026-11-10')
    expect(kolkataDayKey('2026-11-10T18:30:00Z')).toBe('2026-11-11')
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(isDayKey('2026-11-11')).toBe(true)
    expect(isDayKey('2026-11-31')).toBe(false)
    expect(isDayKey('11/11/2026')).toBe(false)
  })
})

describe('L7 and D4', () => {
  test('reports expire after 30 days', () => {
    expect(lostReportExpiresAt(now).toISOString()).toBe('2026-12-11T10:00:00.000Z')
  })

  test('results posted 8 or more days ago are "older"', () => {
    expect(isOlderResult('2026-11-03T10:00:01Z', now)).toBe(false)
    expect(isOlderResult('2026-11-03T10:00:00Z', now)).toBe(true)
  })
})

describe('lost text', () => {
  const water = { slug: 'water-bottle' }
  test('live hint and F-2 line, hidden at 0', () => {
    expect(lookingHint(0, water, 'Block 33')).toBeNull()
    expect(lookingHint(1, water, 'Block 33')).toBe("1 person lost a bottle near Block 33 this week. They'll be told first.")
    expect(lookingHint(2, { slug: 'earphones' }, 'Block 34')).toBe("2 people lost earphones near Block 34 this week. They'll be told first.")
    expect(toldLine(0, water)).toBeNull()
    expect(toldLine(1, water)).toBe("We've told 1 person who lost a bottle near here.")
    expect(toldLine(3, { slug: 'other' })).toBe("We've told 3 people who lost something near here.")
  })

  test('saved line', () => {
    expect(savedLine(water, ['Block 34'])).toBe("Saved. We'll tell you if a water bottle is posted near Block 34.")
    expect(savedLine({ slug: 'earphones' }, ['Block 34', 'Block 33'])).toBe(
      "Saved. We'll tell you if earphones are posted near Block 34 or Block 33.",
    )
    expect(blockList(['A', 'B', 'C'])).toBe('A, B or C')
    expect(olderTag(12)).toBe('Posted 12 days ago, may have moved')
  })

  test('day labels for "Looking for" and Me', () => {
    expect(lostDaysLabel('2026-11-11', '2026-11-11', now)).toBe('Today')
    expect(lostDaysLabel('2026-11-10', '2026-11-10', now)).toBe('Yesterday')
    expect(lostDaysLabel('2026-11-09', '2026-11-09', now)).toBe('Mon')
    expect(lostDaysLabel('2026-11-01', '2026-11-01', now)).toBe('1 Nov')
    expect(lostDaysLabel('2026-11-09', '2026-11-11', now)).toBe('Mon–Wed')
    expect(formatDayRange('2026-11-09', '2026-11-09')).toBe('9 Nov')
    expect(formatDayRange('2026-11-09', '2026-11-11')).toBe('9–11 Nov')
    expect(formatDayRange('2026-10-30', '2026-11-02')).toBe('30 Oct–2 Nov')
  })
})
