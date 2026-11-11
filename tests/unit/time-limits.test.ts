// Phase 10: every time limit at its exact boundary (a minute either side), and
// the tick applying them once only, even when run twice or two at a time.
import { describe, expect, test } from 'vitest'
import { MAX_TIME_ACTIONS, runTick, type TickDeps } from '@/lib/alerts/tick'
import {
  approvalActions,
  canAnswerStillHaveIt,
  claimActions,
  closesAtFor,
  isFinderSlowToReply,
  isInRecentFeed,
  isLostReportEnding,
  lostReportActions,
  lostReportExpiresAt,
  postActions,
  returnActions,
  timeActions,
  type TimeAction,
  type TimeApproval,
  type TimeClaim,
  type TimeLostReport,
  type TimePost,
  type TimeReturn,
  type TimeRows,
} from '@/lib/rules/time'

const NOW = new Date('2026-11-11T10:00:00Z')
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
/** An instant `span` ms before NOW. */
const ago = (span: number) => new Date(NOW.getTime() - span).toISOString()
const kinds = (actions: TimeAction[]) => actions.map((a) => a.kind)

function post(age: number, over: Partial<TimePost> = {}): TimePost {
  const createdAt = new Date(NOW.getTime() - age)
  const status = over.status ?? 'with_finder'
  return {
    id: 'p1',
    status,
    finder_id: 'finder',
    created_at: createdAt.toISOString(),
    closes_at: closesAtFor(createdAt, status).toISOString(),
    nudged_day7_at: null,
    nudged_day30_at: null,
    ...over,
  }
}

function claim(waited: number, over: Partial<TimeClaim> = {}): TimeClaim {
  return {
    id: 'c1',
    found_post_id: 'p1',
    status: 'pending',
    created_at: ago(waited),
    follow_up_answered_at: null,
    reminded_24h_at: null,
    reminded_72h_at: null,
    post_status: 'with_finder',
    post_has_finder: true,
    ...over,
  }
}

const approval = (age: number, over: Partial<TimeApproval> = {}): TimeApproval => ({
  id: 'c1',
  approved_at: ago(age),
  collect_reminded_at: null,
  post_status: 'claimed',
  has_return: false,
  ...over,
})

const ret = (age: number, over: Partial<TimeReturn> = {}): TimeReturn => ({
  id: 'r1',
  marked_at: ago(age),
  owner_confirmed_at: null,
  disputed: false,
  removed_at: null,
  post_status: 'claimed',
  ...over,
})

function report(age: number, over: Partial<TimeLostReport> = {}): TimeLostReport {
  return {
    id: 'l1',
    status: 'open',
    expires_at: lostReportExpiresAt(new Date(NOW.getTime() - age)).toISOString(),
    reminded_at: null,
    ...over,
  }
}

