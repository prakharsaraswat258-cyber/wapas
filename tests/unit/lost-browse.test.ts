import { describe, expect, it } from 'vitest'
import { browseLost, countLine, placeIds } from '@/lib/lost/browse'

const blocks = [
  { id: 'b32', slug: 'block-32', neighbour_slugs: ['block-33'] },
  { id: 'b33', slug: 'block-33', neighbour_slugs: [] },
  { id: 'b50', slug: 'block-50', neighbour_slugs: [] },
  { id: 'else', slug: 'somewhere-else', neighbour_slugs: [] },
]
const post = (id: string, category_id: string, block_id: string) => ({ id, category_id, block_id })
const posts = [
  post('bottle-32', 'bottle', 'b32'),
  post('bottle-33', 'bottle', 'b33'),
  post('bottle-50', 'bottle', 'b50'),
  post('other-32', 'other', 'b32'),
  post('other-50', 'other', 'b50'),
  post('bottle-else', 'bottle', 'else'),
  post('phone-32', 'phone', 'b32'),
]
const ids = (list: { id: string }[]) => list.map((p) => p.id)
const base = { otherCategoryId: 'other', somewhereElseId: 'else' }

describe('browseLost', () => {
  it('shows everything when nothing is picked', () => {
    const r = browseLost(posts, { ...base, categoryId: null, near: null })
    expect(r.main).toHaveLength(posts.length)
    expect(r.alsoCheck).toEqual([])
  })

  it('picks the kind of item anywhere, and adds "Something else" items to check', () => {
    const r = browseLost(posts, { ...base, categoryId: 'bottle', near: null })
    expect(ids(r.main)).toEqual(['bottle-32', 'bottle-33', 'bottle-50', 'bottle-else'])
    expect(ids(r.alsoCheck)).toEqual(['other-32', 'other-50'])
  })

  it('counts the blocks next to the place picked, and adds unplaced items to check', () => {
    const r = browseLost(posts, { ...base, categoryId: 'bottle', near: placeIds('b32', blocks) })
    expect(ids(r.main)).toEqual(['bottle-32', 'bottle-33'])
    expect(ids(r.alsoCheck)).toEqual(['other-32', 'bottle-else'])
  })

  it('never repeats an item in both lists', () => {
    const r = browseLost(posts, { ...base, categoryId: 'other', near: placeIds('b32', blocks) })
    expect(ids(r.main)).toEqual(['other-32'])
    expect(ids(r.alsoCheck)).toEqual([])
  })

  it('a place on its own shows every kind of item there', () => {
    const r = browseLost(posts, { ...base, categoryId: null, near: placeIds('b50', blocks) })
    expect(ids(r.main)).toEqual(['bottle-50', 'other-50'])
    expect(ids(r.alsoCheck)).toEqual(['bottle-else'])
  })
})

describe('countLine', () => {
  it('says plainly how many', () => {
    expect(countLine(0)).toBe('Nothing handed in yet')
    expect(countLine(1)).toBe('1 found item')
    expect(countLine(5)).toBe('5 found items')
  })
})
