import { describe, expect, test, vi } from 'vitest'
import type { Email, FounderAlertRow } from '@/lib/alerts/digest'
import { runTick, type SendResult, type TickAlert, type TickDeps, type TickUser } from '@/lib/alerts/tick'

const NOW = new Date('2026-11-07T10:00:00Z')
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString()

let nextId = 0
function alert(userId: string, over: Partial<TickAlert> = {}): TickAlert {
  nextId += 1
  return {
    id: `a${nextId}`,
    user_id: userId,
    type: 'claim_received',
    title: 'Someone claimed your bottle',
    body: 'Riya answered your question. See if it matches.',
    link: '/me/found/abc23456',
    created_at: minutesAgo(60),
    pushed_at: null,
    emailed_at: null,
    read_at: null,
    ...over,
  }
}

const user = (id: string, over: Partial<TickUser> = {}): TickUser => ({
  id,
  firstName: 'Asha',
  email: `${id}@example.test`,
  emailOn: true,
  pushOn: false,
  ...over,
})

function world(input: {
  alerts?: TickAlert[]
  users?: TickUser[]
  founder?: FounderAlertRow[]
  paused?: string | null
  send?: (e: Email) => SendResult
}) {
  const alerts = input.alerts ?? []
  const founder = (input.founder ?? []).map((f) => ({ ...f, emailed_at: null as string | null }))
  const sent: Email[] = []
  let pause: Date | string | null = input.paused ?? null
  const deps: TickDeps = {
    site: 'https://wapas.example',
    founderEmail: 'founder@example.test',
    // Phase 10's time limits have their own tests (time-limits.test.ts).
    loadTimeRows: async () => ({ posts: [], claims: [], approvals: [], returns: [], lostReports: [] }),
    applyTimeAction: async () => false,
    pushPending: vi.fn(async () => 0),
    getEmailPause: async () => pause,
    setEmailPause: async (until) => {
      pause = until
    },
    listUnemailedAlerts: async () => alerts.filter((a) => !a.emailed_at && !a.read_at),
    listUsers: async (ids) => (input.users ?? []).filter((u) => ids.includes(u.id)),
    listFounderAlerts: async () => founder.filter((f) => !f.emailed_at),
    claimAlerts: async (ids, at) => {
      const free = alerts.filter((a) => ids.includes(a.id) && !a.emailed_at)
      free.forEach((a) => (a.emailed_at = at.toISOString()))
      return free.map((a) => a.id)
    },
    releaseAlerts: async (ids) => {
      alerts.filter((a) => ids.includes(a.id)).forEach((a) => (a.emailed_at = null))
    },
    claimFounderAlerts: async (ids, at) => {
      const free = founder.filter((f) => ids.includes(f.id) && !f.emailed_at)
      free.forEach((f) => (f.emailed_at = at.toISOString()))
      return free.map((f) => f.id)
    },
    releaseFounderAlerts: async (ids) => {
      founder.filter((f) => ids.includes(f.id)).forEach((f) => (f.emailed_at = null))
    },
    sendEmail: async (email) => {
      const result = input.send?.(email) ?? { ok: true as const }
      if (result.ok) sent.push(email)
      return result
    },
  }
  return { deps, sent, alerts, founder, pause: () => pause }
}

