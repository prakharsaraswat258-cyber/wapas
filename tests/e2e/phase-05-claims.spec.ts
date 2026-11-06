// Phase 05: two owners claim the same bottle; the finder sees both answers
// side by side, approves one, and the other is declined politely (O-2, F-3, B-6).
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
  // Deleting the users deletes their posts, claims and notifications by cascade; then their photos.
  await deleteTestUsers(admin, created)
  for (const id of created) {
    const { data } = await admin.storage.from('found-photos').list(id)
    if (data?.length) await admin.storage.from('found-photos').remove(data.map((f) => `${id}/${f.name}`))
  }
})

/** A returning member: finished profile, so the sheet signs them straight in. */
async function makeMember(label: string, firstName: string) {
  const email = testEmail(label)
  const user = await createTestUser(admin, email)
  created.push(user.id)
  await admin.from('profiles').update({ first_name: firstName, age_ok_at: new Date().toISOString() }).eq('id', user.id)
  return { id: user.id, email, firstName }
}

type Member = Awaited<ReturnType<typeof makeMember>>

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

/** The finder posts a bottle with the normal posting function (the post flow itself is phase 04's test). */
async function postBottle(finder: Member) {
  const client = createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
  const { error: signInError } = await client.auth.verifyOtp({ email: finder.email, token: await emailCodeFor(admin, finder.email), type: 'email' })
  if (signInError) throw signInError
  const postId = crypto.randomUUID()
  for (const name of [`${postId}.jpg`, `${postId}-thumb.jpg`]) {
    const { error } = await client.storage.from('found-photos').upload(`${finder.id}/${name}`, PHOTO, { contentType: 'image/jpeg' })
    if (error) throw error
  }
  const [{ data: block }, { data: category }] = await Promise.all([
    admin.from('blocks').select('id').eq('slug', 'block-34').single(),
    admin.from('categories').select('id').eq('slug', 'water-bottle').single(),
  ])
  const { data, error } = await client.rpc('create_found_post', {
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

async function claimFromItemPage(page: Page, shortId: string, answer: string) {
  await page.goto(`/item/${shortId}`)
  await page.getByRole('button', { name: 'This is mine' }).click()
  await expect(page).toHaveURL(new RegExp(`/item/${shortId}/claim$`), FIRST_COMPILE)
  await expect(page.getByText('Asha asks:')).toBeVisible(FIRST_COMPILE)
  // The question is shown, the finder's answer never is.
  await expect(page.getByLabel('What sticker is on it?')).toBeVisible()
  await expect(page.getByText('A green frog')).toHaveCount(0)
  await expect(page.getByText('If something was stolen, report it to campus security or the police.')).toBeVisible()
  await page.getByLabel('What sticker is on it?').fill(answer)
  await page.getByRole('button', { name: 'Send claim' }).click()
  await expect(page.getByRole('heading', { name: "Sent. We'll tell you when Asha decides." })).toBeVisible(FIRST_COMPILE)
}

test('two owners claim the same bottle; the finder approves one and the other is declined politely', async ({ browser }) => {
  test.slow()
  const [finder, ownerA, ownerB] = await Promise.all([
    makeMember('finder', 'Asha'),
    makeMember('owner-a', 'Riya'),
    makeMember('owner-b', 'Kabir'),
  ])
  const post = await postBottle(finder)

  const pageA = await personPage(browser, ownerA)
  const pageB = await personPage(browser, ownerB)
  const finderPage = await personPage(browser, finder)

  await claimFromItemPage(pageA, post.shortId, 'A frog sticker')
  await claimFromItemPage(pageB, post.shortId, 'A cat sticker')

  // The finder's bell shows a dot and the inbox says someone claimed it.
  await finderPage.goto('/')
  await expect(finderPage.getByTestId('inbox-unread-dot')).toBeVisible(FIRST_COMPILE)
  await finderPage.getByRole('link', { name: 'Inbox, new updates' }).click()
  const claimAlerts = finderPage.getByRole('link', { name: /Someone claimed your bottle/ })
  await expect(claimAlerts).toHaveCount(2, FIRST_COMPILE)
  await claimAlerts.first().click()

  // F-3: both answers side by side, with the finder's own answer pinned above.
  await expect(finderPage).toHaveURL(new RegExp(`/me/found/${post.shortId}$`))
  await expect(finderPage.getByRole('heading', { name: '2 claims' })).toBeVisible(FIRST_COMPILE)
  await expect(finderPage.getByText('Your answer:')).toBeVisible()
  const row = finderPage.getByRole('list', { name: 'Claims to review' })
  const cardA = row.getByRole('listitem', { name: /from Riya/ })
  const cardB = row.getByRole('listitem', { name: /from Kabir/ })
  await expect(cardA.getByText('A frog sticker')).toBeVisible()
  await expect(cardB.getByText('A cat sticker')).toBeAttached()
  // Side by side: the second card starts to the right of the first, on the same row.
  const [boxA, boxB] = [await cardA.boundingBox(), await cardB.boundingBox()]
  expect(boxB!.x).toBeGreaterThan(boxA!.x)
  expect(Math.abs(boxB!.y - boxA!.y)).toBeLessThan(2)

  await cardA.getByRole('button', { name: 'Approve' }).click()
  await cardA.getByRole('button', { name: "Yes, it's theirs" }).click()
  await expect(finderPage.getByText(/You said it.s Riya.s/)).toBeVisible(FIRST_COMPILE)

  // B is told kindly, in the inbox and on the claim page.
  await pageB.goto('/me/inbox')
  const decline = pageB.getByRole('link', { name: /About the bottle you claimed/ })
  await expect(decline).toBeVisible(FIRST_COMPILE)
  await expect(decline).toContainText("Someone else answered the finder's question.")

  // A sees the good news.
  await pageA.goto('/me/inbox')
  await expect(pageA.getByRole('link', { name: /Asha says it.s yours/ })).toBeVisible(FIRST_COMPILE)

  const { data: row2 } = await admin.from('found_posts').select('status').eq('id', post.id).single()
  expect(row2!.status).toBe('claimed')
  const { data: claims } = await admin.from('claims').select('claimant_id, status').eq('found_post_id', post.id)
  expect(claims).toEqual(
    expect.arrayContaining([
      { claimant_id: ownerA.id, status: 'approved' },
      { claimant_id: ownerB.id, status: 'declined' },
    ]),
  )
})
