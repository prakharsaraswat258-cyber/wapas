// @vitest-environment node
// Phase 05: claims and the inbox. Proves the database holds the rules: a
// claimant never reads the hidden answer or anyone else's claim, a stranger
// reads no claims, nobody writes claims or notifications directly, one retry
// only (C1), the claim limit pauses for 7 days (C2), approving one declines
// the others politely (C3), and only the approved claimant opens an ID-card photo.
// Runs against the dev project with throwaway @example.test users and its own
// is_sample block.
import { readFileSync } from 'node:fs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Database } from '@/lib/database.types'
import { loadEnvFiles, requireEnv } from '@/scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '@/scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])

type Client = SupabaseClient<Database>
type User = { id: string; client: Client }
const admin = createSeedClient()
const created: string[] = []
const tag = `claim-rls-${Date.now().toString(36)}`
const PHOTO = readFileSync('tests/fixtures/sample-bag-thumb.jpg')
const DAY_MS = 86_400_000
const DESK_NAME = `${tag} security desk`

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
  return { id: user.id, client }
}

const ids = {} as { block: string; desk: string; bottle: string; idCard: string }
let finder: User
let ownerA: User
let ownerB: User
let stranger: User

beforeAll(async () => {
  const { data: block, error: blockError } = await admin
    .from('blocks')
    .insert({ name: `Block ${tag}`, slug: tag, area: 'other', is_sample: true }, { defaultToNull: false })
    .select('id')
    .single()
  if (blockError) throw blockError
  ids.block = block.id
  const { data: desk, error: deskError } = await admin
    .from('desks')
    .insert(
      { block_id: ids.block, name: DESK_NAME, where_in_block: 'Ground floor', hours: '9 to 5', kind: 'security', permission_noted_on: '2026-11-01', is_sample: true },
      { defaultToNull: false },
    )
    .select('id')
    .single()
  if (deskError) throw deskError
  ids.desk = desk.id
  const { data: categories } = await admin.from('categories').select('id, slug')
  ids.bottle = categories!.find((c) => c.slug === 'water-bottle')!.id
  ids.idCard = categories!.find((c) => c.slug === 'id-card')!.id

  ;[finder, ownerA, ownerB, stranger] = await Promise.all([
    member('finder', 'Asha'),
    member('owner-a', 'Riya'),
    member('owner-b', 'Kabir'),
    member('stranger', 'Dev'),
  ])
})

afterAll(async () => {
  // Deleting the users deletes their posts, claims and notifications by cascade.
  await deleteTestUsers(admin, created)
  for (const bucket of ['found-photos', 'found-photos-private']) {
    for (const id of created) {
      const { data } = await admin.storage.from(bucket).list(id)
      if (data?.length) await admin.storage.from(bucket).remove(data.map((f) => `${id}/${f.name}`))
    }
  }
  await admin.from('found_posts').delete().eq('block_id', ids.block)
  await admin.from('desks').delete().eq('block_id', ids.block)
  await admin.from('blocks').delete().eq('id', ids.block)
})

/** A bottle (or ID card) posted by `who` through the normal posting function. */
async function postItem(who: User, kind: 'bottle' | 'id-card' = 'bottle') {
  const postId = crypto.randomUUID()
  const bucket = kind === 'id-card' ? 'found-photos-private' : 'found-photos'
  for (const name of [`${postId}.jpg`, `${postId}-thumb.jpg`]) {
    const { error } = await who.client.storage.from(bucket).upload(`${who.id}/${name}`, PHOTO, { contentType: 'image/jpeg' })
    if (error) throw error
  }
  const { data, error } = await who.client.rpc('create_found_post', {
    p_id: postId,
    p_category_id: kind === 'id-card' ? ids.idCard : ids.bottle,
    p_block_id: ids.block,
    p_room_spot: 'Room 302',
    p_status: 'with_finder',
    p_desk_id: null as unknown as string,
    p_hidden_question: kind === 'id-card' ? '' : 'What sticker is on it?',
    p_answer: kind === 'id-card' ? '' : 'A green frog',
    p_id_initial: kind === 'id-card' ? 'P' : '',
    p_seconds_to_post: 30,
  })
  if (error) throw error
  return { id: postId, shortId: data![0].post_short_id, photoPath: `${who.id}/${postId}.jpg` }
}

