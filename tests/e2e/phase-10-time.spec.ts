// Phase 10: time limits with fast-forwarded ticks. The tick takes a fake
// "now" (body { now }) only with ALLOW_TICK_NOW and outside production, and
// "only" keeps a fast-forwarded tick to this test's own posts, so the shared
// dev data (sample posts, other tests) is never aged.
//   1. An unanswered claim: 24h and 72h reminders, then at day 7 it lapses and
//      the claimant sees the block's desks.
//   2. A 10-day-old post: gone from the home feed, found via the Block 34
//      filter tagged "Posted 10 days ago, may have moved".
//   3. A 60-day-old post: closed by the tick and gone from search.
// Needs a dev server with EMAIL_DRIVER=test and ALLOW_TICK_NOW=1 (Playwright
// sets both when it starts the server; a running one must have them too).
import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../lib/database.types'
import { loadEnvFiles, requireEnv } from '../../scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '../../scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])
const admin = createSeedClient()
const created: string[] = []
const PHOTO = readFileSync('tests/fixtures/sample-bag-thumb.jpg')
const FIRST_COMPILE = { timeout: 20_000 }
const HOUR = 3_600_000
const DAY = 24 * HOUR

test.describe.configure({ mode: 'serial' })

test.afterAll(async () => {
  await deleteTestUsers(admin, created)
  for (const id of created) {
    const { data } = await admin.storage.from('found-photos').list(id)
    if (data?.length) await admin.storage.from('found-photos').remove(data.map((f) => `${id}/${f.name}`))
  }
})

type Member = { id: string; email: string; firstName: string; client: SupabaseClient<Database> }

async function makeMember(label: string, firstName: string): Promise<Member> {
  const email = testEmail(label)
  const user = await createTestUser(admin, email)
  created.push(user.id)
  await admin.from('profiles').update({ first_name: firstName, age_ok_at: new Date().toISOString() }).eq('id', user.id)
  const client = createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
  const { error } = await client.auth.verifyOtp({ email, token: await emailCodeFor(admin, email), type: 'email' })
  if (error) throw error
  return { id: user.id, email, firstName, client }
}

