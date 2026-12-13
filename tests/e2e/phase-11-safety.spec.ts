// Phase 11: Wapas is safe to open. Three different accounts report one post
// from the item page and it leaves the feed and search, with a founder email
// for each report (the "test" email driver keeps them in memory, read from
// /api/dev/emails); a blocked person can't claim the blocker's item or send a
// message; a person deletes their account and their posts, lost reports and
// photos are gone while the public return count stays the same; /terms,
// /privacy and /safety show the grievance officer, "Last updated" and the
// independence line.
// Needs a dev server with EMAIL_DRIVER=test (Playwright sets it when it starts
// the server; a server already running must have it set too).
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
const INDEPENDENCE = 'Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University.'
const kolkataToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())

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
  return { id: user.id, email, firstName }
}

type Member = Awaited<ReturnType<typeof makeMember>>

async function signedInClient(who: Member) {
  const client = createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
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

/** A water bottle in Block 34, posted through the normal function (phase 04 tests the screen). */
async function postBottle(finder: Member) {
  const client = await signedInClient(finder)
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
  return { client, postId, shortId: data![0].post_short_id, blockId: block!.id, categoryId: category!.id }
}

/** `owner` claims `finder`'s bottle and `finder` approves: an open chat. */
async function approvedChat(finder: Member, owner: Member) {
  const item = await postBottle(finder)
  const ownerClient = await signedInClient(owner)
  const claim = await ownerClient.rpc('submit_claim', { p_short_id: item.shortId, p_answer: 'A frog sticker', p_note: '' })
  if (claim.error) throw claim.error
  const claimId = claim.data![0].claim_id!
  const approve = await item.client.rpc('approve_claim', { p_claim_id: claimId })
  if (approve.error) throw approve.error
  return { ...item, claimId, ownerClient }
}

async function feedCount(page: Page): Promise<number> {
  await page.goto('/')
  const line = page.getByTestId('return-count')
  if ((await line.count()) === 0) return 0
  const match = (await line.innerText()).match(/^(\d+) items? returned through Wapas$/)
  expect(match, 'the count line').not.toBeNull()
  return Number(match![1])
}

test('three reports from three accounts hide a post from the feed and search, and the founder is emailed each time', async ({
  browser,
  page,
  request,
}) => {
  test.slow()
  const founderEmail = requireEnv('FOUNDER_EMAIL')
  // 204 means the in-memory driver is on; otherwise reports would send real email.
  expect((await request.delete('/api/dev/emails')).status()).toBe(204)

  const [finder, a, b, c] = await Promise.all([
    makeMember('finder', 'Asha'),
    makeMember('reporter-a', 'Riya'),
    makeMember('reporter-b', 'Kabir'),
    makeMember('reporter-c', 'Dev'),
  ])
  const { shortId } = await postBottle(finder)
  const itemLink = `a[href="/item/${shortId}"]`
  const searchUrl = `/lost/new?category=water-bottle&blocks=block-34&when=today`

  await page.goto('/?block=block-34&category=water-bottle')
  await expect(page.locator(itemLink).first()).toBeVisible(FIRST_COMPILE)
  await page.goto(searchUrl)
  await expect(page.locator(itemLink).first()).toBeVisible(FIRST_COMPILE)

  // The finder isn't offered a report button on their own post.
  const finderPage = await personPage(browser, finder)
  await finderPage.goto(`/item/${shortId}`)
  await expect(finderPage.getByRole('heading', { level: 1 })).toBeVisible(FIRST_COMPILE)
  await expect(finderPage.getByRole('button', { name: 'Report this post' })).toHaveCount(0)

  for (const [i, who] of [a, b, c].entries()) {
    const reporter = await personPage(browser, who)
    await reporter.goto(`/item/${shortId}`)
    await reporter.getByRole('button', { name: 'Report this post' }).click()
    const sheet = reporter.getByRole('dialog', { name: 'Report this post' })
    await sheet.getByRole('radio', { name: i === 1 ? 'Personal data in photo' : 'Fake post' }).check()
    if (i === 0) await sheet.getByLabel(/Anything to add/).fill('Same photo as last week')
    await sheet.getByRole('button', { name: 'Send report' }).click()
    await expect(sheet.getByText('Thanks. The founder will look at this within 24 hours.')).toBeVisible(FIRST_COMPILE)

    // Reporting the same post twice is refused kindly.
    if (i === 0) {
      await sheet.getByRole('button', { name: 'Done' }).click()
      await reporter.getByRole('button', { name: 'Report this post' }).click()
      const again = reporter.getByRole('dialog', { name: 'Report this post' })
      await again.getByRole('radio', { name: 'Other' }).check()
      await again.getByRole('button', { name: 'Send report' }).click()
      await expect(again.getByText("You've already reported this.")).toBeVisible()
    }
    await reporter.context().close()
  }

  // Gone from the feed and search; the item page says it's being checked, with no photo.
  await page.goto('/?block=block-34&category=water-bottle')
  await expect(page.locator(itemLink)).toHaveCount(0)
  await page.goto(searchUrl)
  await expect(page.locator(itemLink)).toHaveCount(0)
  await page.goto(`/item/${shortId}`)
  await expect(page.getByRole('heading', { name: 'This post is being checked.' })).toBeVisible()
  // Within the page: the Next dev-tools logo (an <svg> in its own portal) counts as an img.
  await expect(page.getByRole('main').getByRole('img')).toHaveCount(0)

  // One founder email per report (sent just after each response), each with the reason and a link.
  await expect
    .poll(async () => (await (await request.get(`/api/dev/emails?to=${encodeURIComponent(founderEmail)}`)).json()).emails.length, {
      timeout: 15_000,
    })
    .toBe(3)
  const box = await (await request.get(`/api/dev/emails?to=${encodeURIComponent(founderEmail)}`)).json()
  for (const email of box.emails) {
    expect(email.subject).toMatch(/Wapas report: (Fake post|Personal data in photo)/)
    expect(email.subject).toContain(`/item/${shortId}`)
    // Never the hidden answer.
    expect(email.text).not.toContain('frog')
  }
  expect(box.emails.some((e: { text: string }) => e.text.includes('is hidden until you check it'))).toBe(true)
  await finderPage.context().close()
})

test("a blocked person can't claim the blocker's item or send a message", async ({ browser }) => {
  test.slow()
  const [finder, owner] = await Promise.all([makeMember('finder', 'Asha'), makeMember('owner', 'Riya')])
  const chat = await approvedChat(finder, owner)

  // The finder blocks Riya from the chat.
  const finderPage = await personPage(browser, finder)
  await finderPage.goto(`/chat/${chat.claimId}`)
  await finderPage.getByText('Report or block Riya').click()
  await finderPage.getByRole('button', { name: 'Block Riya' }).click()
  await finderPage.getByRole('button', { name: 'Yes, block Riya' }).click()
  await expect(finderPage.getByText("You've blocked Riya. They can't message you or claim your items.")).toBeVisible(FIRST_COMPILE)

  // Riya's chat is closed: no message box, and the database refuses a send.
  const ownerPage = await personPage(browser, owner)
  await ownerPage.goto(`/chat/${chat.claimId}`)
  await expect(ownerPage.getByText('This chat has closed.')).toBeVisible(FIRST_COMPILE)
  await expect(ownerPage.getByLabel('Message Asha')).toHaveCount(0)
  const sent = await chat.ownerClient.from('messages').insert({ claim_id: chat.claimId, body: 'Hello?' })
  expect(sent.error).not.toBeNull()

  // The item reopened for others.
  const { data: reopened } = await admin.from('found_posts').select('status').eq('id', chat.postId).single()
  expect(reopened!.status).toBe('with_finder')

  // A new item from Asha: Riya gets no claim form, and the database refuses a claim.
  const next = await postBottle(finder)
  await ownerPage.goto(`/item/${next.shortId}/claim`)
  await expect(ownerPage.getByRole('heading', { level: 1 })).toBeVisible(FIRST_COMPILE)
  await expect(ownerPage.locator('#claim-answer')).toHaveCount(0)
  const claim = await chat.ownerClient.rpc('submit_claim', { p_short_id: next.shortId, p_answer: 'A frog sticker', p_note: '' })
  expect(claim.error?.message).toContain("You can't claim this item")

  await finderPage.context().close()
  await ownerPage.context().close()
})

test('deleting an account removes posts, lost reports and photos, and the return count stays the same', async ({ browser, page }) => {
  test.slow()
  const [leaving, keeper] = await Promise.all([makeMember('leaving', 'Meera'), makeMember('keeper', 'Tara')])

  // Meera returned a bottle to Tara (confirmed), has an open post, and a lost report.
  const returned = await approvedChat(leaving, keeper)
  expect((await returned.client.rpc('mark_returned', { p_claim_id: returned.claimId })).error).toBeNull()
  expect((await returned.ownerClient.rpc('confirm_return', { p_claim_id: returned.claimId })).error).toBeNull()
  const open = await postBottle(leaving)
  const lost = await open.client.rpc('save_lost_report', {
    p_category_id: open.categoryId,
    p_block_ids: [open.blockId],
    p_lost_from: kolkataToday(),
    p_lost_to: kolkataToday(),
    p_description: 'Blue steel bottle',
  })
  if (lost.error) throw lost.error

  const countBefore = await feedCount(page)
  expect((await admin.storage.from('found-photos').list(leaving.id)).data!.length).toBeGreaterThan(0)

  const leavingPage = await personPage(browser, leaving)
  await leavingPage.goto('/me/settings')
  await leavingPage.getByRole('button', { name: 'Delete my account' }).click()
  const sheet = leavingPage.getByRole('dialog', { name: 'Delete your account?' })
  await expect(sheet).toContainText('your posts and their photos')
  // The red button stays off until the word is typed.
  await expect(sheet.getByRole('button', { name: 'Delete my account' })).toBeDisabled()
  await sheet.getByLabel(/Type .delete. to confirm/).fill('delete')
  await sheet.getByRole('button', { name: 'Delete my account' }).click()
  await expect(leavingPage.getByRole('heading', { name: 'Your account is deleted' })).toBeVisible(FIRST_COMPILE)
  await leavingPage.context().close()

  expect((await admin.from('profiles').select('id').eq('id', leaving.id)).data).toHaveLength(0)
  expect((await admin.from('found_posts').select('id').eq('id', open.postId)).data).toHaveLength(0)
  expect((await admin.from('found_posts').select('id').eq('finder_id', leaving.id)).data).toHaveLength(0)
  expect((await admin.from('lost_reports').select('id').eq('owner_id', leaving.id)).data).toHaveLength(0)
  expect((await admin.storage.from('found-photos').list(leaving.id)).data ?? []).toHaveLength(0)
  const { data: log } = await admin
    .from('activity_log')
    .select('actor_id, meta')
    .eq('action', 'account_deleted')
    .order('created_at', { ascending: false })
    .limit(1)
  expect(log![0].actor_id).toBeNull()
  expect(JSON.stringify(log![0].meta)).not.toContain(leaving.email)

  expect(await feedCount(page)).toBe(countBefore)
})

test('Terms, Privacy and Safety show the grievance officer, the date and the independence line', async ({ page }) => {
  const name = process.env.GRIEVANCE_NAME?.trim() || 'The founder'
  for (const path of ['/terms', '/privacy', '/safety']) {
    await page.goto(path)
    await expect(page.getByText(/^Last updated: /)).toBeVisible(FIRST_COMPILE)
    await expect(page.getByText(`Grievance officer: ${name}`)).toBeVisible()
    const email = process.env.GRIEVANCE_EMAIL?.trim()
    if (email) await expect(page.getByRole('link', { name: email })).toBeVisible()
    if (path !== '/safety') await expect(page.getByText(INDEPENDENCE).first()).toBeVisible()
  }
  await page.goto('/terms')
  await expect(page.getByText(/no cash value/i).first()).toBeVisible()
  await expect(page.getByText(/within 15 days/i).first()).toBeVisible()
})
