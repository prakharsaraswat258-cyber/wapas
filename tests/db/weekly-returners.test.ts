// @vitest-environment node
// Phase 12: the founder's weekly numbers (private.weekly_numbers through the
// service-role-only public.weekly_numbers) and the Returners list
// (public.get_returners, R4, promise 5). Seeded straight into a fixed window
// in March 2020, so nothing else in the dev project is counted.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Database } from '@/lib/database.types'
import { loadEnvFiles, requireEnv } from '@/scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '@/scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])

type Client = SupabaseClient<Database>
const admin = createSeedClient()
const created: string[] = []
const tag = `week-${Date.now().toString(36)}`
// Week 0 = (13 Mar 12:00, 20 Mar 12:00] UTC; week 1 = the 7 days before.
const NOW = '2020-03-20T12:00:00Z'
const at = (iso: string) => new Date(iso).toISOString()

function anonClient(): Client {
  return createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
}

async function person(label: string, firstName: string, listed: boolean): Promise<string> {
  const user = await createTestUser(admin, testEmail(label))
  created.push(user.id)
  const { error } = await admin
    .from('profiles')
    .update({ first_name: firstName, age_ok_at: new Date().toISOString(), on_returners_list: listed })
    .eq('id', user.id)
  if (error) throw error
  return user.id
}

let blockId: string
let categoryId: string
let asha: string
let bilal: string
let chen: string
let dev: string
let owner: string

