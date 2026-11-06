import { describe, expect, test } from 'vitest'
import { pageState, shareDescription, shareTitle, statusLine, whatsappShareUrl } from '@/lib/found/present'

const now = new Date('2026-11-04T10:00:00Z')
const block = { name: 'Block 34' }
const open = { status: 'with_finder', closes_at: '2026-12-01T00:00:00Z', found_at: '2026-11-04T08:00:00Z', id_initial: null }

describe('statusLine', () => {
  test('at a listed desk names the desk', () => {
    expect(statusLine({ status: 'at_desk' }, block, { name: 'Block 34 security post' })).toBe('At Block 34 security post')
  })

  test('at a desk that is no longer listed names only the block', () => {
    expect(statusLine({ status: 'at_desk' }, block, null)).toBe('At a desk in Block 34')
  })

  test('with the finder and left where found', () => {
    expect(statusLine({ status: 'with_finder' }, block, null)).toBe('With the finder')
    expect(statusLine({ status: 'left_in_place' }, block, null)).toBe('Left where found')
  })
})

describe('pageState', () => {
  test('follows the status table', () => {
    expect(pageState(open, now)).toBe('open')
    expect(pageState({ ...open, status: 'claimed' }, now)).toBe('claimed')
    expect(pageState({ ...open, status: 'returned' }, now)).toBe('returned')
    expect(pageState({ ...open, status: 'returned_unconfirmed' }, now)).toBe('closed')
    expect(pageState({ ...open, status: 'unclaimed_closed' }, now)).toBe('closed')
  })

  test('an open status past closes_at is closed', () => {
    expect(pageState({ ...open, closes_at: '2026-11-04T09:00:00Z' }, now)).toBe('closed')
  })
})

describe('share text', () => {
  test('title names category and block', () => {
    expect(shareTitle({ name: 'Water bottle' }, block)).toBe('Water bottle found in Block 34')
  })

  test('recent posts say how long ago', () => {
    expect(shareDescription(open, 'water-bottle', now)).toBe('Found 2 hours ago. Is it yours? Check on Wapas.')
  })

  test('older posts give the date', () => {
    expect(shareDescription({ ...open, found_at: '2026-11-02T08:00:00Z' }, 'water-bottle', now)).toBe(
      'Found on 2 Nov. Is it yours? Check on Wapas.',
    )
  })

  test('ID cards add the name initial', () => {
    expect(shareDescription({ ...open, id_initial: 'P' }, 'id-card', now)).toBe(
      'Found 2 hours ago. Name starts with P. Is it yours? Check on Wapas.',
    )
  })

  test('WhatsApp link carries title and URL', () => {
    expect(whatsappShareUrl('Water bottle found in Block 34', 'https://wapas.test/item/abcd2345')).toBe(
      'https://wa.me/?text=Water%20bottle%20found%20in%20Block%2034%20https%3A%2F%2Fwapas.test%2Fitem%2Fabcd2345',
    )
  })
})

test("the finder's own status line", async () => {
  const { myStatusLine } = await import("@/lib/found/present");
  expect(myStatusLine("with_finder", null)).toBe("With you");
  expect(myStatusLine("at_desk", "Block 34 security post")).toBe("At Block 34 security post");
  expect(myStatusLine("left_in_place", null)).toBe("Left where found");
  expect(myStatusLine("unclaimed_closed", null)).toBe("Closed");
})