describe('runTick: when an alert is emailed', () => {
  test('push on: unread 31 minutes after the push is emailed', async () => {
    const w = world({ alerts: [alert('u1', { pushed_at: minutesAgo(31) })], users: [user('u1', { pushOn: true })] })
    const report = await runTick(NOW, w.deps)
    expect(w.sent).toHaveLength(1)
    expect(report).toMatchObject({ emails: 1, alertsEmailed: 1 })
    expect(w.alerts[0].emailed_at).toBe(NOW.toISOString())
  })

  test('push on: unread 29 minutes after the push is not emailed yet', async () => {
    const w = world({ alerts: [alert('u1', { pushed_at: minutesAgo(29) })], users: [user('u1', { pushOn: true })] })
    await runTick(NOW, w.deps)
    expect(w.sent).toHaveLength(0)
    expect(w.alerts[0].emailed_at).toBeNull()
  })

  test('push on but the push never got through: emailed 30 minutes after the alert was made', async () => {
    const late = world({ alerts: [alert('u1', { created_at: minutesAgo(31) })], users: [user('u1', { pushOn: true })] })
    await runTick(NOW, late.deps)
    expect(late.sent).toHaveLength(1)
    const early = world({ alerts: [alert('u1', { created_at: minutesAgo(29) })], users: [user('u1', { pushOn: true })] })
    await runTick(NOW, early.deps)
    expect(early.sent).toHaveLength(0)
  })

  test('push off: sent on the very next tick', async () => {
    const w = world({ alerts: [alert('u1', { created_at: minutesAgo(1) })], users: [user('u1')] })
    await runTick(NOW, w.deps)
    expect(w.sent).toHaveLength(1)
  })

  test('never twice', async () => {
    const w = world({ alerts: [alert('u1')], users: [user('u1')] })
    await runTick(NOW, w.deps)
    await runTick(new Date(NOW.getTime() + 5 * 60_000), w.deps)
    expect(w.sent).toHaveLength(1)
  })

  test('two ticks at once send it once', async () => {
    const w = world({ alerts: [alert('u1')], users: [user('u1')] })
    await Promise.all([runTick(NOW, w.deps), runTick(NOW, w.deps)])
    expect(w.sent).toHaveLength(1)
  })

  test('one digest per person, newest first', async () => {
    const w = world({
      alerts: [
        alert('u1', { title: 'Older', created_at: minutesAgo(50) }),
        alert('u1', { title: 'Newer', created_at: minutesAgo(10) }),
        alert('u2', { title: 'Theirs' }),
      ],
      users: [user('u1'), user('u2')],
    })
    const report = await runTick(NOW, w.deps)
    expect(w.sent.map((e) => e.to).sort()).toEqual(['u1@example.test', 'u2@example.test'])
    expect(report).toMatchObject({ emails: 2, alertsEmailed: 3 })
    const digest = w.sent.find((e) => e.to === 'u1@example.test')!
    expect(digest.subject).toBe('2 updates on Wapas')
    expect(digest.text.indexOf('Newer')).toBeLessThan(digest.text.indexOf('Older'))
  })

  test('nothing when email is off', async () => {
    const w = world({ alerts: [alert('u1')], users: [user('u1', { emailOn: false })] })
    await runTick(NOW, w.deps)
    expect(w.sent).toHaveLength(0)
    expect(w.alerts[0].emailed_at).toBeNull()
  })

  test('nothing for an alert already read', async () => {
    const w = world({ alerts: [alert('u1', { read_at: minutesAgo(5) })], users: [user('u1')] })
    await runTick(NOW, w.deps)
    expect(w.sent).toHaveLength(0)
  })

  test('the email links to the alert', async () => {
    const w = world({ alerts: [alert('u1')], users: [user('u1')] })
    await runTick(NOW, w.deps)
    expect(w.sent[0].text).toContain('https://wapas.example/me/found/abc23456')
    expect(w.sent[0].html).toContain('https://wapas.example/me/found/abc23456')
  })

  test('pushes before emailing', async () => {
    const w = world({})
    await runTick(NOW, w.deps)
    expect(w.deps.pushPending).toHaveBeenCalledWith(NOW)
  })

  test('a failed push step still lets email run', async () => {
    const w = world({ alerts: [alert('u1')], users: [user('u1')] })
    w.deps.pushPending = async () => {
      throw new Error('push service down')
    }
    await runTick(NOW, w.deps)
    expect(w.sent).toHaveLength(1)
  })
})

