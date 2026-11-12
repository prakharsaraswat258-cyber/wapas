// @vitest-environment node
// Phase 11: the database holds the safety rules. Reports go through
// report_content only (A1); 3 reports from 3 accounts hide a post from the
// feed and search (A2); an abusive message vanishes for the person who reported
// it (A6); a block stops claims and messages and closes the chat (A3); a banned
// email can't sign up again and a banned person can't post, claim, chat or
// report (A4); deleting an account removes posts, lost reports and photos and
// keeps confirmed returns as anonymous counts (P3).
// Runs against the dev project with throwaway @example.test users and its own
// is_sample block.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Database } from '@/lib/database.types'
import { loadEnvFiles, requireEnv } from '@/scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '@/scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])

type Client = SupabaseClient<Database>
type User = { id: string; email: string; client: Client }
const admin = createSeedClient()
const created: string[] = []
const bannedHashes: string[] = []
const tag = `safety-rls-${Date.now().toString(36)}`
const PHOTO = readFileSync('tests/fixtures/sample-bag-thumb.jpg')

function publicClient(): Client {
  return createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
}
const anon = publicClient()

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
  return { id: user.id, email, client }
}

const sha256 = (email: string) => createHash('sha256').update(email.trim().toLowerCase(), 'utf8').digest('hex')
const kolkataToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())

const ids = {} as { block: string; bottle: string }
let finder: User
let owner: User
let other: User
let third: User

beforeAll(async () => {
  const { data: block, error: blockError } = await admin
    .from('blocks')
    .insert({ name: `Block ${tag}`, slug: tag, area: 'other', is_sample: true }, { defaultToNull: false })
    .select('id')
    .single()
  if (blockError) throw blockError
  ids.block = block.id
  const { data: category } = await admin.from('categories').select('id').eq('slug', 'water-bottle').single()
  ids.bottle = category!.id
  ;[finder, owner, other, third] = await Promise.all([
    member('finder', 'Asha'),
    member('owner', 'Riya'),
    member('other', 'Kabir'),
    member('third', 'Dev'),
  ])
}, 60_000)

afterAll(async () => {
  for (const hash of bannedHashes) await admin.from('banned_email_hashes').delete().eq('email_hash', hash)
  await deleteTestUsers(admin, created)
  for (const id of created) {
    const { data } = await admin.storage.from('found-photos').list(id)
    if (data?.length) await admin.storage.from('found-photos').remove(data.map((f) => `${id}/${f.name}`))
  }
  await admin.from('found_posts').delete().eq('block_id', ids.block)
  await admin.from('blocks').delete().eq('id', ids.block)
})

/** A bottle posted by `from` through the normal function, with its photo. */
async function post(from: User = finder) {
  const postId = crypto.randomUUID()
  for (const name of [`${postId}.jpg`, `${postId}-thumb.jpg`]) {
    const { error } = await from.client.storage.from('found-photos').upload(`${from.id}/${name}`, PHOTO, { contentType: 'image/jpeg' })
    if (error) throw error
  }
  const { data, error } = await from.client.rpc('create_found_post', {
    p_id: postId,
    p_category_id: ids.bottle,
    p_block_id: ids.block,
    p_room_spot: 'Room 302',
    p_status: 'with_finder',
    p_desk_id: null as unknown as string,
    p_hidden_question: 'What sticker is on it?',
    p_answer: 'A green frog',
    p_id_initial: '',
    p_seconds_to_post: 30,
  })
  if (error) throw error
  return { postId, shortId: data![0].post_short_id }
}

async function claim(who: User, shortId: string) {
  return who.client.rpc('submit_claim', { p_short_id: shortId, p_answer: 'A frog sticker', p_note: '' })
}

/** `to` claims a post by `from`, and `from` approves it. */
async function approvedChat(from: User = finder, to: User = owner) {
  const item = await post(from)
  const sent = await claim(to, item.shortId)
  if (sent.error) throw sent.error
  const claimId = sent.data![0].claim_id!
  const approve = await from.client.rpc('approve_claim', { p_claim_id: claimId })
  if (approve.error) throw approve.error
  return { ...item, claimId }
}

