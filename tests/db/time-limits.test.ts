// @vitest-environment node
// Phase 10: the time-limit actions in the database (public.tick_apply). Only
// the server (service role) may run them; each changes its row once and says
// false the second time; C4b blocks new claims until the finder answers
// "Still have it?"; a lapsed claim doesn't use up a try; RT3 closes without
// points; L7 reminds once and "Keep looking" starts the 30 days again.
// Runs against the dev project with throwaway @example.test users and its own
// is_sample block (no desk, so messages name the block).
import { readFileSync } from 'node:fs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Database } from '@/lib/database.types'
import { addDays, kolkataDayKey } from '@/lib/rules/time'
import { loadEnvFiles, requireEnv } from '@/scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '@/scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])

type Client = SupabaseClient<Database>
type User = { id: string; client: Client }
const admin = createSeedClient()
const created: string[] = []
const tag = `time-${Date.now().toString(36)}`
const PHOTO = readFileSync('tests/fixtures/sample-bag-thumb.jpg')
const HOUR = 3_600_000
const DAY = 24 * HOUR
const ago = (span: number) => new Date(Date.now() - span).toISOString()
const later = (span: number) => new Date(Date.now() + span).toISOString()

function publicClient(): Client {
  return createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
}

async function member(label: string, firstName: string): Promise<User> {
  const email = testEmail(label)
  const user = await createTestUser(admin, email)
  created.push(user.id)
  const { error: profileError } = await admin
    .from('profiles')
    .update({ first_name: firstName, age_ok_at: new Date().toISOString() })
    .eq('id', user.id)
  if (profileError) throw profileError
  const client = publicClient()
  const { error } = await client.auth.verifyOtp({ email, token: await emailCodeFor(admin, email), type: 'email' })
  if (error) throw error
  return { id: user.id, client }
}

let finder: User
let owner: User
let other: User
let blockId: string
let blockName: string
let bottle: string
const posts: string[] = []

beforeAll(async () => {
  const { data: block, error } = await admin
    .from('blocks')
    .insert({ name: `T ${tag}`, slug: tag, area: 'other', is_sample: true }, { defaultToNull: false })
    .select('id, name')
    .single()
  if (error) throw error
  blockId = block.id
  blockName = block.name
  const { data: category } = await admin.from('categories').select('id').eq('slug', 'water-bottle').single()
  bottle = category!.id
  ;[finder, owner, other] = await Promise.all([
    member('time-finder', 'Asha'),
    member('time-owner', 'Riya'),
    member('time-other', 'Kabir'),
  ])
})

afterAll(async () => {
  if (posts.length) await admin.from('founder_alerts').delete().in('found_post_id', posts)
  await admin.from('found_posts').delete().eq('block_id', blockId)
  await deleteTestUsers(admin, created)
  for (const id of created) {
    const { data } = await admin.storage.from('found-photos').list(id)
    if (data?.length) await admin.storage.from('found-photos').remove(data.map((f) => `${id}/${f.name}`))
  }
  await admin.from('blocks').delete().eq('id', blockId)
})

/** A bottle posted by the finder through the normal posting function, then aged `age` ms. */
async function bottlePost(age = 0, over: Partial<Database['public']['Tables']['found_posts']['Update']> = {}) {
  const postId = crypto.randomUUID()
  for (const name of [`${postId}.jpg`, `${postId}-thumb.jpg`]) {
    const { error } = await finder.client.storage.from('found-photos').upload(`${finder.id}/${name}`, PHOTO, { contentType: 'image/jpeg' })
    if (error) throw error
  }
  const { data, error } = await finder.client.rpc('create_found_post', {
    p_id: postId,
    p_category_id: bottle,
    p_block_id: blockId,
    p_room_spot: '',
    p_status: 'with_finder',
    p_desk_id: null as unknown as string,
    p_hidden_question: 'What sticker is on it?',
    p_answer: 'A frog',
    p_id_initial: '',
    p_seconds_to_post: 30,
  })
  if (error) throw error
  posts.push(postId)
  const createdAt = new Date(Date.now() - age)
  const { error: ageError } = await admin
    .from('found_posts')
    .update({
      created_at: createdAt.toISOString(),
      found_at: createdAt.toISOString(),
      closes_at: new Date(createdAt.getTime() + 60 * DAY).toISOString(),
      ...over,
    })
    .eq('id', postId)
  if (ageError) throw ageError
  return { id: postId, shortId: data![0].post_short_id }
}

