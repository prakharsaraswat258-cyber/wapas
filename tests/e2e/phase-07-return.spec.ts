// Phase 07: finder and owner agree a time in chat, the finder marks it
// returned, the owner confirms "Got it back" and sends a thank-you; the finder
// sees the thank-you, "+10 points" and the first badge (B-2); the feed count
// goes from N to exactly N+1; a second confirm doesn't change it.
// Each person gets their own browser context (Pixel 7, playwright.config.ts).
import { readFileSync } from 'node:fs'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../lib/database.types'
import { loadEnvFiles, requireEnv } from '../../scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '../../scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])
const admin = createSeedClient()
const created: string[] = []
const PHOTO = readFileSync('tests/fixtures/sample-bag-thumb.jpg')
const FIRST_COMPILE = { timeout: 20_000 }

test.afterAll(async () => {
  // Test returns would otherwise stay in the public count as anonymous rows.
  if (created.length) await admin.from('returns').delete().in('finder_id', created)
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
  return { id: user.id, email, firstName }
}

type Member = Awaited<ReturnType<typeof makeMember>>

function apiClient() {
  return createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
}

async function signedInClient(who: Member) {
  const client = apiClient()
  const { error } = await client.auth.verifyOtp({ email: who.email, token: await emailCodeFor(admin, who.email), type: 'email' })
  if (error) throw error
  return client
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

async function personPage(browser: Browser, who: Member) {
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await signIn(page, who)
  return page
}

/** Posted, claimed and approved through the normal functions (phases 04-05 test those screens). */
async function approvedClaim(finder: Member, owner: Member) {
  const finderClient = await signedInClient(finder)
  const postId = crypto.randomUUID()
  for (const name of [`${postId}.jpg`, `${postId}-thumb.jpg`]) {
    const { error } = await finderClient.storage.from('found-photos').upload(`${finder.id}/${name}`, PHOTO, { contentType: 'image/jpeg' })
    if (error) throw error
  }
  const [{ data: block }, { data: category }] = await Promise.all([
    admin.from('blocks').select('id').eq('slug', 'block-34').single(),
    admin.from('categories').select('id').eq('slug', 'water-bottle').single(),
  ])
  const { data, error } = await finderClient.rpc('create_found_post', {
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
  const ownerClient = await signedInClient(owner)
  const claim = await ownerClient.rpc('submit_claim', { p_short_id: shortId, p_answer: 'A frog sticker', p_note: '' })
  if (claim.error) throw claim.error
  const claimId = claim.data![0].claim_id!
  const approve = await finderClient.rpc('approve_claim', { p_claim_id: claimId })
  if (approve.error) throw approve.error
  return { shortId, claimId, ownerClient }
}

async function feedCount(page: Page): Promise<number> {
  await page.goto('/')
  const line = page.getByTestId('return-count')
  if ((await line.count()) === 0) return 0
  const match = (await line.innerText()).match(/^(\d+) items? returned through Wapas$/)
  expect(match, 'the count line').not.toBeNull()
  return Number(match![1])
}

test('finder marks it returned, owner confirms and says thanks, the count goes up by exactly one', async ({ browser }) => {
  test.slow()
  const [finder, owner] = await Promise.all([makeMember('finder', 'Asha'), makeMember('owner', 'Riya')])
  const { claimId, ownerClient } = await approvedClaim(finder, owner)

  const finderPage = await personPage(browser, finder)
  const ownerPage = await personPage(browser, owner)
  const before = await feedCount(ownerPage)

  // Agree a time in the chat.
  await finderPage.goto(`/chat/${claimId}`)
  await expect(finderPage.getByRole('heading', { name: 'Chat with Riya' })).toBeVisible(FIRST_COMPILE)
  await finderPage.getByLabel('Message Riya').fill('Block 34 ground floor, 2pm?')
  await finderPage.getByRole('button', { name: 'Send' }).click()
  await ownerPage.goto(`/chat/${claimId}`)
  await expect(ownerPage.getByText('Block 34 ground floor, 2pm?')).toBeVisible(FIRST_COMPILE)
  await ownerPage.getByLabel('Message Asha').fill('Yes, see you there.')
  await ownerPage.getByRole('button', { name: 'Send' }).click()
  await expect(finderPage.getByText('Yes, see you there.')).toBeVisible()

  // The finder marks it returned; the owner's open chat asks "Got it back?" without a reload.
  await finderPage.getByRole('button', { name: 'Mark returned' }).click()
  await finderPage.getByRole('button', { name: "Yes, it's returned" }).click()
  await expect(finderPage.getByText('Waiting for Riya to confirm', { exact: false })).toBeVisible()
  await expect(ownerPage.getByRole('heading', { name: 'Asha says your bottle is back with you. Got it back?' })).toBeVisible({ timeout: 15_000 })
  // Nothing counts until the owner confirms.
  expect(await feedCount(await browser.newPage())).toBe(before)

  await ownerPage.getByRole('button', { name: 'Got it back' }).click()
  await expect(ownerPage.getByRole('heading', { name: "Glad it's back with you." })).toBeVisible()
  await ownerPage.getByRole('button', { name: 'You saved my day.' }).click()
  await ownerPage.getByRole('button', { name: 'Send', exact: true }).first().click()
  await expect(ownerPage.getByText('You told Asha: “You saved my day.”')).toBeVisible()

  // B-2 for the finder: thank-you, points and the first badge.
  const returned = finderPage.getByRole('region', { name: 'Riya got it back.' })
  await expect(returned).toBeVisible({ timeout: 15_000 })
  await expect(returned).toContainText('Thank you, Asha.')
  await expect(returned).toContainText('“You saved my day.”')
  await expect(returned).toContainText('+10points')
  await expect(returned).toContainText('First return')

  // The feed count went up by exactly one.
  const anon = await browser.newPage()
  expect(await feedCount(anon)).toBe(before + 1)
  await expect(anon.getByTestId('return-count')).toHaveText(`${before + 1} ${before + 1 === 1 ? 'item' : 'items'} returned through Wapas`)

  // A second confirm changes nothing.
  const again = await ownerClient.rpc('confirm_return', { p_claim_id: claimId })
  expect(again.data![0].outcome).toBe('already')
  expect(await feedCount(anon)).toBe(before + 1)

  // Me → Points & badges.
  await finderPage.goto('/me?tab=points')
  await expect(finderPage.getByTestId('points-total')).toHaveText('10')
  await expect(finderPage.getByRole('list', { name: 'Your returns' })).toContainText('Water bottle · Block 34')
  await expect(finderPage.getByRole('list', { name: 'Badges' }).getByText('Earned')).toHaveCount(1)

  // The public item page says only that it went back.
  const { data: post } = await admin.from('returns').select('found_posts(short_id)').eq('claim_id', claimId).single()
  await anon.goto(`/item/${post!.found_posts!.short_id}`)
  await expect(anon.getByText('Returned to its owner.')).toBeVisible()
  await expect(anon.getByText('Room 302')).toHaveCount(0)
})