async function report(who: Client, target: string, ref: string, reason: string, note = '') {
  return who.rpc('report_content', { p_target_type: target, p_ref: ref, p_reason: reason, p_note: note })
}

async function postStatus(postId: string) {
  const { data } = await admin.from('found_posts').select('status').eq('id', postId).single()
  return data!.status
}

async function inFeed(shortId: string) {
  const { data, error } = await anon.from('public_found_posts').select('short_id').eq('short_id', shortId)
  if (error) throw error
  return data.length > 0
}

async function inSearch(shortId: string) {
  const { data, error } = await anon.rpc('search_found_posts', {
    p_category_id: ids.bottle,
    p_block_ids: [ids.block],
    p_lost_from: kolkataToday(),
    p_lost_to: kolkataToday(),
  })
  if (error) throw error
  return data.some((p) => p.short_id === shortId)
}

describe('reports (A1, A2)', () => {
  test('nobody signed out can report, and nobody writes the table directly', async () => {
    const item = await post()
    expect((await report(anon, 'post', item.shortId, 'fake_post')).error).not.toBeNull()
    const direct = await owner.client
      .from('reports')
      .insert({ reporter_id: owner.id, target_type: 'post', target_id: item.postId, reason: 'other' } as never)
    expect(direct.error).not.toBeNull()
    expect((await anon.from('reports').select('id')).data ?? []).toHaveLength(0)
    expect((await anon.from('banned_email_hashes').select('email_hash')).data ?? []).toHaveLength(0)
    expect((await owner.client.from('banned_email_hashes').select('email_hash')).data ?? []).toHaveLength(0)
  })

  test("a finder can't report their own post, and a bad reason is refused", async () => {
    const item = await post()
    expect((await report(finder.client, 'post', item.shortId, 'fake_post')).error?.code).toBe('23514')
    expect((await report(owner.client, 'post', item.shortId, 'theft')).error?.code).toBe('23514')
  })

  test('3 reports from 3 accounts hide the post from the feed and search; the same person twice counts once', async () => {
    const item = await post()
    expect(await inFeed(item.shortId)).toBe(true)
    expect(await inSearch(item.shortId)).toBe(true)

    const first = await report(owner.client, 'post', item.shortId, 'fake_post', 'Same photo as last week')
    expect(first.error).toBeNull()
    expect(first.data![0]).toMatchObject({ outcome: 'sent', post_hidden: false, post_reports: 1 })
    expect(first.data![0].founder_alert_id).not.toBeNull()

    const again = await report(owner.client, 'post', item.shortId, 'other')
    expect(again.data![0].outcome).toBe('already')

    const second = await report(other.client, 'post', item.shortId, 'personal_data')
    expect(second.data![0]).toMatchObject({ post_hidden: false, post_reports: 2 })
    expect(await postStatus(item.postId)).toBe('with_finder')

    const third_ = await report(third.client, 'post', item.shortId, 'fake_post')
    expect(third_.data![0]).toMatchObject({ post_hidden: true, post_reports: 3 })
    expect(await postStatus(item.postId)).toBe('hidden')
    expect(await inFeed(item.shortId)).toBe(false)
    expect(await inSearch(item.shortId)).toBe(false)
    expect((await anon.rpc('post_is_hidden', { p_short_id: item.shortId })).data).toBe(true)

    // A founder alert for each report, and the hide is logged.
    const { data: alerts } = await admin.from('founder_alerts').select('kind, meta').eq('found_post_id', item.postId)
    expect(alerts!.filter((a) => a.kind === 'report')).toHaveLength(3)
    const { data: logs } = await admin.from('activity_log').select('action').eq('target_id', item.postId).eq('action', 'post_hidden')
    expect(logs).toHaveLength(1)

    // Each reporter reads only their own report.
    const { data: mine } = await owner.client.from('reports').select('reporter_id')
    expect(mine!.every((r) => r.reporter_id === owner.id)).toBe(true)
    // Nobody can claim a hidden post.
    expect((await claim(owner, item.shortId)).error).not.toBeNull()
  })

  test('an abusive message vanishes for the reporter only and is marked urgent', async () => {
    const chat = await approvedChat()
    const { data: message, error } = await finder.client
      .from('messages')
      .insert({ claim_id: chat.claimId, body: 'Pay me first' })
      .select('id')
      .single()
    if (error) throw error

    expect((await report(finder.client, 'message', message.id, 'abusive')).error?.code).toBe('23514')
    expect((await report(other.client, 'message', message.id, 'abusive')).error?.code).toBe('P0002')

    const sent = await report(owner.client, 'message', message.id, 'abusive')
    expect(sent.error).toBeNull()
    expect(sent.data![0].message_body).toBe('Pay me first')
    const { data: alert } = await admin.from('founder_alerts').select('meta').eq('id', sent.data![0].founder_alert_id!).single()
    expect((alert!.meta as { urgent: boolean }).urgent).toBe(true)

    const forOwner = await owner.client.from('messages').select('id').eq('claim_id', chat.claimId)
    expect(forOwner.data).toHaveLength(0)
    const forFinder = await finder.client.from('messages').select('id').eq('claim_id', chat.claimId)
    expect(forFinder.data).toHaveLength(1)
  })

  test('a money report counts earlier money reports about the same person (M2)', async () => {
    const one = await approvedChat(finder, owner)
    const two = await approvedChat(finder, other)
    const first = await report(owner.client, 'person', one.claimId, 'scam')
    expect(first.data![0].earlier_scam_reports).toBe(0)
    const second = await report(other.client, 'person', two.claimId, 'scam')
    expect(second.data![0].earlier_scam_reports).toBeGreaterThanOrEqual(1)
  })

  test('at most 10 reports an hour per person', async () => {
    const busy = await member('busy', 'Ira')
    const rows = Array.from({ length: 10 }, () => ({
      reporter_id: busy.id,
      target_type: 'post',
      target_id: crypto.randomUUID(),
      reason: 'other',
    }))
    const { error } = await admin.from('reports').insert(rows)
    if (error) throw error
    const item = await post()
    const refused = await report(busy.client, 'post', item.shortId, 'fake_post')
    expect(refused.error?.code).toBe('23514')
    expect(refused.error?.message).toContain('a lot of reports')
  })

  test('a claim can be reported only by the finder of that post', async () => {
    const item = await post()
    const sent = await claim(owner, item.shortId)
    const claimId = sent.data![0].claim_id!
    expect((await report(other.client, 'claim', claimId, 'fake_post')).error?.code).toBe('P0002')
    expect((await report(finder.client, 'claim', claimId, 'fake_post')).error).toBeNull()
  })
})