describe('E1: found posts in the feed, nudged on day 7 and 30, closed on day 60', () => {
  test('the recent feed is 7 days, or longer with "Keep it 7 more days"', () => {
    const old = { status: 'with_finder', created_at: ago(10 * DAY), closes_at: '2027-01-01T00:00:00Z' }
    expect(isInRecentFeed(old, NOW)).toBe(false)
    expect(isInRecentFeed({ ...old, feed_until: new Date(NOW.getTime() + MIN).toISOString() }, NOW)).toBe(true)
    expect(isInRecentFeed({ ...old, feed_until: ago(MIN) }, NOW)).toBe(false)
    expect(isInRecentFeed({ ...old, feed_until: null }, NOW)).toBe(false)
  })

  test('day 7: "Still have it?" at 7 days, not a minute before', () => {
    expect(postActions(post(7 * DAY - MIN), NOW)).toEqual([])
    expect(kinds(postActions(post(7 * DAY + MIN), NOW))).toEqual(['post_nudge_day7'])
    expect(postActions(post(7 * DAY + MIN, { nudged_day7_at: ago(MIN) }), NOW)).toEqual([])
  })

  test('day 30: one more nudge at 30 days, not a minute before', () => {
    const nudged = { nudged_day7_at: ago(23 * DAY) }
    expect(postActions(post(30 * DAY - MIN, nudged), NOW)).toEqual([])
    expect(kinds(postActions(post(30 * DAY + MIN, nudged), NOW))).toEqual(['post_nudge_day30'])
    expect(postActions(post(30 * DAY + MIN, { ...nudged, nudged_day30_at: ago(MIN) }), NOW)).toEqual([])
  })

  test('a missed day-7 nudge is not sent on day 30 as well', () => {
    expect(kinds(postActions(post(31 * DAY), NOW))).toEqual(['post_nudge_day30'])
  })

  test('day 60: closed at 60 days, not a minute before', () => {
    const nudged = { nudged_day7_at: ago(53 * DAY), nudged_day30_at: ago(30 * DAY) }
    expect(postActions(post(60 * DAY - MIN, nudged), NOW)).toEqual([])
    expect(kinds(postActions(post(60 * DAY + MIN, nudged), NOW))).toEqual(['post_close'])
  })

  test('nobody to nudge: desk posts, seeded posts, closed posts', () => {
    expect(postActions(post(8 * DAY, { status: 'at_desk' }), NOW)).toEqual([])
    expect(postActions(post(8 * DAY, { finder_id: null }), NOW)).toEqual([])
    expect(postActions(post(8 * DAY, { status: 'claimed' }), NOW)).toEqual([])
    expect(postActions(post(70 * DAY, { status: 'unclaimed_closed' }), NOW)).toEqual([])
  })

  test('"Still have it?" can be answered from day 7, or after claims timed out', () => {
    const open = (age: number, finder_unresponsive = false) => ({ ...post(age), finder_unresponsive })
    expect(canAnswerStillHaveIt(open(7 * DAY - MIN), NOW)).toBe(false)
    expect(canAnswerStillHaveIt(open(7 * DAY + MIN), NOW)).toBe(true)
    expect(canAnswerStillHaveIt(open(2 * DAY, true), NOW)).toBe(true)
    expect(canAnswerStillHaveIt({ ...open(8 * DAY), status: 'at_desk' }, NOW)).toBe(false)
  })
})

describe('E2: left where found expires after 3 days', () => {
  test('closed at 3 days, not a minute before, and never nudged', () => {
    expect(postActions(post(3 * DAY - MIN, { status: 'left_in_place' }), NOW)).toEqual([])
    expect(kinds(postActions(post(3 * DAY + MIN, { status: 'left_in_place' }), NOW))).toEqual(['post_close'])
  })
})

describe('C4: reminders to the finder at 24 and 72 hours', () => {
  test('24 hours, not a minute before', () => {
    expect(claimActions(claim(24 * HOUR - MIN), NOW)).toEqual([])
    expect(kinds(claimActions(claim(24 * HOUR + MIN), NOW))).toEqual(['claim_remind_24h'])
    expect(claimActions(claim(24 * HOUR + MIN, { reminded_24h_at: ago(MIN) }), NOW)).toEqual([])
  })

  test('72 hours, not a minute before', () => {
    const first = { reminded_24h_at: ago(48 * HOUR) }
    expect(claimActions(claim(72 * HOUR - MIN, first), NOW)).toEqual([])
    expect(kinds(claimActions(claim(72 * HOUR + MIN, first), NOW))).toEqual(['claim_remind_72h'])
    expect(claimActions(claim(72 * HOUR + MIN, { ...first, reminded_72h_at: ago(MIN) }), NOW)).toEqual([])
  })

  test('the clock restarts when the claimant answers a follow-up', () => {
    const answered = claim(5 * DAY, { follow_up_answered_at: ago(23 * HOUR) })
    expect(claimActions(answered, NOW)).toEqual([])
    expect(kinds(claimActions({ ...answered, follow_up_answered_at: ago(25 * HOUR) }, NOW))).toEqual(['claim_remind_24h'])
  })

  test('only claims waiting on the finder', () => {
    expect(claimActions(claim(30 * HOUR, { status: 'follow_up_asked' }), NOW)).toEqual([])
    expect(claimActions(claim(30 * HOUR, { post_status: 'at_desk' }), NOW)).toEqual([])
  })

  test('the claimant sees "hasn\'t replied yet" from 72 hours', () => {
    expect(isFinderSlowToReply({ status: 'pending', created_at: ago(72 * HOUR - MIN) }, NOW)).toBe(false)
    expect(isFinderSlowToReply({ status: 'pending', created_at: ago(72 * HOUR + MIN) }, NOW)).toBe(true)
    expect(isFinderSlowToReply({ status: 'approved', created_at: ago(5 * DAY) }, NOW)).toBe(false)
  })
})

