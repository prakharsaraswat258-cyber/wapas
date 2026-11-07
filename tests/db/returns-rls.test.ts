// @vitest-environment node
// Phase 07: returns, points and badges. Proves the database holds the rules:
// either side marks a return (RT1); only the owner's confirmation counts and
// earns points (RT2, R1); a second confirm changes nothing; the same pair in
// 30 days earns 0 (R3); a first badge (R2); "not yet" tells the founder and
// keeps the item open (RT4); nobody writes returns, badges or points directly;
// and the public count is owner-confirmed returns only (promise 5).
// Runs against the dev project with throwaway @example.test users and its own
// is_sample block. Return rows it makes are deleted afterwards, so the dev
// count isn't inflated.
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
const returnIds: string[] = []
const tag = `returns-rls-${Date.now().toString(36)}`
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

const ids = {} as { block: string; bottle: string }
let finder: User
let owner: User
let stranger: User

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
  ;[finder, owner, stranger] = await Promise.all([member('finder', 'Asha'), member('owner', 'Riya'), member('stranger', 'Dev')])
})

afterAll(async () => {
  // Test returns would otherwise stay as anonymous rows in the public count.
  const { data: rows } = await admin.from('returns').select('id').in('finder_id', created)
  const all = [...new Set([...returnIds, ...(rows ?? []).map((r) => r.id)])]
  if (all.length) await admin.from('returns').delete().in('id', all)
  await admin.from('founder_alerts').delete().eq('kind', 'return_disputed').in('meta->>finder_id', created)
  await deleteTestUsers(admin, created)
  for (const id of created) {
    const { data } = await admin.storage.from('found-photos').list(id)
    if (data?.length) await admin.storage.from('found-photos').remove(data.map((f) => `${id}/${f.name}`))
  }
  await admin.from('found_posts').delete().eq('block_id', ids.block)
  await admin.from('blocks').delete().eq('id', ids.block)
})