async function claimAs(who: User, shortId: string) {
  const { data, error } = await who.client.rpc('submit_claim', { p_short_id: shortId, p_answer: 'A frog', p_note: '' })
  if (error) throw error
  expect(data![0].outcome).toBe('sent')
  return data![0].claim_id
}

const at = (span: number) => new Date(Date.now() + span)
const apply = (kind: string, id: string, now = new Date()) => admin.rpc('tick_apply', { p_kind: kind, p_id: id, p_now: now.toISOString() })

async function alertsOf(who: User, type: string) {
  const { data, error } = await who.client.from('notifications').select('title, body, link').eq('type', type)
  if (error) throw error
  return data
}

describe('tick_apply is for the server only', () => {
  test('anon and signed-in users cannot run it', async () => {
    const id = crypto.randomUUID()
    const anon = await publicClient().rpc('tick_apply', { p_kind: 'post_close', p_id: id, p_now: new Date().toISOString() })
    expect(anon.error).not.toBeNull()
    const user = await other.client.rpc('tick_apply', { p_kind: 'post_close', p_id: id, p_now: new Date().toISOString() })
    expect(user.error).not.toBeNull()
  })

  test('an unknown kind or missing row changes nothing', async () => {
    expect((await apply('nope', crypto.randomUUID())).data).toBeNull()
    expect((await apply('post_close', crypto.randomUUID())).data).toBe(false)
  })
})