describe('blocks (A3)', () => {
  test("a blocked person can't claim the blocker's items, and it works both ways", async () => {
    const first = await approvedChat(finder, third)
    // The finder blocks the claimant from the chat menu.
    const blocked = await finder.client.rpc('set_block', { p_claim_id: first.claimId, p_block: true })
    expect(blocked.error).toBeNull()
    expect(blocked.data).toBe('Dev')

    const next = await post(finder)
    expect((await claim(third, next.shortId)).error?.code).toBe('23514')
    const question = await third.client.rpc('get_claim_question', { p_short_id: next.shortId })
    expect(question.data ?? []).toHaveLength(0)
    // The other way round too: the finder can't claim the blocked person's items.
    const theirs = await post(third)
    expect((await claim(finder, theirs.shortId)).error?.code).toBe('23514')
    // Someone else still can.
    expect((await claim(other, next.shortId)).error).toBeNull()

    // Only the blocker sees the block; nobody can block for someone else.
    expect((await finder.client.from('user_blocks').select('blocked_id')).data).toEqual([{ blocked_id: third.id }])
    expect((await third.client.from('user_blocks').select('blocked_id')).data).toEqual([])
    const forged = await owner.client.from('user_blocks').insert({ blocker_id: third.id, blocked_id: owner.id })
    expect(forged.error).not.toBeNull()

    await finder.client.rpc('set_block', { p_claim_id: first.claimId, p_block: false })
    const after = await post(finder)
    expect((await claim(third, after.shortId)).error).toBeNull()
  })

  test('a block closes the open chat and the item reopens for others', async () => {
    const chat = await approvedChat(finder, other)
    expect(await postStatus(chat.postId)).toBe('claimed')
    const sent = await owner.client.from('messages').insert({ claim_id: chat.claimId, body: 'hi' })
    // owner isn't in this chat
    expect(sent.error).not.toBeNull()

    const blocked = await other.client.rpc('set_block', { p_claim_id: chat.claimId, p_block: true })
    expect(blocked.error).toBeNull()

    expect(await postStatus(chat.postId)).toBe('with_finder')
    const { data: c } = await admin.from('claims').select('status').eq('id', chat.claimId).single()
    expect(c!.status).toBe('declined')
    // Neither side can write in it any more.
    expect((await finder.client.from('messages').insert({ claim_id: chat.claimId, body: 'Still there?' })).error).not.toBeNull()
    expect((await other.client.from('messages').insert({ claim_id: chat.claimId, body: 'Bye' })).error).not.toBeNull()
    // The chat page still opens and says why.
    const { data: view } = await finder.client.rpc('get_chat', { p_claim_id: chat.claimId })
    expect(view![0]).toMatchObject({ blocked: true, i_blocked: false })
    const { data: mine } = await other.client.rpc('get_chat', { p_claim_id: chat.claimId })
    expect(mine![0]).toMatchObject({ blocked: true, i_blocked: true })
    await other.client.rpc('set_block', { p_claim_id: chat.claimId, p_block: false })
  })
})

