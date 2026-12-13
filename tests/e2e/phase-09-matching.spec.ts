// Phase 09: an owner saves a private lost report for a water bottle in Block 34;
// a finder posting a bottle in neighbouring Block 33 sees how many people are
// looking; on publish the owner's inbox gets the match alert; the owner claims,
// and the finder's F-3 shows the owner's description tagged "Written before
// they saw your photo" (O-1, F-1 hint, F-2, F-3, B-6, Me → Lost).
// Each person gets their own browser context (Pixel 7 + fake camera, playwright.config.ts).
import { expect, test, type Browser, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../lib/database.types'
import { loadEnvFiles, requireEnv } from '../../scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '../../scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])
const admin = createSeedClient()
const created: string[] = []
const FIRST_COMPILE = { timeout: 20_000 }
const SECRET = 'Green frog sticker under the lid'

test.afterAll(async () => {
  // Deleting the users deletes their posts, lost reports, matches, claims and alerts by cascade.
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

/** How many people (other than nobody in particular) are looking for a bottle near Block 33 right now. */
async function lookingNear33() {
  const anon = createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
  const [{ data: block }, { data: category }] = await Promise.all([
    admin.from('blocks').select('id').eq('slug', 'block-33').single(),
    admin.from('categories').select('id').eq('slug', 'water-bottle').single(),
  ])
  const { data } = await anon.rpc('count_lost_near', { p_category_id: category!.id, p_block_id: block!.id })
  return data ?? 0
}

test('a lost report is matched by a post in the next block, and its description reaches the finder as "written before"', async ({ browser }) => {
  test.slow()
  const [owner, finder] = await Promise.all([makeMember('lost-owner', 'Riya'), makeMember('lost-finder', 'Asha')])
  const before = await lookingNear33()

  // --- O-1: the owner searches first, signed in only when saving. ---------------
  const ownerPage = await personPage(browser, owner)
  await ownerPage.goto('/lost/new')
  // Results show straight away; one tap picks the item, one picks the place.
  await expect(ownerPage.getByRole('list', { name: 'Found items' })).toBeVisible(FIRST_COMPILE)
  await ownerPage.getByRole('navigation', { name: 'Filter by item' }).getByRole('link', { name: 'Water bottle' }).click()
  await expect(ownerPage).toHaveURL(/category=water-bottle/, FIRST_COMPILE)
  await ownerPage.getByLabel('Filter by place').selectOption({ label: 'Near Block 34' })
  await expect(ownerPage).toHaveURL(/near=block-34/, FIRST_COMPILE)
  // The report card sits at the top; it opens by itself when nothing matches.
  const report = ownerPage.getByRole('button', { name: 'Report', exact: true })
  if (await report.isVisible()) await report.click()
  await expect(ownerPage.getByRole('heading', { name: 'Report what you lost' })).toBeVisible(FIRST_COMPILE)
  // What and where come filled in from the filters; "Today" is the default.
  await expect(ownerPage.getByLabel('What did you lose?')).toHaveValue(/.+/)
  await expect(ownerPage.getByRole('radio', { name: 'Today', exact: true })).toBeChecked()
  await ownerPage.getByLabel(/Anything only you'd know/).fill(SECRET)
  await ownerPage.getByRole('button', { name: 'Turn on alert', exact: true }).click()
  await expect(ownerPage.getByText("Saved. We'll tell you if a water bottle is posted near Block 34.")).toBeVisible(FIRST_COMPILE)

  // Me → Lost lists it, with the private text marked as private.
  await ownerPage.goto('/me?tab=lost')
  await expect(ownerPage.getByRole('list', { name: 'My lost reports' })).toContainText('Water bottle')
  await expect(ownerPage.getByText(SECRET)).toBeVisible()

  // "Looking for" shows basics only, never the description.
  await ownerPage.goto('/looking-for')
  await expect(ownerPage.getByRole('list', { name: 'Looking for in Block 34' })).toContainText('Water bottle')
  await expect(ownerPage.getByText(SECRET)).toHaveCount(0)

  // --- F-1: the finder posts a bottle in Block 33 and sees the live hint. -------
  const finderPage = await personPage(browser, finder)
  await finderPage.goto('/found/new')
  const shutter = finderPage.getByRole('button', { name: 'Take photo' })
  await expect(shutter).toBeEnabled(FIRST_COMPILE)
  await shutter.click()
  await finderPage.getByLabel('Block number or place').fill('33')
  await finderPage.getByRole('radio', { name: 'Block 33', exact: true }).check()
  await finderPage.getByRole('radio', { name: 'Water bottle', exact: true }).check()
  const n = before + 1
  await expect(finderPage.getByTestId('looking-hint')).toHaveText(
    `${n === 1 ? '1 person' : `${n} people`} lost a bottle near Block 33 this week. They'll be told first.`,
    FIRST_COMPILE,
  )
  await finderPage.getByRole('radio', { name: 'I have it', exact: true }).check()
  await finderPage.getByLabel("Ask the owner something only they'd know").fill('What sticker is on it?')
  await finderPage.getByLabel('Their answer should be').fill('A frog')
  await finderPage.getByRole('button', { name: 'Post', exact: true }).click()
  await expect(finderPage.getByRole('heading', { level: 1, name: /^Posted in \d+ seconds?\.$/ })).toBeVisible(FIRST_COMPILE)
  await expect(finderPage.getByTestId('told-line')).toContainText('who lost a bottle near here.')

  // --- L4: the owner's inbox has the match alert, linking to the item. ----------
  await ownerPage.goto('/me/inbox')
  const alert = ownerPage.getByRole('link', { name: /A water bottle was found in Block 33\. Is it yours\?/ })
  await expect(alert).toBeVisible(FIRST_COMPILE)
  await alert.click()
  await expect(ownerPage).toHaveURL(/\/item\/[a-z0-9]{8}$/, FIRST_COMPILE)
  const shortId = /\/item\/([a-z0-9]{8})$/.exec(ownerPage.url())![1]

  // --- The owner claims; the finder sees the earlier description. ---------------
  await ownerPage.getByRole('button', { name: 'This is mine' }).click()
  await ownerPage.getByLabel('What sticker is on it?').fill('A frog')
  await ownerPage.getByRole('button', { name: 'Send claim' }).click()
  await expect(ownerPage.getByRole('heading', { name: "Sent. We'll tell you when Asha decides." })).toBeVisible(FIRST_COMPILE)

  await finderPage.goto(`/me/found/${shortId}`)
  const written = finderPage.getByTestId('written-before')
  await expect(written).toContainText('Written before they saw your photo', FIRST_COMPILE)
  await expect(written).toContainText(SECRET)
})