async function claimIt(who: User, shortId: string, answer = 'A frog sticker', note = '') {
  return who.client.rpc('submit_claim', { p_short_id: shortId, p_answer: answer, p_note: note })
}

async function claimRow(claimId: string) {
  const { data, error } = await admin.from('claims').select('*').eq('id', claimId).single()
  if (error) throw error
  return data
}

async function inbox(who: User) {
  const { data, error } = await who.client.from('notifications').select('type, title, body, link, read_at').order('created_at')
  if (error) throw error
  return data
}

describe('who can read what', () => {
  let post: Awaited<ReturnType<typeof postItem>>
  let claimA: string
  let claimB: string

  beforeAll(async () => {
    post = await postItem(finder)
    const a = await claimIt(ownerA, post.shortId, 'A frog sticker', 'Lost it after the 9 am lecture')
    const b = await claimIt(ownerB, post.shortId, 'A cat sticker')
    if (a.error) throw a.error
    if (b.error) throw b.error
    claimA = a.data![0].claim_id
    claimB = b.data![0].claim_id
  })

  test('a claimant sees the hidden question, never the answer', async () => {
    const { data, error } = await ownerA.client.rpc('get_claim_question', { p_short_id: post.shortId })
    expect(error).toBeNull()
    expect(data).toEqual([{ is_own: false, is_id_card: false, question: 'What sticker is on it?', finder_first_name: 'Asha' }])
    expect(JSON.stringify(data)).not.toContain('green frog')
    const { data: secrets } = await ownerA.client.from('found_post_secrets').select('answer').eq('found_post_id', post.id)
    expect(secrets).toEqual([])
    const { data: posts } = await ownerA.client.from('found_posts').select('id').eq('id', post.id)
    expect(posts).toEqual([])
  })

  test('a claimant reads only their own claim', async () => {
    const { data } = await ownerA.client.from('claims').select('id, answer').eq('found_post_id', post.id)
    expect(data).toEqual([{ id: claimA, answer: 'A frog sticker' }])
    const { data: mine } = await ownerA.client.rpc('get_my_claims', { p_short_id: post.shortId })
    expect(mine!.map((c) => c.id)).toEqual([claimA])
    expect(JSON.stringify(mine)).not.toContain('A cat sticker')
    expect(JSON.stringify(mine)).not.toContain('green frog')
    const { data: viaFinderView } = await ownerA.client.rpc('get_post_claims', { p_post_id: post.id })
    expect(viaFinderView).toEqual([])
  })

  test('a stranger reads no claims, and anon is refused', async () => {
    const { data } = await stranger.client.from('claims').select('id').eq('found_post_id', post.id)
    expect(data).toEqual([])
    const { data: viaFunction } = await stranger.client.rpc('get_post_claims', { p_post_id: post.id })
    expect(viaFunction).toEqual([])
    const anonRead = await anon.from('claims').select('id')
    expect(anonRead.error?.code).toBe('42501')
    const anonRpc = await anon.rpc('get_claim_question', { p_short_id: post.shortId })
    expect(anonRpc.error?.code).toBe('42501')
  })

  test('the finder sees every claim with first names, and the inbox says so', async () => {
    const { data } = await finder.client.rpc('get_post_claims', { p_post_id: post.id })
    expect(data!.map((c) => [c.claimant_first_name, c.answer, c.note])).toEqual([
      ['Riya', 'A frog sticker', 'Lost it after the 9 am lecture'],
      ['Kabir', 'A cat sticker', null],
    ])
    const finderInbox = await inbox(finder)
    const received = finderInbox.filter((n) => n.link === `/me/found/${post.shortId}`)
    expect(received).toHaveLength(2)
    expect(received[0]).toMatchObject({ type: 'claim_received', title: 'Someone claimed your bottle', read_at: null })
  })

  test('nobody writes claims or notifications directly', async () => {
    const insertClaim = await ownerA.client
      .from('claims')
      .insert({ found_post_id: post.id, claimant_id: ownerA.id, answer: 'x', attempt: 2 })
    expect(insertClaim.error?.code).toBe('42501')
    const approveSelf = await ownerA.client.from('claims').update({ status: 'approved' }).eq('id', claimA)
    expect(approveSelf.error?.code).toBe('42501')
    const fake = await ownerA.client
      .from('notifications')
      .insert({ user_id: ownerB.id, type: 'claim_approved', title: 'Fake', body: 'Fake', link: '/' })
    expect(fake.error?.code).toBe('42501')
    const retitle = await finder.client.from('notifications').update({ title: 'Changed' }).eq('user_id', finder.id)
    expect(retitle.error?.code).toBe('42501')
    const unpause = await ownerA.client.from('profiles').update({ claims_paused_until: null }).eq('id', ownerA.id)
    expect(unpause.error?.code).toBe('42501')
  })

  test('users read and mark only their own notifications', async () => {
    const { data: others } = await stranger.client.from('notifications').select('id').eq('user_id', finder.id)
    expect(others).toEqual([])
    const { data: marked } = await stranger.client
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', finder.id)
      .select('id')
    expect(marked).toEqual([])
    const { data: own, error } = await finder.client
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .is('read_at', null)
      .select('id')
    expect(error).toBeNull()
    expect(own!.length).toBeGreaterThanOrEqual(2)
  })

  test('only the finder decides, and the finder can ask one follow-up', async () => {
    const byClaimant = await ownerA.client.rpc('approve_claim', { p_claim_id: claimA })
    expect(byClaimant.error?.code).toBe('P0002')
    const byStranger = await stranger.client.rpc('reject_claim', { p_claim_id: claimA })
    expect(byStranger.error?.code).toBe('P0002')

    expect((await finder.client.rpc('ask_follow_up', { p_claim_id: claimB, p_question: 'What colour is the lid?' })).error).toBeNull()
    const twice = await finder.client.rpc('ask_follow_up', { p_claim_id: claimB, p_question: 'And the base?' })
    expect(twice.error?.code).toBe('23514')
    const byOther = await ownerA.client.rpc('answer_follow_up', { p_claim_id: claimB, p_answer: 'Blue' })
    expect(byOther.error?.code).toBe('P0002')
    expect((await ownerB.client.rpc('answer_follow_up', { p_claim_id: claimB, p_answer: 'Blue' })).error).toBeNull()
    expect(await claimRow(claimB)).toMatchObject({ status: 'pending', follow_up_question: 'What colour is the lid?', follow_up_answer: 'Blue' })
    const again = await ownerB.client.rpc('answer_follow_up', { p_claim_id: claimB, p_answer: 'Green' })
    expect(again.error?.code).toBe('23514')
  })

  test('approving one claim declines the other politely and marks the post claimed (rule C3)', async () => {
    expect((await finder.client.rpc('approve_claim', { p_claim_id: claimA })).error).toBeNull()

    expect(await claimRow(claimA)).toMatchObject({ status: 'approved' })
    const b = await claimRow(claimB)
    expect(b.status).toBe('declined')
    expect(b.decision_note).toBe(`Someone else answered the finder's question. If you think it's yours, check ${DESK_NAME}.`)
    const { data: row } = await admin.from('found_posts').select('status').eq('id', post.id).single()
    expect(row!.status).toBe('claimed')

    const bInbox = (await inbox(ownerB)).filter((n) => n.type === 'claim_declined')
    expect(bInbox).toEqual([
      expect.objectContaining({ title: 'About the bottle you claimed', body: b.decision_note, link: `/item/${post.shortId}/claim` }),
    ])
    const aInbox = (await inbox(ownerA)).filter((n) => n.type === 'claim_approved')
    expect(aInbox[0]).toMatchObject({ title: "Asha says it's yours" })

    // Decided: no second approval, and no new claims on a claimed item.
    expect((await finder.client.rpc('approve_claim', { p_claim_id: claimB })).error?.code).toBe('23514')
    expect((await claimIt(stranger, post.shortId)).error?.code).toBe('23514')
  })
})