/** `from` posts a bottle, `to` claims it, `from` approves. */
async function approvedClaim(from: User = finder, to: User = owner) {
  const postId = crypto.randomUUID()
  for (const name of [`${postId}.jpg`, `${postId}-thumb.jpg`]) {
    const { error } = await from.client.storage.from('found-photos').upload(`${from.id}/${name}`, PHOTO, { contentType: 'image/jpeg' })
    if (error) throw error
  }
  const { data: post, error } = await from.client.rpc('create_found_post', {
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
  const shortId = post![0].post_short_id
  const claim = await to.client.rpc('submit_claim', { p_short_id: shortId, p_answer: 'A frog sticker', p_note: '' })
  if (claim.error) throw claim.error
  const claimId = claim.data![0].claim_id!
  const approve = await from.client.rpc('approve_claim', { p_claim_id: claimId })
  if (approve.error) throw approve.error
  return { postId, shortId, claimId }
}

async function count() {
  const { data, error } = await anon.rpc('get_return_count')
  if (error) throw error
  return data
}

async function points(who: User) {
  const { data } = await admin.from('profiles').select('points').eq('id', who.id).single()
  return data!.points
}

async function postStatus(postId: string) {
  const { data } = await admin.from('found_posts').select('status').eq('id', postId).single()
  return data!.status
}

async function returnOf(claimId: string) {
  const { data } = await admin.from('returns').select('*').eq('claim_id', claimId).maybeSingle()
  if (data) returnIds.push(data.id)
  return data
}

describe('a full return', () => {
  let item: Awaited<ReturnType<typeof approvedClaim>>

  beforeAll(async () => {
    item = await approvedClaim()
  })

  test('a stranger can neither mark nor confirm it', async () => {
    for (const fn of ['mark_returned', 'confirm_return', 'dispute_return'] as const) {
      const { error } = await stranger.client.rpc(fn, { p_claim_id: item.claimId })
      expect(error?.code, fn).toBe('P0002')
    }
    const anonMark = await anon.rpc('mark_returned', { p_claim_id: item.claimId })
    expect(anonMark.error?.code).toBe('42501')
  })

  test('the finder marks it returned: the owner is asked, nothing counts yet', async () => {
    const before = await count()
    const { data, error } = await finder.client.rpc('mark_returned', { p_claim_id: item.claimId })
    expect(error).toBeNull()
    expect(data![0]).toMatchObject({ outcome: 'asked', points_given: 0 })
    expect(await count()).toBe(before)
    expect(await postStatus(item.postId)).toBe('claimed')

    const { data: alerts } = await owner.client.from('notifications').select('type, title, link').eq('type', 'return_marked')
    expect(alerts).toContainEqual({ type: 'return_marked', title: 'Asha says your bottle is back with you', link: `/chat/${item.claimId}` })

    // The finder can't confirm their own handover or thank themselves.
    expect((await finder.client.rpc('confirm_return', { p_claim_id: item.claimId })).error?.code).toBe('23514')
    expect((await finder.client.rpc('send_thank_you', { p_claim_id: item.claimId, p_text: 'Me' })).error?.code).toBe('23514')
    // Marking twice changes nothing.
    const again = await finder.client.rpc('mark_returned', { p_claim_id: item.claimId })
    expect(again.data![0].outcome).toBe('asked')
  })

  test('the owner confirms: count +1, post returned, 10 points, first badge', async () => {
    const before = await count()
    const pointsBefore = await points(finder)
    const { data, error } = await owner.client.rpc('confirm_return', { p_claim_id: item.claimId })
    expect(error).toBeNull()
    expect(data![0]).toMatchObject({ outcome: 'confirmed', points_given: 10, badge_level: 1 })
    expect(await count()).toBe(before + 1)
    expect(await postStatus(item.postId)).toBe('returned')
    expect(await points(finder)).toBe(pointsBefore + 10)

    const { data: badges } = await finder.client.from('badges').select('level')
    expect(badges).toEqual([{ level: 1 }])
    const row = await returnOf(item.claimId)
    expect(row).toMatchObject({ marked_by: 'finder', points_given: 10, badge_level: 1, disputed: false, finder_id: finder.id, owner_id: owner.id })
    expect(row!.owner_confirmed_at).not.toBeNull()

    const { data: alerts } = await finder.client.from('notifications').select('title').eq('type', 'return_confirmed')
    expect(alerts).toContainEqual({ title: 'Riya got it back' })
    const { data: log } = await admin.from('activity_log').select('action').eq('target_id', item.postId).like('action', 'return_%')
    expect(log!.map((l) => l.action).sort()).toEqual(['return_confirmed', 'return_marked'])
  })

  test('a second confirm (or a double tap) does not change the count or points', async () => {
    const before = await count()
    const pointsBefore = await points(finder)
    const [a, b] = await Promise.all([
      owner.client.rpc('confirm_return', { p_claim_id: item.claimId }),
      owner.client.rpc('mark_returned', { p_claim_id: item.claimId }),
    ])
    expect(a.data![0].outcome).toBe('already')
    expect(b.data![0].outcome).toBe('already')
    expect(await count()).toBe(before)
    expect(await points(finder)).toBe(pointsBefore)
  })

  test('the owner sends one thank-you of up to 140 characters', async () => {
    expect((await owner.client.rpc('send_thank_you', { p_claim_id: item.claimId, p_text: 'x'.repeat(141) })).error?.code).toBe('23514')
    expect((await owner.client.rpc('send_thank_you', { p_claim_id: item.claimId, p_text: '   ' })).error?.code).toBe('23514')
    const sent = await owner.client.rpc('send_thank_you', { p_claim_id: item.claimId, p_text: '  You saved my day.  ' })
    expect(sent.error).toBeNull()
    const again = await owner.client.rpc('send_thank_you', { p_claim_id: item.claimId, p_text: 'Twice' })
    expect(again.error?.message).toBe("You've already said thanks.")

    // Both people read the row; a stranger doesn't.
    for (const who of [finder, owner]) {
      const { data } = await who.client.from('returns').select('thank_you').eq('claim_id', item.claimId).single()
      expect(data!.thank_you).toBe('You saved my day.')
    }
    const { data: hidden } = await stranger.client.from('returns').select('id').eq('claim_id', item.claimId)
    expect(hidden).toEqual([])
  })
})

describe('two confirms at the same moment', () => {
  test('count once and pay once', async () => {
    const item = await approvedClaim(finder, stranger)
    const before = await count()
    const pointsBefore = await points(finder)
    const results = await Promise.all([
      stranger.client.rpc('confirm_return', { p_claim_id: item.claimId }),
      stranger.client.rpc('confirm_return', { p_claim_id: item.claimId }),
      stranger.client.rpc('mark_returned', { p_claim_id: item.claimId }),
    ])
    for (const r of results) expect(r.error).toBeNull()
    expect(results.map((r) => r.data![0].outcome).sort()).toEqual(['already', 'already', 'confirmed'])
    expect(await count()).toBe(before + 1)
    expect(await points(finder)).toBe(pointsBefore + 10)
    await returnOf(item.claimId)
  })
})

describe('points and badges are server-only', () => {
  test('a client cannot change points or write badges or returns', async () => {
    const pointsUpdate = await finder.client.from('profiles').update({ points: 1000 }).eq('id', finder.id)
    expect(pointsUpdate.error?.code).toBe('42501')
    const badge = await finder.client.from('badges').insert({ person_id: finder.id, level: 25 })
    expect(badge.error?.code).toBe('42501')
    const fakeReturn = await finder.client
      .from('returns')
      .insert({ finder_id: finder.id, owner_id: owner.id, marked_by: 'owner', owner_confirmed_at: new Date().toISOString(), points_given: 10 })
    expect(fakeReturn.error?.code).toBe('42501')
    const edit = await owner.client.from('returns').update({ points_given: 10 }).eq('owner_id', owner.id)
    expect(edit.error?.code).toBe('42501')
    const alert = await finder.client.from('founder_alerts').select('id')
    expect(alert.error?.code).toBe('42501')
    for (const table of ['returns', 'badges', 'founder_alerts'] as const) {
      const { error } = await anon.from(table).select('*').limit(1)
      expect(error?.code, table).toBe('42501')
    }
    const { data: badges } = await finder.client.from('badges').select('level')
    expect(badges!.some((b) => b.level === 25)).toBe(false)
  })
})

describe('the same pair again (R3)', () => {
  test('a second return between the same two people in 30 days counts but earns 0 points', async () => {
    const item = await approvedClaim()
    const before = await count()
    const pointsBefore = await points(finder)
    // The owner taps first this time: that is the confirmation.
    const { data, error } = await owner.client.rpc('mark_returned', { p_claim_id: item.claimId })
    expect(error).toBeNull()
    expect(data![0]).toMatchObject({ outcome: 'confirmed', points_given: 0, badge_level: null })
    expect(await count()).toBe(before + 1)
    expect(await points(finder)).toBe(pointsBefore)
    expect(await returnOf(item.claimId)).toMatchObject({ marked_by: 'owner', points_given: 0 })
  })

  test('the other way round counts as the same pair', async () => {
    const item = await approvedClaim(owner, finder)
    const pointsBefore = await points(owner)
    const { data } = await finder.client.rpc('confirm_return', { p_claim_id: item.claimId })
    expect(data![0]).toMatchObject({ outcome: 'confirmed', points_given: 0 })
    expect(await points(owner)).toBe(pointsBefore)
    await returnOf(item.claimId)
  })
})

describe('"Not yet" (RT4)', () => {
  test('the founder is told, the item stays open, and nothing counts', async () => {
    const item = await approvedClaim()
    await finder.client.rpc('mark_returned', { p_claim_id: item.claimId })
    // Only the owner answers, and only after the finder has marked it.
    expect((await finder.client.rpc('dispute_return', { p_claim_id: item.claimId })).error?.code).toBe('23514')
    const before = await count()
    const { error } = await owner.client.rpc('dispute_return', { p_claim_id: item.claimId })
    expect(error).toBeNull()
    expect(await count()).toBe(before)
    expect(await postStatus(item.postId)).toBe('claimed')
    expect(await returnOf(item.claimId)).toMatchObject({ disputed: true, owner_confirmed_at: null })

    const { data: alerts } = await admin.from('founder_alerts').select('kind, meta').eq('found_post_id', item.postId)
    expect(alerts).toHaveLength(1)
    expect(alerts![0]).toMatchObject({ kind: 'return_disputed', meta: { claim_id: item.claimId, finder_id: finder.id, owner_id: owner.id } })
    const { data: told } = await finder.client.from('notifications').select('body').eq('type', 'return_disputed')
    expect(told).toContainEqual({ body: "We've let the founder know; they'll email you both." })
    const { data: log } = await admin.from('activity_log').select('action').eq('target_id', item.postId).eq('action', 'return_disputed')
    expect(log).toHaveLength(1)

    // Saying it twice doesn't alert twice; the finder marking again stays disputed.
    await owner.client.rpc('dispute_return', { p_claim_id: item.claimId })
    const { data: still } = await admin.from('founder_alerts').select('id').eq('found_post_id', item.postId)
    expect(still).toHaveLength(1)
    const again = await finder.client.rpc('mark_returned', { p_claim_id: item.claimId })
    expect(again.data![0].outcome).toBe('disputed')

    // The chat stays open, and the owner can still confirm once they have it.
    const { data: chat } = await owner.client.rpc('get_chat', { p_claim_id: item.claimId })
    expect(chat![0].claim_status).toBe('approved')
    const confirm = await owner.client.rpc('confirm_return', { p_claim_id: item.claimId })
    expect(confirm.data![0].outcome).toBe('confirmed')
    expect(await count()).toBe(before + 1)
  })
})

describe('the public count', () => {
  test('anyone can read it, and it never drops when a returned post is deleted', async () => {
    const item = await approvedClaim()
    await owner.client.rpc('confirm_return', { p_claim_id: item.claimId })
    const row = await returnOf(item.claimId)
    const before = await count()
    expect(before).toBeGreaterThan(0)
    const { error } = await finder.client.from('found_posts').delete().eq('id', item.postId)
    expect(error).toBeNull()
    expect(await count()).toBe(before)
    const { data } = await admin.from('returns').select('found_post_id, claim_id, owner_confirmed_at').eq('id', row!.id).single()
    expect(data).toMatchObject({ found_post_id: null, claim_id: null })
    expect(data!.owner_confirmed_at).not.toBeNull()
  })
})

describe('Realtime', () => {
  test('the owner\'s open chat hears when the finder marks it returned', async () => {
    const item = await approvedClaim()
    await owner.client.realtime.setAuth()
    const heard: unknown[] = []
    const channel = owner.client.channel(`chat:${item.claimId}`, { config: { private: true } })
    const status = await new Promise<string>((resolve) => {
      const timer = setTimeout(() => resolve('TIMED_OUT'), 15_000)
      channel
        .on('broadcast', { event: 'handover' }, ({ payload }) => heard.push(payload))
        .subscribe((s) => {
          if (s === 'SUBSCRIBED' || s === 'CHANNEL_ERROR') {
            clearTimeout(timer)
            resolve(s)
          }
        })
    })
    try {
      expect(status).toBe('SUBSCRIBED')
      expect((await finder.client.rpc('mark_returned', { p_claim_id: item.claimId })).error).toBeNull()
      const started = Date.now()
      while (heard.length === 0 && Date.now() - started < 10_000) await new Promise((r) => setTimeout(r, 200))
      // The claim id (Realtime adds a message id): each screen re-reads what it may see.
      expect(heard[0]).toMatchObject({ claim_id: item.claimId })
    } finally {
      await owner.client.removeChannel(channel)
      await returnOf(item.claimId)
    }
  }, 60_000)
})

describe('review fixes', () => {
  test('confirming after "Not yet" closes the founder alert', async () => {
    const item = await approvedClaim()
    await finder.client.rpc('mark_returned', { p_claim_id: item.claimId })
    await owner.client.rpc('dispute_return', { p_claim_id: item.claimId })
    await owner.client.rpc('confirm_return', { p_claim_id: item.claimId })
    const { data } = await admin.from('founder_alerts').select('resolved_at').eq('found_post_id', item.postId)
    expect(data).toHaveLength(1)
    expect(data![0].resolved_at).not.toBeNull()
    await returnOf(item.claimId)
  })

  test('a return the founder removes (R5) stops counting and cannot be confirmed again', async () => {
    const helper = await member('helper', 'Kabir')
    const item = await approvedClaim(helper, owner)
    await owner.client.rpc('confirm_return', { p_claim_id: item.claimId })
    const row = await returnOf(item.claimId)
    const before = await count()
    await admin.from('returns').update({ removed_at: new Date().toISOString() }).eq('id', row!.id)
    expect(await count()).toBe(before - 1)
    const again = await owner.client.rpc('confirm_return', { p_claim_id: item.claimId })
    expect(again.data![0].outcome).toBe('already')
    expect(await count()).toBe(before - 1)
    // Still blocks points for the same pair (R3).
    const next = await approvedClaim(helper, owner)
    const { data } = await owner.client.rpc('confirm_return', { p_claim_id: next.claimId })
    expect(data![0]).toMatchObject({ outcome: 'confirmed', points_given: 0, badge_level: null })
    await returnOf(next.claimId)
  })

  test('a banned finder earns no points or badge; the return still counts', async () => {
    const banned = await member('banned', 'Meera')
    const item = await approvedClaim(banned, owner)
    await admin.from('profiles').update({ status: 'banned' }).eq('id', banned.id)
    const before = await count()
    const { data, error } = await owner.client.rpc('confirm_return', { p_claim_id: item.claimId })
    expect(error).toBeNull()
    expect(data![0]).toMatchObject({ outcome: 'confirmed', points_given: 0, badge_level: null })
    expect(await count()).toBe(before + 1)
    expect(await points(banned)).toBe(0)
    const { data: badges } = await admin.from('badges').select('level').eq('person_id', banned.id)
    expect(badges).toEqual([])
    await returnOf(item.claimId)
  })

  test('deleting an account leaves its returns as an anonymous count (P3)', async () => {
    const leaver = await member('leaver', 'Ishaan')
    const item = await approvedClaim(leaver, owner)
    await owner.client.rpc('confirm_return', { p_claim_id: item.claimId })
    await owner.client.rpc('send_thank_you', { p_claim_id: item.claimId, p_text: 'Thanks!' })
    const row = await returnOf(item.claimId)
    const before = await count()
    await deleteTestUsers(admin, [leaver.id])
    expect(await count()).toBe(before)
    const { data } = await admin.from('returns').select('finder_id, owner_id, thank_you, owner_confirmed_at').eq('id', row!.id).single()
    expect(data).toMatchObject({ finder_id: null, owner_id: null, thank_you: null })
    expect(data!.owner_confirmed_at).not.toBeNull()
  })
})
