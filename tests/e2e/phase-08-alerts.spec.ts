// Phase 08: the app is installable; the tick refuses anyone without the
// secret; with push off, a claim followed by a tick emails the finder a link
// to F-3 (the "test" email driver keeps it in memory, read from /api/dev/emails).
// Needs a dev server with EMAIL_DRIVER=test (Playwright sets it when it starts
// the server; a server already running must have it set too).
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../lib/database.types'
import { loadEnvFiles, requireEnv } from '../../scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '../../scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])
const admin = createSeedClient()
const created: string[] = []
const PHOTO = readFileSync('tests/fixtures/sample-bag-thumb.jpg')

test.afterAll(async () => {
  await deleteTestUsers(admin, created)
  for (const id of created) {
    const { data } = await admin.storage.from('found-photos').list(id)
    if (data?.length) await admin.storage.from('found-photos').remove(data.map((f) => `${id}/${f.name}`))
  }
})

async function makeMember(label: string, firstName: string) {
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
  return { id: user.id, email, client }
}

test('the manifest is valid and linked', async ({ page, request }) => {
  const response = await request.get('/manifest.webmanifest')
  expect(response.ok()).toBe(true)
  const manifest = await response.json()
  expect(manifest).toMatchObject({
    name: 'Wapas',
    short_name: 'Wapas',
    start_url: '/',
    display: 'standalone',
    background_color: '#F7F6F1',
    theme_color: '#0F5E54',
  })
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes)
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true)
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true)

  await page.goto('/')
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /manifest\.webmanifest/)
})

test('the service worker is served uncached', async ({ request }) => {
  const response = await request.get('/sw.js')
  expect(response.ok()).toBe(true)
  expect(response.headers()['cache-control']).toContain('no-store')
})

test('the tick refuses a request without the secret', async ({ request }) => {
  expect((await request.post('/api/cron/tick')).status()).toBe(401)
  const wrong = await request.post('/api/cron/tick', { headers: { Authorization: 'Bearer nope' } })
  expect(wrong.status()).toBe(401)
})

test('with push off, a claim then a tick emails the finder a link to the review page', async ({ request }) => {
  test.slow()
  const [finder, owner] = await Promise.all([makeMember('finder', 'Asha'), makeMember('owner', 'Riya')])
  // 204 means the in-memory driver is on; otherwise the tick would send real email.
  expect((await request.delete('/api/dev/emails')).status()).toBe(204)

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
  const shortId = data![0].post_short_id
  const claim = await owner.client.rpc('submit_claim', { p_short_id: shortId, p_answer: 'A frog sticker', p_note: '' })
  if (claim.error) throw claim.error

  const tick = await request.post('/api/cron/tick', { headers: { Authorization: `Bearer ${requireEnv('CRON_SECRET')}` } })
  expect(tick.status()).toBe(200)

  const { data: alerts } = await admin.from('notifications').select('type, emailed_at').eq('user_id', finder.id)
  expect(alerts).toHaveLength(1)
  expect(alerts![0].type).toBe('claim_received')
  expect(alerts![0].emailed_at).not.toBeNull()

  const box = await (await request.get(`/api/dev/emails?to=${encodeURIComponent(finder.email)}`)).json()
  expect(box.emails).toHaveLength(1)
  expect(box.emails[0].text).toContain(`/me/found/${shortId}`)
  // Never the hidden answer or what the claimant typed.
  expect(box.emails[0].text).not.toContain('frog')
  expect(box.emails[0].html).not.toContain('frog')
})