describe('one retry after a rejection (rule C1)', () => {
  test('a rejected claimant may try once more, then never again', async () => {
    const post = await postItem(finder)
    const first = await claimIt(stranger, post.shortId, 'A star sticker')
    expect(first.error).toBeNull()
    expect((await claimIt(stranger, post.shortId, 'Same again')).error?.message).toBe("You've already claimed this item.")
    expect((await finder.client.rpc('reject_claim', { p_claim_id: first.data![0].claim_id })).error).toBeNull()
    const firstRow = await claimRow(first.data![0].claim_id)
    expect(firstRow.decision_note).toBe(
      `Asha doesn't think this one is yours. If you're sure, you can try once more with a different detail, or check ${DESK_NAME}.`,
    )

    const second = await claimIt(stranger, post.shortId, 'A moon sticker')
    expect(second.error).toBeNull()
    expect((await claimRow(second.data![0].claim_id)).attempt).toBe(2)
    expect((await finder.client.rpc('reject_claim', { p_claim_id: second.data![0].claim_id })).error).toBeNull()

    const third = await claimIt(stranger, post.shortId, 'A sun sticker')
    expect(third.error?.code).toBe('23514')
    expect(third.error?.message).toBe("You've already tried twice for this item.")
  })

  test('nobody claims their own post or an item at a desk (rule C7)', async () => {
    const post = await postItem(finder)
    expect((await claimIt(finder, post.shortId)).error?.message).toBe('This is your own post.')
    const { data: own } = await finder.client.rpc('get_claim_question', { p_short_id: post.shortId })
    expect(own).toEqual([{ is_own: true, is_id_card: false, question: null, finder_first_name: null }])

    const pending = await claimIt(ownerA, post.shortId)
    expect(pending.error).toBeNull()
    // "Can't tell?": the finder drops it at the desk; the open claim ends with a note naming the desk.
    const { error } = await finder.client.rpc('update_found_post', {
      p_id: post.id, p_room_spot: 'Room 302', p_status: 'at_desk', p_desk_id: ids.desk, p_hidden_question: '', p_answer: '',
    })
    expect(error).toBeNull()
    expect(await claimRow(pending.data![0].claim_id)).toMatchObject({
      status: 'declined',
      decision_note: `Asha left it at ${DESK_NAME}. Bring your ID, and the desk will check it's yours.`,
    })
    expect((await claimIt(ownerB, post.shortId)).error?.code).toBe('23514')
    const { data: noQuestion } = await ownerB.client.rpc('get_claim_question', { p_short_id: post.shortId })
    expect(noQuestion).toEqual([])

    // Back with the finder: the declined claim didn't use up ownerA's try.
    const back = await finder.client.rpc('update_found_post', {
      p_id: post.id, p_room_spot: 'Room 302', p_status: 'with_finder', p_desk_id: null as unknown as string, p_hidden_question: '', p_answer: '',
    })
    expect(back.error).toBeNull()
    const again = await claimIt(ownerA, post.shortId, 'A frog sticker, again')
    expect(again.error).toBeNull()
    expect((await claimRow(again.data![0].claim_id)).attempt).toBe(1)
  })

  test('deleting a post tells everyone with an open or approved claim', async () => {
    const post = await postItem(finder)
    const pending = await claimIt(ownerB, post.shortId, 'A frog')
    expect(pending.error).toBeNull()
    const { error } = await finder.client.from('found_posts').delete().eq('id', post.id)
    expect(error).toBeNull()
    const ended = (await inbox(ownerB)).filter((n) => n.type === 'claim_ended')
    expect(ended).toEqual([
      expect.objectContaining({
        title: 'About the bottle you claimed',
        body: `Asha took this post down, so your claim has ended. If it's yours, check ${DESK_NAME}.`,
        link: '/me?tab=claims',
      }),
    ])
  })
})

