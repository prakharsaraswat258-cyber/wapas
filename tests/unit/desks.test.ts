import { expect, test } from 'vitest'
import { desksForBlock, nearestDesk } from '@/lib/desks'

const blocks = [
  { id: 'b33', slug: 'block-33', name: 'Block 33', neighbour_slugs: ['block-32', 'block-34'] },
  { id: 'b32', slug: 'block-32', name: 'Block 32', neighbour_slugs: ['block-33'] },
  { id: 'b34', slug: 'block-34', name: 'Block 34', neighbour_slugs: ['block-33'] },
  { id: 'bh1', slug: 'bh-1', name: 'Hostel BH-1', neighbour_slugs: [] },
]
const desks = [
  { id: 'd34', block_id: 'b34', name: 'Block 34 security post' },
  { id: 'd32', block_id: 'b32', name: 'Block 32 front counter' },
]

test("a block with a desk returns its own desks", () => {
  expect(desksForBlock(blocks[2], blocks, desks)).toEqual({ kind: 'here', desks: [desks[0]] })
})

test('a block without a desk points to the first neighbour that has one', () => {
  expect(desksForBlock(blocks[0], blocks, desks)).toEqual({ kind: 'nearest', block: blocks[1], desks: [desks[1]] })
})

test('no desk here or next door says none', () => {
  expect(desksForBlock(blocks[3], blocks, desks)).toEqual({ kind: 'none' })
})

test('nearestDesk names one desk, filtered by kind for the valuable nudge (rule PO3)', () => {
  const typed = [
    { ...desks[0], kind: 'security' },
    { ...desks[1], kind: 'block_counter' },
  ]
  expect(nearestDesk(blocks[0], blocks, typed)?.id).toBe('d32')
  // Block 33 has no desk; its neighbours are Block 32 (counter only) then Block 34 (security).
  expect(nearestDesk(blocks[0], blocks, typed, 'security')?.id).toBe('d34')
  expect(nearestDesk(blocks[1], blocks, [typed[0]], 'security')).toBeNull()
  expect(nearestDesk(blocks[2], blocks, typed, 'security')?.id).toBe('d34')
  expect(nearestDesk(blocks[3], blocks, typed)).toBeNull()
})
