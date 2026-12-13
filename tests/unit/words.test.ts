import { describe, expect, test } from 'vitest'
import { categorySlugsForWord, matchWords, searchFilters, searchWords, shareWords } from '@/lib/found/words'
import { isLostMatch, isSameItem } from '@/lib/lost/rules'

const categories = [
  { id: 'c-bottle', slug: 'water-bottle', name: 'Water bottle' },
  { id: 'c-ear', slug: 'earphones', name: 'Earphones' },
  { id: 'c-id', slug: 'id-card', name: 'ID card' },
  { id: 'c-laptop', slug: 'laptop-charger', name: 'Laptop or charger' },
  { id: 'c-other', slug: 'other', name: 'Something else' },
]

describe('item words', () => {
  test('lower case, plural s dropped, colours and filler left out', () => {
    expect([...matchWords('Black Boat Earbuds, with blue case')].sort()).toEqual(['boat', 'earbud'])
    expect([...matchWords('Glass bottles')].sort()).toEqual(['bottle', 'glass'])
    expect(matchWords(null).size).toBe(0)
  })

  test('two texts share a telling word', () => {
    expect(shareWords('Boat earbuds', 'my black boat earbud in a case')).toBe(true)
    expect(shareWords('Black jacket', 'black umbrella')).toBe(false)
    expect(shareWords(null, 'anything')).toBe(false)
  })
})

describe('L3: the same item', () => {
  const report = { categoryId: 'c-ear', blockIds: ['b34'], lostFrom: '2026-11-09', lostTo: '2026-11-10', description: 'Boat earbuds, white' }
  const blocks = [
    { id: 'b34', slug: 'block-34', neighbour_slugs: ['block-36'] },
    { id: 'b36', slug: 'block-36', neighbour_slugs: [] },
    { id: 'b50', slug: 'block-50', neighbour_slugs: [] },
  ]

  test('same category still matches', () => {
    expect(isSameItem(report, { categoryId: 'c-ear', blockId: 'b34', foundAt: '2026-11-10T06:00:00Z' })).toBe(true)
  })

  test('another category matches when the words do', () => {
    const post = { categoryId: 'c-other', blockId: 'b36', foundAt: '2026-11-10T06:00:00Z', itemName: 'Boat earbuds' }
    expect(isLostMatch(report, post, blocks)).toBe(true)
    expect(isLostMatch(report, { ...post, itemName: 'White bottle' }, blocks)).toBe(false)
  })

  test('words never skip the place or the days', () => {
    const post = { categoryId: 'c-other', blockId: 'b50', foundAt: '2026-11-10T06:00:00Z', itemName: 'Boat earbuds' }
    expect(isLostMatch(report, post, blocks)).toBe(false)
  })
})

describe('feed search', () => {
  test('words: letters and numbers only, at most 5, filler out', () => {
    expect(searchWords('  My BLUE bottle!! ')).toEqual(['blue', 'bottle'])
    expect(searchWords('id')).toEqual(['id'])
    expect(searchWords('a,b.c(d)')).toEqual([])
    expect(searchWords('one two three four five six')).toHaveLength(5)
    expect(searchWords(undefined)).toEqual([])
  })

  test('a word points to categories by meaning or name', () => {
    expect(categorySlugsForWord('earbud', categories)).toEqual(['earphones'])
    expect(categorySlugsForWord('charger', categories)).toEqual(['laptop-charger'])
    expect(categorySlugsForWord('id', categories)).toEqual(['id-card'])
    expect(categorySlugsForWord('jacket', categories)).toEqual(['umbrella-clothing'])
    expect(categorySlugsForWord('tiffin', categories)).toEqual([])
  })

  test('one filter per word, over the words, the spot and the category', () => {
    expect(searchFilters(['bottle', 'steel'], categories)).toEqual([
      'item_name.ilike.*bottle*,room_spot.ilike.*bottle*,category_id.in.(c-bottle)',
      'item_name.ilike.*steel*,room_spot.ilike.*steel*',
    ])
  })
})