describe('posts nobody can review', () => {
  test('a founder-seeded post with no finder account takes no in-app claims', async () => {
    const { data: seeded, error } = await admin
      .from('found_posts')
      .insert({
        category_id: ids.bottle,
        block_id: ids.block,
        found_at: new Date().toISOString(),
        closes_at: new Date(Date.now() + 60 * DAY_MS).toISOString(),
        status: 'with_finder',
        seeded_by_founder: true,
        is_sample: true,
      })
      .select('short_id')
      .single()
    if (error) throw error
    const { data: question } = await ownerA.client.rpc('get_claim_question', { p_short_id: seeded.short_id })
    expect(question).toEqual([])
    const claim = await claimIt(ownerA, seeded.short_id)
    expect(claim.error?.code).toBe('23514')
  })
})

describe('claim limits (rule C2)', () => {
  test('a 4th open claim is refused and pauses claiming for 7 days', async () => {
    const shopper = await member('shopper', 'Neel')
    const posts = await Promise.all([1, 2, 3, 4].map(() => postItem(finder)))
    for (const p of posts.slice(0, 3)) expect((await claimIt(shopper, p.shortId)).error).toBeNull()

    const before = Date.now()
    const fourth = await claimIt(shopper, posts[3].shortId)
    expect(fourth.error).toBeNull()
    expect(fourth.data![0]).toMatchObject({ outcome: 'limit', claim_id: null })
    const pausedUntil = new Date(fourth.data![0].paused_until).getTime()
    expect(Math.abs(pausedUntil - (before + 7 * DAY_MS))).toBeLessThan(60_000)

    const { data: profile } = await admin.from('profiles').select('claims_paused_until').eq('id', shopper.id).single()
    expect(new Date(profile!.claims_paused_until!).getTime()).toBe(pausedUntil)
    const { count } = await admin.from('claims').select('id', { count: 'exact', head: true }).eq('found_post_id', posts[3].id)
    expect(count).toBe(0)
    const { data: log } = await admin
      .from('activity_log')
      .select('action, target_id')
      .eq('actor_id', shopper.id)
      .eq('action', 'claim_limit_reached')
    expect(log).toEqual([{ action: 'claim_limit_reached', target_id: posts[3].id }])

    // Phase 08: the hit also raises a founder alert, for the founder's email.
    const { data: alerts } = await admin.from('founder_alerts').select('kind, emailed_at').eq('found_post_id', posts[3].id)
    expect(alerts).toEqual([{ kind: 'claim_limit_reached', emailed_at: null }])
    await admin.from('founder_alerts').delete().eq('found_post_id', posts[3].id)

    // Withdrawing doesn't lift the pause.
    const { data: open } = await shopper.client.from('claims').select('id').eq('found_post_id', posts[0].id).single()
    expect((await shopper.client.rpc('withdraw_claim', { p_claim_id: open!.id })).error).toBeNull()
    const again = await claimIt(shopper, posts[3].shortId)
    expect(again.data![0]).toMatchObject({ outcome: 'paused', claim_id: null })
  })
})

