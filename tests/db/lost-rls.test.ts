// @vitest-environment node
// Phase 09: lost reports and matching. Proves the database holds the rules:
// nobody but the owner reads a lost report or its description (not anon, not
// another user, not "Looking for", not the search); L2's limit of 3; L3 in SQL
// (neighbour block, non-neighbour, the window + 2 days edge); a new post alerts
// the matching owner at once (L4); and the finder sees a claimant's description
// only when it was written before the post.
// Runs against the dev project with throwaway @example.test users and its own
// is_sample blocks.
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
const tag = `lost-rls-${Date.now().toString(36)}`
const PHOTO = readFileSync('tests/fixtures/sample-bag-thumb.jpg')
const SECRET = 'Green frog sticker under the lid'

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

// Block A lists B as a neighbour (one-sided on purpose); C is nowhere near.
const ids = {} as { a: string; b: string; c: string; bottle: string; phone: string; aName: string; bName: string }
let owner: User
let finder: User
let busy: User
let late: User
let stranger: User
const today = kolkataDayKey(new Date())
const yesterday = addDays(today, -1)

beforeAll(async () => {
  const { data: blocks, error: blockError } = await admin
    .from('blocks')
    .insert(
      [
        { name: `A ${tag}`, slug: `${tag}-a`, area: 'other', is_sample: true, neighbour_slugs: [`${tag}-b`] },
        { name: `B ${tag}`, slug: `${tag}-b`, area: 'other', is_sample: true },
        { name: `C ${tag}`, slug: `${tag}-c`, area: 'other', is_sample: true },
      ],
      { defaultToNull: false },
    )
    .select('id, slug, name')
  if (blockError) throw blockError
  const bySlug = (s: string) => blocks.find((b) => b.slug === `${tag}-${s}`)!
  ids.a = bySlug('a').id
  ids.b = bySlug('b').id
  ids.c = bySlug('c').id
  ids.aName = bySlug('a').name
  ids.bName = bySlug('b').name
  const { data: categories } = await admin.from('categories').select('id, slug')
  ids.bottle = categories!.find((c) => c.slug === 'water-bottle')!.id
  ids.phone = categories!.find((c) => c.slug === 'phone')!.id
  ;[owner, finder, busy, late, stranger] = await Promise.all([
    member('lost-owner', 'Riya'),
    member('lost-finder', 'Asha'),
    member('lost-busy', 'Kabir'),
    member('lost-late', 'Meera'),
    member('lost-stranger', 'Dev'),
  ])
})

afterAll(async () => {
  // Deleting the users deletes their posts, reports, matches, claims and alerts by cascade.
  await deleteTestUsers(admin, created)
  for (const id of created) {
    const { data } = await admin.storage.from('found-photos').list(id)
    if (data?.length) await admin.storage.from('found-photos').remove(data.map((f) => `${id}/${f.name}`))
  }
  await admin.from('found_posts').delete().in('block_id', [ids.a, ids.b, ids.c])
  await admin.from('blocks').delete().in('id', [ids.a, ids.b, ids.c])
})

