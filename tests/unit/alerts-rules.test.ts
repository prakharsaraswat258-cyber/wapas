import { describe, expect, test } from 'vitest'
import { absoluteLink, digestEmail, escapeHtml, FOOTER_LINE, pushPayload } from '@/lib/alerts/digest'
import { classifySendError } from '@/lib/alerts/email-errors'
import { alertsState, isIos, type BrowserFacts } from '@/lib/alerts/platform'
import { isEmailDue, isEmailPaused, nextKolkataMidnight } from '@/lib/rules/time'

const NOW = new Date('2026-11-07T10:00:00Z')
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString()

describe('isEmailDue', () => {
  const base = { created_at: minutesAgo(45), pushed_at: null, emailed_at: null, read_at: null }

  test('exactly 30 minutes is not yet "more than 30"', () => {
    expect(isEmailDue({ ...base, pushed_at: minutesAgo(30) }, true, NOW)).toBe(false)
  })
  test('counts from the push, not from when the alert was made', () => {
    expect(isEmailDue({ ...base, pushed_at: minutesAgo(10) }, true, NOW)).toBe(false)
  })
  test('never for one read or already emailed', () => {
    expect(isEmailDue({ ...base, read_at: minutesAgo(1) }, false, NOW)).toBe(false)
    expect(isEmailDue({ ...base, emailed_at: minutesAgo(1) }, false, NOW)).toBe(false)
  })
})

describe('nextKolkataMidnight', () => {
  test('is the next midnight in Kolkata, as UTC', () => {
    expect(nextKolkataMidnight(new Date('2026-11-07T10:00:00Z')).toISOString()).toBe('2026-11-07T18:30:00.000Z')
  })
  test('just after Kolkata midnight it is the following one', () => {
    expect(nextKolkataMidnight(new Date('2026-11-07T18:31:00Z')).toISOString()).toBe('2026-11-08T18:30:00.000Z')
  })
})

test('isEmailPaused', () => {
  expect(isEmailPaused(null, NOW)).toBe(false)
  expect(isEmailPaused('2026-11-07T10:01:00Z', NOW)).toBe(true)
  expect(isEmailPaused('2026-11-07T09:59:00Z', NOW)).toBe(false)
})

describe('classifySendError', () => {
  test("Gmail's daily cap", () => {
    expect(classifySendError({ responseCode: 550, response: '550 5.4.5 Daily user sending limit exceeded' }).kind).toBe('quota')
  })
  test('a wrong or revoked App Password is our config, not the address', () => {
    expect(classifySendError({ code: 'EAUTH', responseCode: 535, response: '535-5.7.8 Username and Password not accepted' }).kind).toBe('config')
    expect(classifySendError({ responseCode: 530, response: '530 5.7.0 Must issue a STARTTLS command first' }).kind).toBe('config')
  })
  test('a refused address is permanent', () => {
    expect(classifySendError({ responseCode: 550, response: '550 5.1.1 No such user' }).kind).toBe('permanent')
  })
  test('a short rate limit and a network error are transient', () => {
    expect(classifySendError({ responseCode: 421, response: '421 4.7.0 Try again later' }).kind).toBe('transient')
    expect(classifySendError({ code: 'ETIMEDOUT', message: 'Connection timeout' }).kind).toBe('transient')
    expect(classifySendError(undefined).kind).toBe('transient')
  })
})

describe('digest words', () => {
  const alert = { title: 'A <b>title</b>', body: 'Body & more', link: '/chat/abc' }

  test('html is escaped, text is plain', () => {
    const email = digestEmail('a@example.test', 'Asha', [alert], 'https://wapas.example/')
    expect(email.html).toContain('A &lt;b&gt;title&lt;/b&gt;')
    expect(email.html).not.toContain('<b>title</b>')
    expect(email.text).toContain('A <b>title</b>')
    expect(email.text).toContain('https://wapas.example/chat/abc')
  })
  test('says who it is for, how to stop, and the independence line', () => {
    const email = digestEmail('a@example.test', 'Asha', [alert], 'https://wapas.example')
    expect(email.text).toContain('Hi Asha,')
    expect(email.text).toContain('https://wapas.example/me/settings')
    expect(email.text).toContain(FOOTER_LINE)
    expect(email.html).toContain('Lovely Professional University')
  })
  test('links stay on our own site', () => {
    expect(absoluteLink('https://wapas.example', '//evil.example')).toBe('https://wapas.example/')
    expect(absoluteLink('https://wapas.example', 'https://evil.example')).toBe('https://wapas.example/')
  })
  test('escapeHtml covers quotes', () => {
    expect(escapeHtml(`"'`)).toBe('&quot;&#39;')
  })
  test('a push carries the alert words and its link, and repeats share a tag', () => {
    const one = JSON.parse(pushPayload({ type: 'new_message', title: 'New message from Aman', body: 'About the bottle you found.', link: '/chat/1' }))
    expect(one).toEqual({ title: 'New message from Aman', body: 'About the bottle you found.', url: '/chat/1', tag: 'new_message:/chat/1' })
  })
})

describe('alertsState', () => {
  const ANDROID = 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile'
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'
  const facts = (over: Partial<BrowserFacts> = {}): BrowserFacts => ({
    userAgent: ANDROID,
    maxTouchPoints: 5,
    standalone: false,
    hasServiceWorker: true,
    hasPushManager: true,
    permission: 'default',
    subscribed: false,
    ...over,
  })

  test('off until asked', () => expect(alertsState(facts())).toBe('off'))
  test('on only with permission and a subscription', () => {
    expect(alertsState(facts({ permission: 'granted', subscribed: true }))).toBe('on')
    expect(alertsState(facts({ permission: 'granted' }))).toBe('off')
  })
  test('blocked', () => expect(alertsState(facts({ permission: 'denied' }))).toBe('denied'))
  test('no push in this browser', () => {
    expect(alertsState(facts({ hasPushManager: false }))).toBe('unsupported')
    expect(alertsState(facts({ permission: null }))).toBe('unsupported')
  })
  test('iPhone Safari gets the home-screen route, even without PushManager', () => {
    expect(alertsState(facts({ userAgent: IPHONE, hasPushManager: false, permission: null }))).toBe('ios-install')
  })
  test('iPhone from the home screen behaves like anything else', () => {
    expect(alertsState(facts({ userAgent: IPHONE, standalone: true }))).toBe('off')
  })
  test('an iPad calling itself a Mac is still iOS', () => {
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', 0)).toBe(false)
  })
})