describe('C4b: pending claims lapse after 7 days', () => {
  const reminded = { reminded_24h_at: ago(6 * DAY), reminded_72h_at: ago(4 * DAY) }

  test('7 days, not a minute before', () => {
    expect(timeActions(rows({ claims: [claim(7 * DAY - MIN, reminded)] }), NOW)).toEqual([])
    expect(timeActions(rows({ claims: [claim(7 * DAY + MIN, reminded)] }), NOW)).toEqual([{ kind: 'finder_silent', id: 'p1' }])
  })

  test('once per post, and the post\'s newer claims get no reminders', () => {
    const actions = timeActions(
      rows({ claims: [claim(8 * DAY, { id: 'c1' }), claim(7 * DAY + HOUR, { id: 'c2' }), claim(2 * DAY, { id: 'c3' })] }),
      NOW,
    )
    expect(actions).toEqual([{ kind: 'finder_silent', id: 'p1' }])
  })

  test('a post that closes now needs nothing else', () => {
    const closing = post(60 * DAY + MIN, { nudged_day7_at: ago(DAY), nudged_day30_at: ago(DAY) })
    expect(timeActions(rows({ posts: [closing], claims: [claim(8 * DAY)] }), NOW)).toEqual([{ kind: 'post_close', id: 'p1' }])
  })
})

describe('C5: approved but not collected', () => {
  test('both reminded at 72 hours, not a minute before', () => {
    expect(approvalActions(approval(72 * HOUR - MIN), NOW)).toEqual([])
    expect(kinds(approvalActions(approval(72 * HOUR + MIN), NOW))).toEqual(['approval_remind'])
    expect(approvalActions(approval(72 * HOUR + MIN, { collect_reminded_at: ago(MIN) }), NOW)).toEqual([])
  })

  test('the approval lapses at 7 days, not a minute before', () => {
    const remindedAlready = { collect_reminded_at: ago(4 * DAY) }
    expect(approvalActions(approval(7 * DAY - MIN, remindedAlready), NOW)).toEqual([])
    expect(kinds(approvalActions(approval(7 * DAY + MIN, remindedAlready), NOW))).toEqual(['approval_lapse'])
  })

  test('a marked return is collected (RT3 takes over)', () => {
    expect(approvalActions(approval(8 * DAY, { has_return: true }), NOW)).toEqual([])
    expect(approvalActions(approval(8 * DAY, { post_status: 'returned' }), NOW)).toEqual([])
  })
})

describe('RT3: the owner doesn\'t confirm within 7 days', () => {
  test('closed as returned, not confirmed at 7 days, not a minute before', () => {
    expect(returnActions(ret(7 * DAY - MIN), NOW)).toEqual([])
    expect(kinds(returnActions(ret(7 * DAY + MIN), NOW))).toEqual(['return_unconfirmed'])
  })

  test('never for a confirmed, disputed or removed return', () => {
    expect(returnActions(ret(8 * DAY, { owner_confirmed_at: ago(DAY) }), NOW)).toEqual([])
    expect(returnActions(ret(8 * DAY, { disputed: true }), NOW)).toEqual([])
    expect(returnActions(ret(8 * DAY, { removed_at: ago(DAY) }), NOW)).toEqual([])
  })
})