describe('bans (A4)', () => {
  test("a banned email can't sign up again, whatever its case", async () => {
    const email = testEmail('banned')
    const hash = sha256(email)
    bannedHashes.push(hash)
    const { error } = await admin.from('banned_email_hashes').insert({ email_hash: hash })
    if (error) throw error

    const refused = await admin.auth.admin.createUser({ email: email.toUpperCase(), email_confirm: true })
    expect(refused.error).not.toBeNull()
    expect(refused.data.user).toBeNull()
    // The ordinary sign-up path (email code) is refused too.
    const otp = await anon.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })
    expect(otp.error).not.toBeNull()
    // Another address is fine.
    const fine = await admin.auth.admin.createUser({ email: testEmail('not-banned'), email_confirm: true })
    expect(fine.error).toBeNull()
    created.push(fine.data.user!.id)
  })

  test("a banned person can't post, claim, chat, report or save a lost report", async () => {
    const victim = await member('to-ban', 'Neel')
    const chat = await approvedChat(finder, victim)
    const open = await post(finder)
    const { error } = await admin.from('profiles').update({ status: 'banned' }).eq('id', victim.id)
    if (error) throw error

    await expect(post(victim)).rejects.toBeTruthy()
    expect((await claim(victim, open.shortId)).error).not.toBeNull()
    expect((await victim.client.from('messages').insert({ claim_id: chat.claimId, body: 'hello' })).error).not.toBeNull()
    expect((await report(victim.client, 'post', open.shortId, 'other')).error).not.toBeNull()
    const lost = await victim.client.rpc('save_lost_report', {
      p_category_id: ids.bottle,
      p_block_ids: [ids.block],
      p_lost_from: kolkataToday(),
      p_lost_to: kolkataToday(),
      p_description: '',
    })
    expect(lost.error).not.toBeNull()
    // And the finder can no longer chat with them.
    expect((await finder.client.from('messages').insert({ claim_id: chat.claimId, body: 'hello?' })).error).not.toBeNull()
  })
})

