// Phase 06: after the finder approves a claim, finder and owner agree a time in
// a private chat (B-1). The owner sees the finder's message without reloading;
// a third signed-in user gets a 404; nobody's email is anywhere on the page.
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
const MESSAGE = 'Block 34 ground floor, 2pm?'

test.afterAll(async () => {
  // Deleting the users deletes their posts, claims, messages and notifications by cascade; then their photos.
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

/** The finder posts a bottle in Block 34 and the owner claims it, through the normal functions (phases 04 and 05 test the screens). */
async function postAndClaim(finder: Member, owner: Member) {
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
  return { shortId, claimId: claim.data![0].claim_id! }
}

test('after approval, finder and owner chat in real time; nobody else can open it', async ({ browser }) => {
  test.slow()
  const [finder, owner, stranger] = await Promise.all([
    makeMember('finder', 'Asha'),
    makeMember('owner', 'Riya'),
    makeMember('stranger', 'Dev'),
  ])
  const { shortId, claimId } = await postAndClaim(finder, owner)

  const finderPage = await personPage(browser, finder)
  const ownerPage = await personPage(browser, owner)
  const strangerPage = await personPage(browser, stranger)

  // F-3: the finder approves, then sees "Chat with Riya".
  await finderPage.goto(`/me/found/${shortId}`)
  const card = finderPage.getByRole('list', { name: 'Claims to review' }).getByRole('listitem', { name: /from Riya/ })
  await card.getByRole('button', { name: 'Approve' }).click()
  await card.getByRole('button', { name: "Yes, it's theirs" }).click()
  await finderPage.getByRole('link', { name: 'Chat with Riya' }).click()
  await expect(finderPage).toHaveURL(new RegExp(`/chat/${claimId}$`), FIRST_COMPILE)
  await expect(finderPage.getByRole('heading', { name: 'Chat with Riya' })).toBeVisible(FIRST_COMPILE)
  await expect(finderPage.getByRole('complementary', { name: 'Safety tip' })).toContainText(
    'Meet in a public place on campus in daytime, or use a listed desk.',
  )

  // The owner opens the chat from the claim page and waits on it.
  await ownerPage.goto(`/item/${shortId}/claim`)
  await ownerPage.getByRole('link', { name: 'Chat with Asha' }).click()
  await expect(ownerPage).toHaveURL(new RegExp(`/chat/${claimId}$`), FIRST_COMPILE)
  await expect(ownerPage.getByRole('heading', { name: 'Chat with Asha' })).toBeVisible(FIRST_COMPILE)
  // Empty chat: quick replies shown big.
  await expect(ownerPage.getByRole('list', { name: 'Quick replies' }).getByRole('button')).not.toHaveCount(0)

  // A number in the box shows the tip once; it isn't blocked.
  const finderBox = finderPage.getByLabel('Message Riya')
  await finderBox.fill('my number is 98765 43210')
  await expect(finderPage.getByText("You don't need to share your number here.")).toBeVisible()
  await finderBox.fill(MESSAGE)
  await finderPage.getByRole('button', { name: 'Send' }).click()
  await expect(finderPage.getByRole('list', { name: 'Messages' }).getByText(MESSAGE)).toBeVisible()

  // The owner sees it without reloading, within 5 seconds.
  // (Scoped to the message list: a quick reply can read the same.)
  await expect(ownerPage.getByRole('list', { name: 'Messages' }).getByText(MESSAGE)).toBeVisible({ timeout: 5_000 })
  // And the finder sees "Seen" once the owner has it on screen.
  await expect(finderPage.getByText(/, Seen$/)).toBeVisible({ timeout: 15_000 })

  // A third signed-in user gets a 404.
  const response = await strangerPage.goto(`/chat/${claimId}`)
  expect(response?.status()).toBe(404)
  await expect(strangerPage.getByRole('list', { name: 'Messages' })).toHaveCount(0)

  // Neither side sees the other's email anywhere on the page.
  for (const page of [finderPage, ownerPage]) {
    const html = await page.content()
    for (const email of [finder.email, owner.email, stranger.email]) expect(html).not.toContain(email)
  }
})