describe('ID-card photos (rule PO2)', () => {
  test('only the finder and the approved claimant can open the photo', async () => {
    const card = await postItem(finder, 'id-card')
    const { data: question } = await ownerA.client.rpc('get_claim_question', { p_short_id: card.shortId })
    expect(question).toEqual([{ is_own: false, is_id_card: true, question: null, finder_first_name: 'Asha' }])

    const a = await claimIt(ownerA, card.shortId, 'Priya Sharma')
    const b = await claimIt(ownerB, card.shortId, 'Pooja Verma')
    expect(a.error).toBeNull()
    expect(b.error).toBeNull()
    const { data: before } = await ownerA.client.rpc('get_my_claims', { p_short_id: card.shortId })
    expect(before![0].photo_path).toBeNull()
    const early = await ownerA.client.storage.from('found-photos-private').createSignedUrl(card.photoPath, 60)
    expect(early.data).toBeNull()

    expect((await finder.client.rpc('approve_claim', { p_claim_id: a.data![0].claim_id })).error).toBeNull()
    const { data: after } = await ownerA.client.rpc('get_my_claims', { p_short_id: card.shortId })
    expect(after![0].photo_path).toBe(card.photoPath)
    const approved = await ownerA.client.storage.from('found-photos-private').createSignedUrl(card.photoPath, 60)
    expect(approved.error).toBeNull()
    expect(approved.data?.signedUrl).toContain('/storage/v1/object/sign/')
    const declined = await ownerB.client.storage.from('found-photos-private').createSignedUrl(card.photoPath, 60)
    expect(declined.data).toBeNull()
    const outsider = await stranger.client.storage.from('found-photos-private').createSignedUrl(card.photoPath, 60)
    expect(outsider.data).toBeNull()
  })
})