describe('account deletion (P3)', () => {
  test('only the server can prepare a deletion', async () => {
    const asSelf = await owner.client.rpc('prepare_account_deletion', { p_user_id: owner.id })
    expect(asSelf.error).not.toBeNull()
    const asAnon = await anon.rpc('prepare_account_deletion', { p_user_id: owner.id })
    expect(asAnon.error).not.toBeNull()
  })

  test('posts, lost reports and photos go; confirmed returns stay as anonymous counts', async () => {
    const leaving = await member('leaving', 'Meera')
    const keeper = await member('keeper', 'Tara')

    // Leaving returned something to keeper (confirmed), and has an open post and a lost report.
    const returned = await approvedChat(leaving, keeper)
    expect((await leaving.client.rpc('mark_returned', { p_claim_id: returned.claimId })).error).toBeNull()
    expect((await keeper.client.rpc('confirm_return', { p_claim_id: returned.claimId })).error).toBeNull()
    const open = await post(leaving)
    const lost = await leaving.client.rpc('save_lost_report', {
      p_category_id: ids.bottle,
      p_block_ids: [ids.block],
      p_lost_from: kolkataToday(),
      p_lost_to: kolkataToday(),
      p_description: 'Blue steel bottle',
    })
    if (lost.error) throw lost.error
    // Keeper found something and approved Leaving's claim: an open chat that must close.
    const theirChat = await approvedChat(keeper, leaving)
    // Keeper also returned something to Leaving earlier (confirmed): not an open chat, so no alert for it.
    const past = await approvedChat(keeper, leaving)
    expect((await keeper.client.rpc('mark_returned', { p_claim_id: past.claimId })).error).toBeNull()
    expect((await leaving.client.rpc('confirm_return', { p_claim_id: past.claimId })).error).toBeNull()
    // The delete sheet's warning counts only the chat that's really open.
    expect((await leaving.client.rpc('my_open_chat_count')).data).toBe(1)

    const countBefore = (await anon.rpc('get_return_count')).data
    const { data: theReturn } = await admin.from('returns').select('id').eq('claim_id', returned.claimId).single()

    const { data: prepared, error } = await admin.rpc('prepare_account_deletion', { p_user_id: leaving.id })
    if (error) throw error
    expect(prepared![0]).toMatchObject({ lost_reports: 1, open_chats: 1 })
    expect(await postStatus(theirChat.postId)).toBe('with_finder')
    expect(await postStatus(past.postId)).toBe('returned')
    const { data: told } = await admin.from('notifications').select('type, body').eq('user_id', keeper.id).eq('type', 'chat_closed')
    expect(told!.filter((n) => n.body.includes('deleted their account'))).toHaveLength(1)
    // The approved claim ended in the same step, so nothing is half-done if the next step fails.
    const { data: ended } = await admin.from('claims').select('status').eq('id', theirChat.claimId).single()
    expect(ended!.status).toBe('declined')

    const { data: files } = await admin.storage.from('found-photos').list(leaving.id)
    await admin.storage.from('found-photos').remove(files!.map((f) => `${leaving.id}/${f.name}`))
    const deleted = await admin.auth.admin.deleteUser(leaving.id)
    expect(deleted.error).toBeNull()

    expect((await admin.from('profiles').select('id').eq('id', leaving.id)).data).toHaveLength(0)
    expect((await admin.from('found_posts').select('id').eq('finder_id', leaving.id)).data).toHaveLength(0)
    expect((await admin.from('found_posts').select('id').eq('id', open.postId)).data).toHaveLength(0)
    expect((await admin.from('lost_reports').select('id').eq('owner_id', leaving.id)).data).toHaveLength(0)
    expect((await admin.from('claims').select('id').eq('claimant_id', leaving.id)).data).toHaveLength(0)
    expect((await admin.storage.from('found-photos').list(leaving.id)).data ?? []).toHaveLength(0)

    // The return is still there, with no person on it (both ids nulled, as P3 says).
    const { data: kept } = await admin.from('returns').select('finder_id, owner_id, owner_confirmed_at').eq('id', theReturn!.id).single()
    expect(kept).toMatchObject({ finder_id: null, owner_id: null })
    expect(kept!.owner_confirmed_at).not.toBeNull()
    expect((await anon.rpc('get_return_count')).data).toBe(countBefore)
  }, 90_000)
})