describe('C4 and C4b: claims the finder hasn\'t answered', () => {
  let post: { id: string; shortId: string }
  let claimId: string

  test('the 24-hour reminder goes once, kindly', async () => {
    post = await bottlePost()
    claimId = await claimAs(owner, post.shortId)
    // Re-checked in the database: not before 24 hours, even if asked.
    expect((await apply('claim_remind_24h', claimId, at(23 * HOUR))).data).toBe(false)
    expect((await apply('claim_remind_24h', claimId, at(25 * HOUR))).data).toBe(true)
    expect((await apply('claim_remind_24h', claimId, at(25 * HOUR))).data).toBe(false)
    const reminders = await alertsOf(finder, 'claim_reminder')
    expect(reminders).toEqual([{ title: 'Someone thinks your bottle is theirs', body: 'Take a look when you can.', link: `/me/found/${post.shortId}` }])
  })

  test('the 72-hour reminder goes once, and the claimant hears the finder hasn\'t replied', async () => {
    expect((await apply('claim_remind_72h', claimId, at(71 * HOUR))).data).toBe(false)
    expect((await apply('claim_remind_72h', claimId, at(73 * HOUR))).data).toBe(true)
    expect((await apply('claim_remind_72h', claimId, at(73 * HOUR))).data).toBe(false)
    expect(await alertsOf(finder, 'claim_reminder')).toHaveLength(2)
    const told = await alertsOf(owner, 'claim_waiting')
    expect(told).toHaveLength(1)
    expect(told[0].title).toBe("The finder hasn't replied yet")
  })

  test('answering a follow-up restarts the reminders', async () => {
    const second = await bottlePost()
    const id = await claimAs(owner, second.shortId)
    expect((await apply('claim_remind_24h', id, at(25 * HOUR))).data).toBe(true)
    const { error: askError } = await finder.client.rpc('ask_follow_up', { p_claim_id: id, p_question: 'What colour is the lid?' })
    expect(askError).toBeNull()
    const { error: answerError } = await owner.client.rpc('answer_follow_up', { p_claim_id: id, p_answer: 'Green' })
    expect(answerError).toBeNull()
    const { data } = await admin.from('claims').select('reminded_24h_at, follow_up_answered_at').eq('id', id).single()
    expect(data!.reminded_24h_at).toBeNull()
    expect(data!.follow_up_answered_at).not.toBeNull()
  })

  test('after 7 days the claims lapse, the post is tagged, the founder is told', async () => {
    const otherClaim = await claimAs(other, post.shortId)
    expect((await apply('finder_silent', post.id, at(7 * DAY - HOUR))).data).toBe(false)
    expect((await apply('finder_silent', post.id, at(7 * DAY + HOUR))).data).toBe(true)
    expect((await apply('finder_silent', post.id, at(7 * DAY + HOUR))).data).toBe(false)

    const { data: claims } = await admin.from('claims').select('id, status, decision_note').in('id', [claimId, otherClaim])
    expect(claims!.map((c) => c.status)).toEqual(['lapsed', 'lapsed'])
    expect(claims![0].decision_note).toBe(
      `Asha hasn't been replying to claims, so yours has timed out. If it's yours, check the desks in ${blockName}.`,
    )
    const { data: tagged } = await publicClient().from('public_found_posts').select('finder_unresponsive, status').eq('short_id', post.shortId).single()
    expect(tagged).toEqual({ finder_unresponsive: true, status: 'with_finder' })
    expect(await alertsOf(owner, 'claim_lapsed')).toHaveLength(1)
    expect((await alertsOf(finder, 'claims_lapsed'))[0].link).toBe(`/me/found/${post.shortId}/still-have-it`)
    const { data: founder } = await admin.from('founder_alerts').select('kind, meta').eq('found_post_id', post.id)
    expect(founder).toEqual([{ kind: 'finder_not_responding', meta: { short_id: post.shortId, claims_lapsed: 2 } }])
  })

  test('a post with only a newer claim is not tagged, even if the tick asks', async () => {
    const fresh = await bottlePost()
    await claimAs(other, fresh.shortId)
    expect((await apply('finder_silent', fresh.id, at(2 * DAY))).data).toBe(false)
    const { data } = await admin.from('found_posts').select('finder_unresponsive').eq('id', fresh.id).single()
    expect(data!.finder_unresponsive).toBe(false)
  })

  test('while tagged, nobody can claim it in the app', async () => {
    const { data: question } = await other.client.rpc('get_claim_question', { p_short_id: post.shortId })
    expect(question).toEqual([])
    const { error } = await other.client.rpc('submit_claim', { p_short_id: post.shortId, p_answer: 'A frog', p_note: '' })
    expect(error?.message).toMatch(/hasn't been replying/)
  })

  test('only the finder can answer "Keep it 7 more days"; it clears the tag', async () => {
    expect((await other.client.rpc('keep_found_post', { p_post_id: post.id })).error).not.toBeNull()
    const { data: until, error } = await finder.client.rpc('keep_found_post', { p_post_id: post.id })
    expect(error).toBeNull()
    expect(new Date(until!).getTime()).toBeGreaterThan(Date.now() + 6.9 * DAY)
    const { data } = await admin.from('found_posts').select('finder_unresponsive, feed_until').eq('id', post.id).single()
    expect(data!.finder_unresponsive).toBe(false)
  })

  test('a lapsed claim doesn\'t use up a try', async () => {
    const { data, error } = await owner.client.rpc('submit_claim', { p_short_id: post.shortId, p_answer: 'A frog', p_note: '' })
    expect(error).toBeNull()
    const { data: claim } = await admin.from('claims').select('attempt').eq('id', data![0].claim_id!).single()
    expect(claim!.attempt).toBe(1)
  })

  test('"Keep it" is refused while the post is still new', async () => {
    const fresh = await bottlePost()
    const { error } = await finder.client.rpc('keep_found_post', { p_post_id: fresh.id })
    expect(error?.message).toBe("It's still in the feed for now.")
  })
})

describe('C5 and RT3: after the finder says yes', () => {
  test('approved but not collected: reminded once at 72 hours, the approval lapses at 7 days', async () => {
    const post = await bottlePost()
    const claimId = await claimAs(owner, post.shortId)
    expect((await finder.client.rpc('approve_claim', { p_claim_id: claimId })).error).toBeNull()
    const { data: approved } = await admin.from('claims').select('approved_at').eq('id', claimId).single()
    expect(approved!.approved_at).not.toBeNull()

    expect((await apply('approval_remind', claimId, at(71 * HOUR))).data).toBe(false)
    expect((await apply('approval_remind', claimId, at(73 * HOUR))).data).toBe(true)
    expect((await apply('approval_remind', claimId, at(73 * HOUR))).data).toBe(false)
    expect(await alertsOf(owner, 'collect_reminder')).toHaveLength(1)
    expect(await alertsOf(finder, 'collect_reminder')).toHaveLength(1)

    expect((await apply('approval_lapse', claimId, at(7 * DAY - HOUR))).data).toBe(false)
    expect((await apply('approval_lapse', claimId, at(7 * DAY + HOUR))).data).toBe(true)
    expect((await apply('approval_lapse', claimId, at(7 * DAY + HOUR))).data).toBe(false)
    const { data: claim } = await admin.from('claims').select('status').eq('id', claimId).single()
    expect(claim!.status).toBe('lapsed')
    const { data: reopened } = await admin.from('found_posts').select('status').eq('id', post.id).single()
    expect(reopened!.status).toBe('with_finder')
    // The chat closed with the claim.
    const { error: chatError } = await owner.client.from('messages').insert({ claim_id: claimId, body: 'Hello?' })
    expect(chatError).not.toBeNull()
    // Other people can claim it again.
    await claimAs(other, post.shortId)
  })

  test('a marked return the owner never confirms closes as "returned, not confirmed": no points', async () => {
    const post = await bottlePost()
    const claimId = await claimAs(owner, post.shortId)
    await finder.client.rpc('approve_claim', { p_claim_id: claimId })
    const { data: marked } = await finder.client.rpc('mark_returned', { p_claim_id: claimId })
    expect(marked![0].outcome).toBe('asked')
    const returnId = marked![0].return_id
    // A marked return is collected: no C5 lapse.
    expect((await apply('approval_lapse', claimId, at(8 * DAY))).data).toBe(false)

    const { data: before } = await admin.from('profiles').select('points').eq('id', finder.id).single()
    expect((await apply('return_unconfirmed', returnId, at(7 * DAY - HOUR))).data).toBe(false)
    expect((await apply('return_unconfirmed', returnId, at(7 * DAY + HOUR))).data).toBe(true)
    expect((await apply('return_unconfirmed', returnId, at(7 * DAY + HOUR))).data).toBe(false)
    const { data: closed } = await admin.from('found_posts').select('status').eq('id', post.id).single()
    expect(closed!.status).toBe('returned_unconfirmed')
    const { error: confirmError } = await owner.client.rpc('confirm_return', { p_claim_id: claimId })
    expect(confirmError).not.toBeNull()
    const { data: after } = await admin.from('profiles').select('points').eq('id', finder.id).single()
    expect(after!.points).toBe(before!.points)
    const { data: ret } = await admin.from('returns').select('owner_confirmed_at, points_given').eq('id', returnId).single()
    expect(ret).toEqual({ owner_confirmed_at: null, points_given: 0 })
  })

  test('a disputed return waits for the founder', async () => {
    const post = await bottlePost()
    const claimId = await claimAs(owner, post.shortId)
    await finder.client.rpc('approve_claim', { p_claim_id: claimId })
    const { data: marked } = await finder.client.rpc('mark_returned', { p_claim_id: claimId })
    expect((await owner.client.rpc('dispute_return', { p_claim_id: claimId })).error).toBeNull()
    expect((await apply('return_unconfirmed', marked![0].return_id, at(8 * DAY))).data).toBe(false)
  })
})

describe('E1 and E2: nudges and closing', () => {
  test('day 7 and day 30 nudges go once each and link to "Still have it?"', async () => {
    const post = await bottlePost(31 * DAY)
    expect((await apply('post_nudge_day7', post.id)).data).toBe(true)
    expect((await apply('post_nudge_day7', post.id)).data).toBe(false)
    expect((await apply('post_nudge_day30', post.id)).data).toBe(true)
    expect((await apply('post_nudge_day30', post.id)).data).toBe(false)
    const nudges = (await alertsOf(finder, 'post_nudge')).filter((n) => n.link.includes(post.shortId))
    expect(nudges).toHaveLength(2)
    expect(nudges.every((n) => n.title === 'Still have the bottle?' && n.link === `/me/found/${post.shortId}/still-have-it`)).toBe(true)
  })

  test('closing: only once closes_at has passed, open claims end with a note', async () => {
    const post = await bottlePost(59 * DAY)
    const claimId = await claimAs(owner, post.shortId)
    expect((await apply('post_close', post.id)).data).toBe(false)
    expect((await apply('post_close', post.id, new Date(Date.now() + 2 * DAY))).data).toBe(true)
    const { data } = await admin.from('found_posts').select('status').eq('id', post.id).single()
    expect(data!.status).toBe('unclaimed_closed')
    const { data: claim } = await admin.from('claims').select('status, decision_note').eq('id', claimId).single()
    expect(claim!.status).toBe('declined')
    expect(claim!.decision_note).toBe('This post has closed after its time was up.')
  })

  test('left where found closes after 3 days without telling the finder', async () => {
    const post = await bottlePost(3 * DAY + HOUR, { status: 'left_in_place', closes_at: ago(HOUR) })
    expect((await apply('post_close', post.id)).data).toBe(true)
    expect((await alertsOf(finder, 'post_closed')).filter((n) => n.link.includes(post.shortId))).toHaveLength(0)
  })
})

describe('L7: lost reports', () => {
  test('reminded once on day 25, kept 30 more days, expired on day 30', async () => {
    const today = kolkataDayKey(new Date())
    const { data: report, error } = await admin
      .from('lost_reports')
      .insert({ owner_id: owner.id, category_id: bottle, lost_from: addDays(today, -1), lost_to: today, expires_at: later(4 * DAY) })
      .select('id')
      .single()
    if (error) throw error

    expect((await apply('lost_remind', report.id, new Date(Date.now() - 2 * DAY))).data).toBe(false)
    expect((await apply('lost_remind', report.id)).data).toBe(true)
    expect((await apply('lost_remind', report.id)).data).toBe(false)
    const reminders = await alertsOf(owner, 'lost_reminder')
    expect(reminders).toEqual([
      {
        title: 'Still looking for your bottle?',
        body: 'Your lost report closes in 5 days. Keep looking for 30 more days, or close it.',
        link: '/me?tab=lost',
      },
    ])

    expect((await other.client.rpc('extend_lost_report', { p_report_id: report.id })).error).not.toBeNull()
    expect((await owner.client.rpc('extend_lost_report', { p_report_id: report.id })).error).toBeNull()
    const { data: kept } = await admin.from('lost_reports').select('reminded_at, expires_at').eq('id', report.id).single()
    expect(kept!.reminded_at).toBeNull()
    expect(new Date(kept!.expires_at).getTime()).toBeGreaterThan(Date.now() + 29.9 * DAY)

    // Kept: no expiry before the new date, even if the tick had already decided to.
    expect((await apply('lost_expire', report.id)).data).toBe(false)
    expect((await apply('lost_expire', report.id, at(31 * DAY))).data).toBe(true)
    expect((await apply('lost_expire', report.id, at(31 * DAY))).data).toBe(false)
    const { data: expired } = await admin.from('lost_reports').select('status, closed_at').eq('id', report.id).single()
    expect(expired!.status).toBe('expired')
    expect(expired!.closed_at).not.toBeNull()
  })
})