describe('L7: lost reports remind on day 25 and expire on day 30', () => {
  test('day 25, not a minute before', () => {
    expect(lostReportActions(report(25 * DAY - MIN), NOW)).toEqual([])
    expect(kinds(lostReportActions(report(25 * DAY + MIN), NOW))).toEqual(['lost_remind'])
    expect(lostReportActions(report(25 * DAY + MIN, { reminded_at: ago(MIN) }), NOW)).toEqual([])
    expect(isLostReportEnding(report(25 * DAY - MIN), NOW)).toBe(false)
    expect(isLostReportEnding(report(25 * DAY + MIN), NOW)).toBe(true)
  })

  test('day 30, not a minute before', () => {
    const reminded = { reminded_at: ago(5 * DAY) }
    expect(lostReportActions(report(30 * DAY - MIN, reminded), NOW)).toEqual([])
    expect(kinds(lostReportActions(report(30 * DAY + MIN, reminded), NOW))).toEqual(['lost_expire'])
  })

  test('closed reports are left alone', () => {
    expect(lostReportActions(report(31 * DAY, { status: 'found' }), NOW)).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// The tick: an in-memory database that applies actions the way tick_apply
// does (re-check the stamp or status, then stamp and alert).
// ---------------------------------------------------------------------------
function rows(over: Partial<TimeRows> = {}): TimeRows {
  return { posts: [], claims: [], approvals: [], returns: [], lostReports: [], ...over }
}

function world(data: TimeRows) {
  const alerts: string[] = []
  const at = (now: Date) => now.toISOString()
  async function apply(action: TimeAction, now: Date): Promise<boolean> {
    // A pause between the check and the write, so two ticks at once really overlap.
    await Promise.resolve()
    switch (action.kind) {
      case 'post_nudge_day7':
      case 'post_nudge_day30': {
        const p = data.posts.find((x) => x.id === action.id)!
        const field = action.kind === 'post_nudge_day7' ? 'nudged_day7_at' : 'nudged_day30_at'
        if (p.status !== 'with_finder' || p[field]) return false
        p[field] = at(now)
        alerts.push(`${action.kind}:${p.id}`)
        return true
      }
      case 'post_close': {
        const p = data.posts.find((x) => x.id === action.id)!
        if (!['with_finder', 'at_desk', 'left_in_place'].includes(p.status)) return false
        p.status = 'unclaimed_closed'
        alerts.push(`closed:${p.id}`)
        return true
      }
      case 'claim_remind_24h':
      case 'claim_remind_72h': {
        const c = data.claims.find((x) => x.id === action.id)!
        const field = action.kind === 'claim_remind_24h' ? 'reminded_24h_at' : 'reminded_72h_at'
        if (c.status !== 'pending' || c[field]) return false
        c[field] = at(now)
        alerts.push(`${action.kind}:${c.id}`)
        return true
      }
      case 'finder_silent': {
        const pending = data.claims.filter((c) => c.found_post_id === action.id && c.status === 'pending')
        if (pending.length === 0) return false
        pending.forEach((c) => (c.status = 'lapsed'))
        alerts.push(`lapsed:${action.id}`)
        return true
      }
      case 'approval_remind': {
        const a = data.approvals.find((x) => x.id === action.id)!
        if (a.collect_reminded_at || a.post_status !== 'claimed') return false
        a.collect_reminded_at = at(now)
        alerts.push(`collect:${a.id}`)
        return true
      }
      case 'approval_lapse': {
        const a = data.approvals.find((x) => x.id === action.id)!
        if (a.post_status !== 'claimed') return false
        a.post_status = 'with_finder'
        alerts.push(`approval_lapsed:${a.id}`)
        return true
      }
      case 'return_unconfirmed': {
        const r = data.returns.find((x) => x.id === action.id)!
        if (r.post_status !== 'claimed') return false
        r.post_status = 'returned_unconfirmed'
        alerts.push(`unconfirmed:${r.id}`)
        return true
      }
      case 'lost_remind': {
        const l = data.lostReports.find((x) => x.id === action.id)!
        if (l.status !== 'open' || l.reminded_at) return false
        l.reminded_at = at(now)
        alerts.push(`still_looking:${l.id}`)
        return true
      }
      case 'lost_expire': {
        const l = data.lostReports.find((x) => x.id === action.id)!
        if (l.status !== 'open') return false
        l.status = 'expired'
        return true
      }
    }
  }
  const deps: TickDeps = {
    site: 'https://wapas.example',
    founderEmail: null,
    // The database query only returns open rows; filtering here keeps it honest.
    loadTimeRows: async () => structuredClone(data),
    applyTimeAction: apply,
    pushPending: async () => 0,
    getEmailPause: async () => null,
    setEmailPause: async () => {},
    listUnemailedAlerts: async () => [],
    listUsers: async () => [],
    listFounderAlerts: async () => [],
    claimAlerts: async () => [],
    releaseAlerts: async () => {},
    claimFounderAlerts: async () => [],
    releaseFounderAlerts: async () => {},
    sendEmail: async () => ({ ok: true }),
  }
  return { deps, alerts, data }
}

function busyWorld() {
  return world(
    rows({
      posts: [
        post(8 * DAY, { id: 'p-week' }),
        post(61 * DAY, { id: 'p-old', nudged_day7_at: ago(DAY), nudged_day30_at: ago(DAY) }),
        post(4 * DAY, { id: 'p-left', status: 'left_in_place' }),
      ],
      claims: [
        claim(25 * HOUR, { id: 'c-day', found_post_id: 'p-a' }),
        claim(73 * HOUR, { id: 'c-3days', found_post_id: 'p-b', reminded_24h_at: ago(2 * DAY) }),
        claim(8 * DAY, { id: 'c-week', found_post_id: 'p-c' }),
      ],
      approvals: [approval(73 * HOUR, { id: 'a-3days' }), approval(8 * DAY, { id: 'a-week', collect_reminded_at: ago(4 * DAY) })],
      returns: [ret(8 * DAY)],
      lostReports: [report(26 * DAY, { id: 'l-25' }), report(31 * DAY, { id: 'l-30', reminded_at: ago(6 * DAY) })],
    }),
  )
}

describe('runTick applies the time limits once', () => {
  test('every due action is applied and its alert made', async () => {
    const w = busyWorld()
    const report = await runTick(NOW, w.deps)
    expect(report.timeActions).toBe(11)
    expect(w.alerts.sort()).toEqual(
      [
        'post_nudge_day7:p-week',
        'closed:p-old',
        'closed:p-left',
        'claim_remind_24h:c-day',
        'claim_remind_72h:c-3days',
        'lapsed:p-c',
        'collect:a-3days',
        'approval_lapsed:a-week',
        'unconfirmed:r1',
        'still_looking:l-25',
      ].sort(),
    )
    expect(w.data.lostReports.find((l) => l.id === 'l-30')!.status).toBe('expired')
  })

  test('running the same tick twice sends nothing new', async () => {
    const w = busyWorld()
    await runTick(NOW, w.deps)
    const first = [...w.alerts]
    const second = await runTick(NOW, w.deps)
    expect(second.timeActions).toBe(0)
    expect(w.alerts).toEqual(first)
  })

  test('two ticks at once still send each alert once', async () => {
    const w = busyWorld()
    const [a, b] = await Promise.all([runTick(NOW, w.deps), runTick(NOW, w.deps)])
    expect(a.timeActions + b.timeActions).toBe(11)
    expect(new Set(w.alerts).size).toBe(w.alerts.length)
    expect(w.alerts).toHaveLength(10)
  })

  test("a backlog is spread over ticks, so pushes and email aren't held up", async () => {
    const many = Array.from({ length: MAX_TIME_ACTIONS + 20 }, (_, i) => post(8 * DAY, { id: `p${i}` }))
    const w = world(rows({ posts: many }))
    expect((await runTick(NOW, w.deps)).timeActions).toBe(MAX_TIME_ACTIONS)
    expect((await runTick(NOW, w.deps)).timeActions).toBe(20)
    expect((await runTick(NOW, w.deps)).timeActions).toBe(0)
  })

  test('a failing action is logged and the rest still run', async () => {
    const w = busyWorld()
    const logs: string[] = []
    const apply = w.deps.applyTimeAction
    w.deps.applyTimeAction = async (action, now) => {
      if (action.kind === 'post_nudge_day7') throw new Error('boom')
      return apply(action, now)
    }
    w.deps.log = (m) => logs.push(m)
    const report = await runTick(NOW, w.deps)
    expect(report.timeActions).toBe(10)
    expect(logs.some((m) => m.includes('post_nudge_day7 p-week failed: boom'))).toBe(true)
  })
})