async function signIn(page: Page, who: Member) {
  await page.route('**/auth/v1/otp*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  await page.goto('/me')
  await page.getByRole('button', { name: 'Sign in' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Use email instead' }).click()
  await sheet.getByLabel('Email').fill(who.email)
  await sheet.getByRole('button', { name: 'Send code' }).click()
  await sheet.getByLabel('Digit 1').fill(await emailCodeFor(admin, who.email))
  await expect(page.getByRole('heading', { level: 1, name: `Hi, ${who.firstName}` })).toBeVisible(FIRST_COMPILE)
}

async function postBottle(finder: Member) {
  const postId = crypto.randomUUID()
  for (const name of [`${postId}.jpg`, `${postId}-thumb.jpg`]) {
    const { error } = await finder.client.storage.from('found-photos').upload(`${finder.id}/${name}`, PHOTO, { contentType: 'image/jpeg' })
    if (error) throw error
  }
  const [{ data: block }, { data: category }] = await Promise.all([
    admin.from('blocks').select('id').eq('slug', 'block-34').single(),
    admin.from('categories').select('id').eq('slug', 'water-bottle').single(),
  ])
  const { data, error } = await finder.client.rpc('create_found_post', {
    p_id: postId,
    p_category_id: category!.id,
    p_block_id: block!.id,
    p_room_spot: 'Room 302',
    p_status: 'with_finder',
    p_desk_id: null as unknown as string,
    p_hidden_question: 'What sticker is on it?',
    p_answer: 'A green frog',
    p_id_initial: '',
    p_seconds_to_post: 35,
  })
  if (error) throw error
  return { id: postId, shortId: data![0].post_short_id }
}

/** One tick at a fake time, touching only these posts. Returns how many time-limit actions ran. */
async function tick(request: APIRequestContext, now: Date, postIds: string[]): Promise<number> {
  const response = await request.post('/api/cron/tick', {
    headers: { Authorization: `Bearer ${requireEnv('CRON_SECRET')}` },
    data: { now: now.toISOString(), only: { foundPostIds: postIds } },
  })
  expect(response.status()).toBe(200)
  return (await response.json()).timeActions
}

async function alerts(userId: string, type: string) {
  const { data } = await admin.from('notifications').select('title, body, link').eq('user_id', userId).eq('type', type)
  return data ?? []
}

test.beforeAll(async ({ request }) => {
  // 204 means the in-memory email driver is on: a fast-forwarded tick must never send real email.
  expect((await request.delete('/api/dev/emails')).status(), 'start the dev server with EMAIL_DRIVER=test ALLOW_TICK_NOW=1').toBe(204)
})

test('an unanswered claim is reminded at 24h and 72h and lapses at day 7, pointing to the desks', async ({ page, request }) => {
  test.slow()
  const [finder, owner] = await Promise.all([makeMember('t-finder', 'Asha'), makeMember('t-owner', 'Riya')])
  const post = await postBottle(finder)
  const claim = await owner.client.rpc('submit_claim', { p_short_id: post.shortId, p_answer: 'A frog sticker', p_note: '' })
  if (claim.error) throw claim.error
  const start = Date.now()

  // Not yet: 23 hours on.
  expect(await tick(request, new Date(start + 23 * HOUR), [post.id])).toBe(0)

  // 24 hours: one kind reminder to the finder; ticking again sends nothing new.
  expect(await tick(request, new Date(start + 25 * HOUR), [post.id])).toBe(1)
  expect(await tick(request, new Date(start + 25 * HOUR), [post.id])).toBe(0)
  expect(await alerts(finder.id, 'claim_reminder')).toEqual([
    { title: 'Someone thinks your bottle is theirs', body: 'Take a look when you can.', link: `/me/found/${post.shortId}` },
  ])

  // 72 hours: a second reminder suggesting a desk, and the claimant is told.
  expect(await tick(request, new Date(start + 73 * HOUR), [post.id])).toBe(1)
  const reminders = await alerts(finder.id, 'claim_reminder')
  expect(reminders).toHaveLength(2)
  expect(reminders.some((r) => r.body.includes('drop it at Block 34 security post'))).toBe(true)
  expect((await alerts(owner.id, 'claim_waiting')).map((a) => a.title)).toEqual(["The finder hasn't replied yet"])

  // 7 days: the claim lapses and the post is tagged (and, a week old, its finder is asked "Still have it?").
  expect(await tick(request, new Date(start + 7 * DAY + HOUR), [post.id])).toBe(2)
  expect((await alerts(finder.id, 'post_nudge')).map((a) => a.link)).toEqual([`/me/found/${post.shortId}/still-have-it`])
  const { data: lapsed } = await admin.from('claims').select('status').eq('id', claim.data![0].claim_id!).single()
  expect(lapsed!.status).toBe('lapsed')
  expect(await alerts(owner.id, 'claim_lapsed')).toHaveLength(1)

  // The claimant sees why, and the block's desks.
  await signIn(page, owner)
  await page.goto(`/item/${post.shortId}/claim`)
  await expect(page.getByRole('heading', { name: "The finder isn't responding" })).toBeVisible(FIRST_COMPILE)
  await expect(page.getByText("Asha hasn't been replying to claims, so yours has timed out.")).toBeVisible()
  await expect(page.getByText('Finder not responding')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Block 34 security post' })).toBeVisible()

  // The item page carries the tag instead of a claim button.
  await page.goto(`/item/${post.shortId}`)
  await expect(page.getByText('Finder not responding')).toBeVisible(FIRST_COMPILE)
  await expect(page.getByRole('button', { name: 'This is mine' })).toHaveCount(0)
})

test('a 10-day-old post leaves the home feed but is found via Block 34, then closes at 60 days', async ({ page, request }) => {
  test.slow()
  const finder = await makeMember('t-old', 'Kabir')
  const post = await postBottle(finder)
  const tenDaysAgo = new Date(Date.now() - 10 * DAY)
  const { error } = await admin
    .from('found_posts')
    .update({
      created_at: tenDaysAgo.toISOString(),
      found_at: tenDaysAgo.toISOString(),
      closes_at: new Date(tenDaysAgo.getTime() + 60 * DAY).toISOString(),
    })
    .eq('id', post.id)
  if (error) throw error
  const link = (p: Page) => p.locator(`a[href="/item/${post.shortId}"]`)

  // It leaves the 7-day list on the home page (it may still show under "Posted earlier").
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeAttached(FIRST_COMPILE)
  await expect(page.getByRole('list', { name: 'Found items' }).locator(`a[href="/item/${post.shortId}"]`)).toHaveCount(0)

  await page.goto('/?block=block-34')
  const earlier = page.getByRole('list', { name: 'Posted earlier' })
  await expect(earlier.locator(`a[href="/item/${post.shortId}"]`)).toContainText('Posted 10 days ago, may have moved', FIRST_COMPILE)
  await expect(page.getByRole('list', { name: 'Found items' }).locator(`a[href="/item/${post.shortId}"]`)).toHaveCount(0)

  // Fast-forward to day 60 (this post only): the tick closes it as unclaimed.
  expect(await tick(request, new Date(tenDaysAgo.getTime() + 60 * DAY + HOUR), [post.id])).toBeGreaterThanOrEqual(1)
  const { data: closed } = await admin.from('found_posts').select('status').eq('id', post.id).single()
  expect(closed!.status).toBe('unclaimed_closed')

  await page.goto('/?block=block-34')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible(FIRST_COMPILE)
  await expect(link(page)).toHaveCount(0)
  await page.goto('/desks/block-34')
  await expect(page.getByRole('heading', { name: 'Found in Block 34' })).toBeVisible(FIRST_COMPILE)
  await expect(link(page)).toHaveCount(0)
  await page.goto(`/item/${post.shortId}`)
  await expect(page.getByText('This post is closed.')).toBeVisible(FIRST_COMPILE)
})