describe('runTick: when sending fails', () => {
  test('the daily cap stops all email until the next Kolkata day', async () => {
    const w = world({
      alerts: [alert('u1'), alert('u2')],
      users: [user('u1'), user('u2')],
      send: () => ({ ok: false, kind: 'quota', detail: '550 5.4.5 Daily user sending limit exceeded' }),
    })
    const report = await runTick(NOW, w.deps)
    expect(report.paused).toBe(true)
    expect(w.pause()).toEqual(new Date('2026-11-07T18:30:00Z'))
    // Not marked as emailed, so it goes out once the pause ends.
    expect(w.alerts.every((a) => a.emailed_at === null)).toBe(true)
  })

  test('while paused nothing is emailed, but pushes still go', async () => {
    const w = world({ alerts: [alert('u1')], users: [user('u1')], paused: '2026-11-07T18:30:00Z' })
    const report = await runTick(NOW, w.deps)
    expect(report.paused).toBe(true)
    expect(w.sent).toHaveLength(0)
    expect(w.deps.pushPending).toHaveBeenCalled()
  })

  test('sends again once the pause is over', async () => {
    const w = world({ alerts: [alert('u1')], users: [user('u1')], paused: '2026-11-07T09:59:00Z' })
    await runTick(NOW, w.deps)
    expect(w.sent).toHaveLength(1)
  })

  test('a passing failure is retried on the next tick', async () => {
    let fail = true
    const w = world({
      alerts: [alert('u1')],
      users: [user('u1')],
      send: () => (fail ? { ok: false, kind: 'transient', detail: 'timeout' } : { ok: true }),
    })
    await runTick(NOW, w.deps)
    expect(w.alerts[0].emailed_at).toBeNull()
    fail = false
    await runTick(NOW, w.deps)
    expect(w.sent).toHaveLength(1)
  })

  test('a login failure keeps every alert for the next tick and stops sending', async () => {
    let tries = 0
    const w = world({
      alerts: [alert('u1'), alert('u2')],
      users: [user('u1'), user('u2')],
      send: () => {
        tries += 1
        return { ok: false, kind: 'config', detail: '535 5.7.8 Username and Password not accepted' }
      },
    })
    await runTick(NOW, w.deps)
    expect(tries).toBe(1)
    expect(w.alerts.every((a) => a.emailed_at === null)).toBe(true)
    // Not a daily-cap pause: the next tick tries again.
    expect(w.pause()).toBeNull()
  })

  test('a refused address is not retried', async () => {
    let tries = 0
    const w = world({
      alerts: [alert('u1')],
      users: [user('u1')],
      send: () => {
        tries += 1
        return { ok: false, kind: 'permanent', detail: '550 no such user' }
      },
    })
    await runTick(NOW, w.deps)
    await runTick(NOW, w.deps)
    expect(tries).toBe(1)
  })
})

describe('runTick: founder alerts', () => {
  const dispute: FounderAlertRow = { id: 'f1', kind: 'return_disputed', found_post_id: 'p1', meta: { claim_id: 'c1' }, created_at: minutesAgo(2) }
  const limit: FounderAlertRow = { id: 'f2', kind: 'claim_limit_reached', found_post_id: 'p2', meta: {}, created_at: minutesAgo(1) }

  test('always emailed to the founder, one digest, once', async () => {
    const w = world({ founder: [dispute, limit] })
    const report = await runTick(NOW, w.deps)
    await runTick(NOW, w.deps)
    expect(w.sent).toHaveLength(1)
    expect(w.sent[0].to).toBe('founder@example.test')
    expect(w.sent[0].subject).toBe('Wapas: 2 things to sort out')
    expect(w.sent[0].text).toContain('disputed')
    expect(w.sent[0].text).toContain('claim limit')
    expect(report.founderAlertsEmailed).toBe(2)
  })

  test('without a founder address the rows wait', async () => {
    const w = world({ founder: [dispute] })
    w.deps.founderEmail = null
    await runTick(NOW, w.deps)
    expect(w.sent).toHaveLength(0)
    expect(w.founder[0].emailed_at).toBeNull()
  })
})