/** A bottle posted by `who` through the normal posting function (found now). */
async function postBottle(who: User, blockId: string) {
  const postId = crypto.randomUUID()
  for (const name of [`${postId}.jpg`, `${postId}-thumb.jpg`]) {
    const { error } = await who.client.storage.from('found-photos').upload(`${who.id}/${name}`, PHOTO, { contentType: 'image/jpeg' })
    if (error) throw error
  }
  const { data, error } = await who.client.rpc('create_found_post', {
    p_id: postId,
    p_category_id: ids.bottle,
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
  return { id: postId, shortId: data![0].post_short_id }
}

async function saveReport(who: User, blockIds: string[], from = yesterday, to = today, description = '', category = ids.bottle) {
  return who.client.rpc('save_lost_report', {
    p_category_id: category,
    p_block_ids: blockIds,
    p_lost_from: from,
    p_lost_to: to,
    p_description: description,
  })
}

async function alerts(who: User, type = 'lost_match') {
  const { data, error } = await who.client.from('notifications').select('title, body, link').eq('type', type)
  if (error) throw error
  return data
}

let reportId: string
let matchedPost: { id: string; shortId: string }

describe('saving a lost report', () => {
  test('the owner saves one (L1) and reads it back with its description', async () => {
    const { data, error } = await saveReport(owner, [ids.a], yesterday, today, `  ${SECRET}  `)
    expect(error).toBeNull()
    expect(data![0].outcome).toBe('saved')
    reportId = data![0].report_id
    const { data: mine } = await owner.client.from('lost_reports').select('description, status, expires_at, created_at').eq('id', reportId).single()
    expect(mine!.description).toBe(SECRET)
    expect(mine!.status).toBe('open')
    // L7: expires 30 days after it was made.
    expect(new Date(mine!.expires_at).getTime() - new Date(mine!.created_at).getTime()).toBe(30 * 86_400_000)
  })

  test('L1 checks: 1-3 blocks, at most 14 days back, nothing in the future', async () => {
    expect((await saveReport(owner, [])).error?.message).toBe('Pick where you lost it.')
    const four = await saveReport(owner, [ids.a, ids.b, ids.c, crypto.randomUUID()])
    expect(four.error?.message).toBe('Pick up to 3 blocks.')
    expect((await saveReport(owner, [ids.a], addDays(today, -15), today)).error?.message).toBe('Pick days in the last 14 days.')
    expect((await saveReport(owner, [ids.a], today, addDays(today, 1))).error?.message).toBe('Pick days that have already happened.')
    expect((await saveReport(owner, [ids.a], today, yesterday)).error?.message).toBe('The first day should come before the last.')
  })

  test('L2: a 4th open report is refused until one is closed', async () => {
    for (let i = 0; i < 3; i++) {
      const { data } = await saveReport(busy, [ids.c], yesterday, today, '', ids.phone)
      expect(data![0].outcome).toBe('saved')
    }
    const { data: fourth } = await saveReport(busy, [ids.c], yesterday, today, '', ids.phone)
    expect(fourth![0]).toMatchObject({ outcome: 'limit', report_id: null })
    const { data: open } = await busy.client.from('lost_reports').select('id').eq('status', 'open')
    expect(open).toHaveLength(3)
    const { error: closeError } = await busy.client.rpc('close_lost_report', { p_report_id: open![0].id, p_status: 'closed' })
    expect(closeError).toBeNull()
    const { data: again } = await saveReport(busy, [ids.c], yesterday, today, '', ids.phone)
    expect(again![0].outcome).toBe('saved')
  })

  test('an edit keeps the days to 15 at most, with a readable message', async () => {
    // A report made 5 days ago may reach back to 19 days ago, but never span more than 15 days.
    const { data: open } = await busy.client.from('lost_reports').select('id').eq('status', 'open').limit(1)
    const id = open![0].id
    await admin.from('lost_reports').update({ created_at: new Date(Date.now() - 5 * 86_400_000).toISOString() }).eq('id', id)
    const tooWide = await busy.client.rpc('update_lost_report', {
      p_report_id: id, p_block_ids: [ids.c], p_lost_from: addDays(today, -19), p_lost_to: today, p_description: '',
    })
    expect(tooWide.error?.message).toBe('Pick 15 days or fewer.')
    const ok = await busy.client.rpc('update_lost_report', {
      p_report_id: id, p_block_ids: [ids.c], p_lost_from: addDays(today, -19), p_lost_to: addDays(today, -5), p_description: '',
    })
    expect(ok.error).toBeNull()
  })

  test('nobody writes the tables directly, and anon cannot save', async () => {
    const insert = await owner.client.from('lost_reports').insert({
      owner_id: owner.id, category_id: ids.bottle, lost_from: today, lost_to: today, expires_at: new Date().toISOString(),
    })
    expect(insert.error?.code).toBe('42501')
    const match = await owner.client.from('matches').insert({ found_post_id: crypto.randomUUID(), lost_report_id: reportId })
    expect(match.error?.code).toBe('42501')
    const update = await owner.client.from('lost_reports').update({ status: 'found' }).eq('id', reportId)
    expect(update.error?.code).toBe('42501')
    const anonSave = await anon.rpc('save_lost_report', {
      p_category_id: ids.bottle, p_block_ids: [ids.a], p_lost_from: today, p_lost_to: today, p_description: 'x',
    })
    expect(anonSave.error?.code).toBe('42501')
  })
})

describe('nobody else reads a lost report', () => {
  test('anon cannot select reports, their blocks or matches', async () => {
    for (const table of ['lost_reports', 'lost_report_blocks', 'matches'] as const) {
      const { data, error } = await anon.from(table).select('*').limit(1)
      expect(data, table).toBeNull()
      expect(error?.code, table).toBe('42501')
    }
  })

  test('another user sees none of them', async () => {
    const { data: reports } = await stranger.client.from('lost_reports').select('id, description').eq('id', reportId)
    expect(reports).toEqual([])
    const { data: blocks } = await stranger.client.from('lost_report_blocks').select('*').eq('lost_report_id', reportId)
    expect(blocks).toEqual([])
  })

  test('another user cannot edit, close or dismiss for the owner', async () => {
    const edit = await stranger.client.rpc('update_lost_report', {
      p_report_id: reportId, p_block_ids: [ids.c], p_lost_from: today, p_lost_to: today, p_description: 'mine now',
    })
    expect(edit.error?.code).toBe('P0002')
    const close = await stranger.client.rpc('close_lost_report', { p_report_id: reportId, p_status: 'closed' })
    expect(close.error?.message).toBe('This report is already closed.')
    const { data } = await admin.from('lost_reports').select('status, description').eq('id', reportId).single()
    expect(data).toEqual({ status: 'open', description: SECRET })
  })

  test('"Looking for" returns category, block, days and a count only (L6)', async () => {
    for (const client of [anon, stranger.client]) {
      const { data, error } = await client.rpc('get_looking_for')
      expect(error).toBeNull()
      const row = data!.find((r) => r.block_id === ids.a)
      expect(row).toEqual({ category_id: ids.bottle, block_id: ids.a, lost_from: yesterday, lost_to: today, people: 1 })
      expect(JSON.stringify(data)).not.toContain(SECRET)
      expect(JSON.stringify(data)).not.toContain(owner.id)
    }
  })

  test('the finder hint is a number only, never counting your own report', async () => {
    expect((await anon.rpc('count_lost_near', { p_category_id: ids.bottle, p_block_id: ids.b })).data).toBe(1)
    expect((await finder.client.rpc('count_lost_near', { p_category_id: ids.bottle, p_block_id: ids.a })).data).toBe(1)
    expect((await finder.client.rpc('count_lost_near', { p_category_id: ids.bottle, p_block_id: ids.c })).data).toBe(0)
    expect((await finder.client.rpc('count_lost_near', { p_category_id: ids.phone, p_block_id: ids.a })).data).toBe(0)
    expect((await owner.client.rpc('count_lost_near', { p_category_id: ids.bottle, p_block_id: ids.a })).data).toBe(0)
  })
})

describe('matching (L3, L4, L5)', () => {
  test('a bottle posted in the neighbouring block alerts the owner at once', async () => {
    matchedPost = await postBottle(finder, ids.b)
    const got = await alerts(owner)
    expect(got).toEqual([
      {
        title: `A water bottle was found in ${ids.bName}. Is it yours?`,
        body: "It fits the lost report you saved. Have a look, and claim it if it's yours.",
        link: `/item/${matchedPost.shortId}`,
      },
    ])
    expect(JSON.stringify(got)).not.toContain(SECRET)
    // F-2: the finder learns how many were told; nobody else can ask.
    expect((await finder.client.rpc('count_post_matches', { p_post_id: matchedPost.id })).data).toBe(1)
    expect((await stranger.client.rpc('count_post_matches', { p_post_id: matchedPost.id })).data).toBe(0)
    // The owner sees the match row; the finder doesn't.
    const { data: ownerMatches } = await owner.client.from('matches').select('found_post_id, notified_at')
    expect(ownerMatches).toHaveLength(1)
    expect(ownerMatches![0].notified_at).not.toBeNull()
    expect((await finder.client.from('matches').select('id')).data).toEqual([])
  })

  test('a bottle in a block that is not a neighbour alerts nobody', async () => {
    const before = (await alerts(owner)).length
    const post = await postBottle(finder, ids.c)
    expect(await alerts(owner)).toHaveLength(before)
    expect((await finder.client.rpc('count_post_matches', { p_post_id: post.id })).data).toBe(0)
  })

  test('window + 2 days, in Kolkata days: 11:59:59 pm on day +2 matches, midnight after does not', async () => {
    const lost = addDays(today, -5)
    const { data } = await saveReport(stranger, [ids.c], lost, lost)
    const report = data![0].report_id
    const insertAt = async (iso: string) => {
      const { data: post, error } = await admin
        .from('found_posts')
        .insert(
          { category_id: ids.bottle, block_id: ids.c, found_at: iso, closes_at: new Date(Date.now() + 60 * 86_400_000).toISOString(), is_sample: true },
          { defaultToNull: false },
        )
        .select('id')
        .single()
      if (error) throw error
      return post.id
    }
    const inside = await insertAt(new Date(`${addDays(lost, 2)}T23:59:59+05:30`).toISOString())
    const outside = await insertAt(new Date(`${addDays(lost, 3)}T00:00:00+05:30`).toISOString())
    const before = await insertAt(new Date(`${addDays(lost, -1)}T23:59:59+05:30`).toISOString())
    const { data: rows } = await admin.from('matches').select('found_post_id').eq('lost_report_id', report)
    expect(rows!.map((r) => r.found_post_id)).toEqual([inside])
    expect([outside, before]).not.toContain(inside)
  })

  test('a new report shows open posts it fits on the spot (L5), and "Not mine" hides one', async () => {
    const { data } = await saveReport(late, [ids.a], yesterday, today)
    expect(data![0]).toMatchObject({ outcome: 'saved', matches: 1 })
    const lateReport = data![0].report_id
    const { data: fits } = await late.client.rpc('get_my_lost_matches')
    expect(fits!.map((m) => m.short_id)).toEqual([matchedPost.shortId])
    expect(Object.keys(fits![0])).not.toContain('finder_id')
    // Strangers never get someone else's matches.
    expect((await stranger.client.rpc('dismiss_match', { p_report_id: lateReport, p_short_id: matchedPost.shortId })).error?.code).toBe('P0002')
    expect((await late.client.rpc('dismiss_match', { p_report_id: lateReport, p_short_id: matchedPost.shortId })).error).toBeNull()
    expect((await late.client.rpc('get_my_lost_matches')).data).toEqual([])
  })

  test('the signed-out search returns public columns only', async () => {
    const { data, error } = await anon.rpc('search_found_posts', {
      p_category_id: ids.bottle, p_block_ids: [ids.a], p_lost_from: yesterday, p_lost_to: today,
    })
    expect(error).toBeNull()
    expect(data!.map((p) => p.short_id)).toContain(matchedPost.shortId)
    expect(Object.keys(data![0]).sort()).toEqual(
      ['block_id', 'category_id', 'closes_at', 'created_at', 'desk_id', 'found_at', 'id_initial', 'photo_path', 'room_spot', 'short_id', 'status', 'thumb_path'],
    )
    const tooFar = await anon.rpc('search_found_posts', {
      p_category_id: ids.bottle, p_block_ids: [ids.a], p_lost_from: addDays(today, -20), p_lost_to: today,
    })
    expect(tooFar.error?.message).toBe('Pick days in the last 14 days.')
  })
})

describe('"Written before they saw your photo"', () => {
  test('a claim links the report written before the post, and the finder sees its description', async () => {
    const { data: sent, error } = await owner.client.rpc('submit_claim', {
      p_short_id: matchedPost.shortId, p_answer: 'A frog', p_note: '',
    })
    expect(error).toBeNull()
    const claimId = sent![0].claim_id
    const { data: claim } = await admin.from('claims').select('lost_report_id').eq('id', claimId).single()
    expect(claim!.lost_report_id).toBe(reportId)
    const { data: claims } = await finder.client.rpc('get_post_claims', { p_post_id: matchedPost.id })
    expect(claims!.find((c) => c.id === claimId)!.written_before).toBe(SECRET)
    // Only the finder of that post: anyone else gets no rows.
    expect((await stranger.client.rpc('get_post_claims', { p_post_id: matchedPost.id })).data).toEqual([])
  })

  test('a report written after the post is never shown as "written before"', async () => {
    // Meera saved her report after Asha posted, with a description.
    const { data: reports } = await late.client.from('lost_reports').select('id').eq('status', 'open')
    const { error: editError } = await late.client.rpc('update_lost_report', {
      p_report_id: reports![0].id, p_block_ids: [ids.a], p_lost_from: yesterday, p_lost_to: today, p_description: 'Blue lid, dented',
    })
    expect(editError).toBeNull()
    const { data: sent } = await late.client.rpc('submit_claim', { p_short_id: matchedPost.shortId, p_answer: 'Blue lid', p_note: '' })
    const claimId = sent![0].claim_id
    const { data: claim } = await admin.from('claims').select('lost_report_id').eq('id', claimId).single()
    expect(claim!.lost_report_id).toBeNull()
    const { data: claims } = await finder.client.rpc('get_post_claims', { p_post_id: matchedPost.id })
    expect(claims!.find((c) => c.id === claimId)!.written_before).toBeNull()
    expect(JSON.stringify(claims)).not.toContain('Blue lid, dented')
  })

  test('a description changed after the post stops being "written before"', async () => {
    const { error } = await owner.client.rpc('update_lost_report', {
      p_report_id: reportId, p_block_ids: [ids.a], p_lost_from: yesterday, p_lost_to: today, p_description: 'Actually a blue lid',
    })
    expect(error).toBeNull()
    const { data: claims } = await finder.client.rpc('get_post_claims', { p_post_id: matchedPost.id })
    const ownerClaim = claims!.find((c) => c.claimant_first_name === 'Riya')!
    expect(ownerClaim.written_before).toBeNull()
    expect(JSON.stringify(claims)).not.toContain('Actually a blue lid')
  })

  test('an older report whose text predates the post is linked over a newer, edited one', async () => {
    const twice = await member('lost-twice', 'Neha')
    const older = (await saveReport(twice, [ids.a], yesterday, today, 'Old scratch on the base')).data![0].report_id
    const newer = (await saveReport(twice, [ids.a], today, today, 'First text')).data![0].report_id
    expect(older).not.toBe(newer)
    const post = await postBottle(finder, ids.a)
    // The newer report's text changes after the post: it no longer counts as "written before".
    await twice.client.rpc('update_lost_report', {
      p_report_id: newer, p_block_ids: [ids.a], p_lost_from: today, p_lost_to: today, p_description: 'Edited after',
    })
    const { data: sent } = await twice.client.rpc('submit_claim', { p_short_id: post.shortId, p_answer: 'A frog', p_note: '' })
    const { data: claim } = await admin.from('claims').select('lost_report_id').eq('id', sent![0].claim_id).single()
    expect(claim!.lost_report_id).toBe(older)
    const { data: claims } = await finder.client.rpc('get_post_claims', { p_post_id: post.id })
    expect(claims!.find((c) => c.claimant_first_name === 'Neha')!.written_before).toBe('Old scratch on the base')
  })

  test('closing a report stops new alerts', async () => {
    const { error } = await owner.client.rpc('close_lost_report', { p_report_id: reportId, p_status: 'found' })
    expect(error).toBeNull()
    const before = (await alerts(owner)).length
    await postBottle(finder, ids.a)
    expect(await alerts(owner)).toHaveLength(before)
  })
})
