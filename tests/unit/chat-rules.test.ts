import { describe, expect, test } from 'vitest'
import {
  MESSAGE_MAX,
  canSend,
  cleanBody,
  hasUnreadFromOther,
  isChatOpen,
  looksLikePhoneNumber,
  mergeMessages,
  messageFromBroadcast,
  nextMeetTime,
  quickReplies,
  seenMessageId,
  type ChatMessage,
} from '@/lib/chat/rules'
import { formatClock, messageTime } from '@/lib/format/time'

// Kolkata is UTC+5:30: 08:30 UTC is 2:00 pm in Kolkata.
const at = (kolkata: string) => new Date(`${kolkata}+05:30`)

describe('sending', () => {
  test('trims spaces and blank lines, keeps lines inside', () => {
    expect(cleanBody('  \n hi there\nsee you \n\n')).toBe('hi there\nsee you')
  })

  test('drops control characters the database refuses, keeps tabs and lines', () => {
    expect(cleanBody('page\fbreak\u0007 and\ttab\nline')).toBe('pagebreak and\ttab\nline')
    expect(canSend('\u000b\u000c')).toBe(false)
  })

  test('1 to 500 characters after trimming', () => {
    expect(canSend('   ')).toBe(false)
    expect(canSend('ok')).toBe(true)
    expect(canSend('x'.repeat(MESSAGE_MAX))).toBe(true)
    expect(canSend('x'.repeat(MESSAGE_MAX + 1))).toBe(false)
    expect(canSend(` ${'x'.repeat(MESSAGE_MAX)} `)).toBe(true)
  })
})

describe('phone number tip', () => {
  test('10 or more digits, with or without spaces and dashes', () => {
    expect(looksLikePhoneNumber('call me 9876543210')).toBe(true)
    expect(looksLikePhoneNumber('+91 98765 43210')).toBe(true)
    expect(looksLikePhoneNumber('98765-43210')).toBe(true)
    expect(looksLikePhoneNumber('(987) 654-3210')).toBe(true)
  })

  test('times, rooms and short numbers do not count', () => {
    expect(looksLikePhoneNumber('Block 34 ground floor, 2pm?')).toBe(false)
    expect(looksLikePhoneNumber('Room 302 at 10:30')).toBe(false)
    expect(looksLikePhoneNumber('987654321')).toBe(false)
  })
})

describe('when the chat is open', () => {
  test('only while the claim is approved and the post is not hidden', () => {
    expect(isChatOpen('approved', 'claimed')).toBe(true)
    expect(isChatOpen('approved', 'hidden')).toBe(false)
    for (const status of ['pending', 'withdrawn', 'lapsed', 'rejected', 'declined']) {
      expect(isChatOpen(status, 'claimed')).toBe(false)
    }
  })
})

describe('quick replies', () => {
  test('the next round hour at least 30 minutes away, in Kolkata', () => {
    expect(nextMeetTime(at('2026-11-06T13:10:00'))).toBe('2pm')
    expect(nextMeetTime(at('2026-11-06T13:30:00'))).toBe('2pm')
    expect(nextMeetTime(at('2026-11-06T13:31:00'))).toBe('3pm')
    expect(nextMeetTime(at('2026-11-06T11:00:00'))).toBe('12pm')
  })

  test('daytime only: early mornings suggest 10am, evenings tomorrow', () => {
    expect(nextMeetTime(at('2026-11-06T06:00:00'))).toBe('10am')
    expect(nextMeetTime(at('2026-11-06T08:20:00'))).toBe('9am')
    expect(nextMeetTime(at('2026-11-06T17:30:00'))).toBe('6pm')
    expect(nextMeetTime(at('2026-11-06T17:45:00'))).toBe('tomorrow 10am')
    expect(nextMeetTime(at('2026-11-06T23:50:00'))).toBe('tomorrow 10am')
  })

  test('block, class and the nearest desk', () => {
    expect(quickReplies({ blockName: 'Block 34', deskName: 'Block 34 security post', now: at('2026-11-06T13:10:00') })).toEqual([
      'Block 34 ground floor, 2pm?',
      'I can come after my next class.',
      'Can we meet at Block 34 security post?',
    ])
    expect(quickReplies({ blockName: 'Block 34', deskName: null, now: at('2026-11-06T13:10:00') })).toHaveLength(2)
  })
})

const msg = (id: string, sender: string, created: string, read: string | null = null): ChatMessage => ({
  id,
  sender_id: sender,
  body: id,
  created_at: created,
  read_at: read,
})

describe('messages', () => {
  test('merge by id, oldest first', () => {
    const a = msg('a', 'me', '2026-11-06T08:00:00+00:00')
    const b = msg('b', 'them', '2026-11-06T08:01:00+00:00')
    const merged = mergeMessages([b], [a, { ...b, read_at: '2026-11-06T08:02:00+00:00' }])
    expect(merged.map((m) => m.id)).toEqual(['a', 'b'])
    expect(merged[1].read_at).toBe('2026-11-06T08:02:00+00:00')
  })

  test('reads a row from a broadcast payload, ignores anything else', () => {
    const record = msg('a', 'me', '2026-11-06T08:00:00+00:00')
    expect(messageFromBroadcast({ operation: 'INSERT', record: { ...record, claim_id: 'c' } })).toEqual(record)
    expect(messageFromBroadcast({ record: { id: 1 } })).toBeNull()
    expect(messageFromBroadcast(null)).toBeNull()
  })

  test('"Seen" only under my last message once read', () => {
    const mineRead = msg('a', 'me', '2026-11-06T08:00:00+00:00', '2026-11-06T08:05:00+00:00')
    expect(seenMessageId([mineRead], 'me')).toBe('a')
    expect(seenMessageId([mineRead, msg('b', 'them', '2026-11-06T08:06:00+00:00')], 'me')).toBeNull()
    expect(seenMessageId([msg('c', 'me', '2026-11-06T08:00:00+00:00')], 'me')).toBeNull()
    expect(seenMessageId([], 'me')).toBeNull()
  })

  test('unread means the other side sent it and I have not read it', () => {
    expect(hasUnreadFromOther([msg('a', 'me', 'x')], 'me')).toBe(false)
    expect(hasUnreadFromOther([msg('b', 'them', 'x')], 'me')).toBe(true)
    expect(hasUnreadFromOther([msg('b', 'them', 'x', 'y')], 'me')).toBe(false)
  })
})

describe('message times', () => {
  test('clock time in Kolkata', () => {
    expect(formatClock(new Date('2026-11-06T08:35:00Z'))).toBe('2:05 pm')
    expect(formatClock(new Date('2026-11-05T18:40:00Z'))).toBe('12:10 am')
    expect(formatClock(new Date('2026-11-06T06:30:00Z'))).toBe('12:00 pm')
  })

  test('today shows the time, earlier days add the date', () => {
    const now = new Date('2026-11-06T10:00:00Z')
    expect(messageTime('2026-11-06T08:35:00Z', now)).toBe('2:05 pm')
    // 23:00 UTC on 5 Nov is 4:30 am on 6 Nov in Kolkata: still today.
    expect(messageTime('2026-11-05T23:00:00Z', now)).toBe('4:30 am')
    expect(messageTime('2026-11-05T08:35:00Z', now)).toBe('5 Nov, 2:05 pm')
  })
})
