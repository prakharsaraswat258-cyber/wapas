import { afterEach, expect, test, vi } from 'vitest'
import { clearPending, savePending, takePending } from '@/lib/auth/pending'

afterEach(() => {
  clearPending()
  vi.restoreAllMocks()
})

const pending = { id: 'claim', path: '/item/abc23456', reason: 'to send your claim', draft: { answer: 'blue strap' } }

test('a saved draft comes back once, on the same page and action', () => {
  savePending(pending, 1_000)
  expect(takePending('claim', '/item/other111', 2_000)).toBeNull()
  expect(takePending('post', '/item/abc23456', 2_000)).toBeNull()
  expect(takePending('claim', '/item/abc23456', 2_000)).toMatchObject({ draft: { answer: 'blue strap' } })
  expect(takePending('claim', '/item/abc23456', 2_000)).toBeNull()
})

test('a draft older than 30 minutes is dropped', () => {
  savePending(pending, 0)
  expect(takePending('claim', '/item/abc23456', 30 * 60 * 1000 + 1)).toBeNull()
})

test('blocked storage never throws', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('SecurityError')
  })
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('SecurityError')
  })
  expect(savePending(pending)).toBe(false)
  expect(takePending('claim', '/item/abc23456')).toBeNull()
})