async function post(finderId: string | null, createdAt: string, seconds: number | null, extra: Partial<Database['public']['Tables']['found_posts']['Insert']> = {}) {
  const { data, error } = await admin
    .from('found_posts')
    .insert({
      finder_id: finderId,
      category_id: categoryId,
      block_id: blockId,
      status: 'with_finder',
      created_at: at(createdAt),
      found_at: at(createdAt),
      closes_at: new Date(Date.parse(createdAt) + 60 * 86_400_000).toISOString(),
      seconds_to_post: seconds,
      ...extra,
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}

const claimIds: string[] = []

async function claim(postId: string, createdAt: string, status = 'pending', decidedAt: string | null = null, followUp: string | null = null) {
  const { data, error } = await admin.from('claims').insert({
    found_post_id: postId,
    claimant_id: owner,
    answer: 'A frog',
    attempt: 1,
    status,
    created_at: at(createdAt),
    decided_at: decidedAt ? at(decidedAt) : null,
    follow_up_question: followUp,
  }).select('id').single()
  if (error) throw error
  claimIds.push(data.id)
  if (followUp) {
    const asked = new Date(Date.parse(createdAt) + 2 * 3_600_000).toISOString()
    const { error: logError } = await admin.from('activity_log').insert({
      actor_id: null, action: 'claim_follow_up_asked', target_type: 'found_post', target_id: postId,
      meta: { claim_id: data.id, test: tag }, created_at: asked,
    })
    if (logError) throw logError
  }
}

async function returned(postId: string, finderId: string, confirmedAt: string, points = 10) {
  const { data, error } = await admin
    .from('returns')
    .insert({
      found_post_id: postId,
      finder_id: finderId,
      owner_id: owner,
      marked_by: 'owner',
      marked_at: at(confirmedAt),
      owner_confirmed_at: at(confirmedAt),
      points_given: points,
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}

const posts: Record<string, string> = {}
const returnIds: Record<string, string> = {}

beforeAll(async () => {
  const { data: block, error } = await admin
    .from('blocks')
    .insert({ name: `T ${tag}`, slug: tag, area: 'other', is_sample: true }, { defaultToNull: false })
    .select('id')
    .single()
  if (error) throw error
  blockId = block.id
  const { data: category } = await admin.from('categories').select('id').eq('slug', 'water-bottle').single()
  categoryId = category!.id
  ;[asha, bilal, chen, dev, owner] = await Promise.all([
    person('week-asha', 'Asha', true),
    person('week-bilal', 'Bilal', false),
    person('week-chen', 'Chen', true),
    person('week-dev', 'Dev', true),
    person('week-owner', 'Riya', false),
  ])
  await admin.from('badges').insert({ person_id: asha, level: 1 })

  // Asha: first post (outside both weeks), then 2 in week 0 and 1 in week 1.
  posts.a0 = await post(asha, '2020-03-01T10:00:00Z', 90)
  posts.a1 = await post(asha, '2020-03-15T00:00:00Z', 40)
  posts.a2 = await post(asha, '2020-03-16T00:00:00Z', 50)
  posts.a3 = await post(asha, '2020-03-10T00:00:00Z', 70)
  // Bilal (not listed): first post in week 0 (left out of the median), then one more.
  posts.b0 = await post(bilal, '2020-03-14T00:00:00Z', 200)
  posts.b1 = await post(bilal, '2020-03-17T15:00:00Z', 30)
  // Dev: first post in week 1, second in week 0.
  posts.d0 = await post(dev, '2020-03-12T00:00:00Z', 99)
  posts.d1 = await post(dev, '2020-03-19T00:00:00Z', 45)
  // Chen: last month only.
  posts.c0 = await post(chen, '2020-02-19T00:00:00Z', 60)
  // Never counted as found posts: a desk-seeded post and a sample.
  posts.seeded = await post(null, '2020-03-18T00:00:00Z', null, { seeded_by_founder: true })
  posts.sample = await post(bilal, '2020-03-15T00:00:00Z', 10, { is_sample: true })

  await claim(posts.a1, '2020-03-15T02:00:00Z', 'approved', '2020-03-15T07:00:00Z') // answered in 5 h
  await claim(posts.b0, '2020-03-17T08:00:00Z') // 80 h after posting, never answered
  await claim(posts.a3, '2020-03-10T01:00:00Z', 'rejected', '2020-03-11T07:00:00Z') // answered after 30 h
  await claim(posts.sample, '2020-03-15T01:00:00Z') // sample: not counted
  // A follow-up asked 2 h in counts as answered (its time is in the activity log).
  await claim(posts.a2, '2020-03-16T01:00:00Z', 'follow_up_asked', null, 'What colour is the lid?')
  // Declined by the system (b1 closed), not the finder's answer.
  await claim(posts.b1, '2020-03-17T16:00:00Z', 'declined', '2020-03-17T17:00:00Z')

  returnIds.a1 = await returned(posts.a1, asha, '2020-03-16T09:00:00Z')
  returnIds.a3 = await returned(posts.a3, asha, '2020-03-11T09:00:00Z')
  returnIds.a2 = await returned(posts.a2, asha, '2020-03-17T09:00:00Z')
  returnIds.b1 = await returned(posts.b1, bilal, '2020-03-18T09:00:00Z')
  returnIds.d0 = await returned(posts.d0, dev, '2020-03-12T09:00:00Z')
  returnIds.d1 = await returned(posts.d1, dev, '2020-03-19T09:00:00Z')
  returnIds.c0 = await returned(posts.c0, chen, '2020-02-20T09:00:00Z')
  returnIds.sample = await returned(posts.sample, bilal, '2020-03-18T10:00:00Z')
  // 0 points (R3, same pair within 30 days): counts as a return, not on the Returners list.
  returnIds.a0 = await returned(posts.a0, asha, '2020-03-02T09:00:00Z', 0)
  // R5: a2's return was found to be fake. Kept, but never counted.
  await admin.from('returns').update({ removed_at: at('2020-03-18T00:00:00Z') }).eq('id', returnIds.a2)
})

afterAll(async () => {
  // The follow-up's activity_log row stays (nothing may delete that log); it's dated 2020 and tagged meta.test.
  const ids = Object.values(posts)
  if (ids.length) {
    await admin.from('returns').delete().in('found_post_id', ids)
    await admin.from('claims').delete().in('found_post_id', ids)
  }
  await admin.from('found_posts').delete().eq('block_id', blockId)
  await deleteTestUsers(admin, created)
  await admin.from('blocks').delete().eq('id', blockId)
})

async function weekly() {
  const { data, error } = await admin.rpc('weekly_numbers', { p_now: NOW })
  if (error) throw error
  return Object.fromEntries(data.map((r) => [r.metric, [r.last_7_days, r.previous_7_days]]))
}

describe('weekly numbers', () => {
  test('counts posts, claims, confirmed returns and the median for the seeded weeks', async () => {
    const n = await weekly()
    // Owner-confirmed, not removed, not on a sample post.
    expect(n['Confirmed returns (main number)']).toEqual([3, 2])
    // a1, a2, b0, b1, d1 | a3, d0. Not the desk-seeded post or the sample.
    expect(n['Found posts']).toEqual([5, 2])
    expect(n['Desk-seeded posts']).toEqual([1, 0])
    // a1, b0, a2, b1 | a3. Not the sample's claim.
    expect(n['Claims']).toEqual([4, 1])
    // Returning finders only: 30, 40, 45, 50 | 70 (b0 and d0 were first posts).
    expect(n['Median seconds to post (returning finders)']).toEqual([42.5, 70])
    // Posts at least 72 h old: a1 (claimed), a2 (claimed), b0 (claimed after 80 h) | a3 (claimed), d0.
    expect(n['% of found posts claimed within 72 hours']).toEqual([67, 50])
    // Claims at least 24 h old: a1 (approved in 5 h), a2 (follow-up in 2 h), b0 (unanswered),
    // b1 (declined by the system) | a3 (rejected after 30 h).
    expect(n['% of claims answered within 24 hours']).toEqual([50, 0])
  })

  test('"now" rows have no previous week and are numbers', async () => {
    const n = await weekly()
    for (const metric of ['Open reports (now)', 'Hidden posts (now)', 'Desk-seeded posts still open after 14 days (now)', 'Desks not checked in 30 days (now)']) {
      expect(typeof n[metric][0]).toBe('number')
      expect(n[metric][1]).toBeNull()
    }
  })

  test('only the server can run it', async () => {
    const { error } = await anonClient().rpc('weekly_numbers', { p_now: NOW })
    expect(error).not.toBeNull()
  })

  test('the saved query file calls the same function', async () => {
    const { readFileSync } = await import('node:fs')
    const sql = readFileSync('supabase/queries/weekly-numbers.sql', 'utf8')
    expect(sql).toMatch(/from private\.weekly_numbers\(now\(\)\)/)
  })
})

describe('Returners list', () => {
  async function returners() {
    const { data, error } = await admin.rpc('returners_at', { p_now: NOW })
    if (error) throw error
    return data
  }

  test('anyone reads the current list, but only the server can ask about another month', async () => {
    const anon = anonClient()
    const current = await anon.rpc('get_returners')
    expect(current.error).toBeNull()
    for (const row of current.data ?? []) expect(Object.keys(row).sort()).toEqual(['badge_level', 'first_name', 'month', 'return_count'])
    const past = await anon.rpc('returners_at', { p_now: NOW })
    expect(past.error).not.toBeNull()
  })

  test('anyone sees opted-in finders: first name, badge and count, sorted by count then earliest return', async () => {
    const rows = await returners()
    expect(rows).toEqual([
      // Asha: a1 + a3 (a2 removed as fake, a0 earned no points); earliest 11 Mar, before Dev's 12 Mar.
      { month: 'this', first_name: 'Asha', badge_level: 1, return_count: 2 },
      { month: 'this', first_name: 'Dev', badge_level: null, return_count: 2 },
      { month: 'last', first_name: 'Chen', badge_level: null, return_count: 1 },
    ])
    // Bilal didn't opt in (and his sample-post return wouldn't count anyway).
    expect(rows.some((r) => r.first_name === 'Bilal')).toBe(false)
  })

  test('opting out, a removed return and a deleted account change the list at once', async () => {
    await admin.from('profiles').update({ on_returners_list: false }).eq('id', dev)
    await admin.from('returns').update({ removed_at: at('2020-03-19T00:00:00Z') }).eq('id', returnIds.a3)
    await admin.auth.admin.deleteUser(chen)
    created.splice(created.indexOf(chen), 1)
    expect(await returners()).toEqual([{ month: 'this', first_name: 'Asha', badge_level: 1, return_count: 1 }])
  })

  test('a banned finder is not listed', async () => {
    await admin.from('profiles').update({ status: 'banned' }).eq('id', asha)
    expect(await returners()).toEqual([])
  })
})
