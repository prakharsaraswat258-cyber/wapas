// Phase 12: an opted-in finder with an owner-confirmed return shows on
// /returners with first name and badge; one who didn't opt in doesn't. The
// finder opts in from Me -> Points & badges. The block poster renders a QR
// for the post form and prints on exactly one A4 page; an unknown block gets
// the not-found page.
import { expect, test, type Page } from '@playwright/test'
import { loadEnvFiles } from '../../scripts/lib/env'
import { createSeedClient } from '../../scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])
const admin = createSeedClient()
const created: string[] = []
const posts: string[] = []
const FIRST_COMPILE = { timeout: 20_000 }
// Unique names, so real rows on the dev list can't be mistaken for these.
const suffix = Array.from({ length: 4 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('')

test.afterAll(async () => {
  if (posts.length) await admin.from('returns').delete().in('found_post_id', posts)
  if (posts.length) await admin.from('found_posts').delete().in('id', posts)
  await deleteTestUsers(admin, created)
})

async function makeMember(label: string, firstName: string) {
  const email = testEmail(label)
  const user = await createTestUser(admin, email)
  created.push(user.id)
  await admin.from('profiles').update({ first_name: firstName, age_ok_at: new Date().toISOString() }).eq('id', user.id)
  return { id: user.id, email, firstName }
}

type Member = Awaited<ReturnType<typeof makeMember>>

/** A real (not sample) post and an owner-confirmed return this month that earned points, with the first badge (confirm_return's own path is phase 07's test). */
async function confirmedReturn(finder: Member, owner: Member) {
  const { data: block } = await admin.from('blocks').select('id').eq('slug', 'block-34').single()
  const { data: category } = await admin.from('categories').select('id').eq('slug', 'water-bottle').single()
  const { data: post, error } = await admin
    .from('found_posts')
    .insert({ finder_id: finder.id, block_id: block!.id, category_id: category!.id, status: 'returned', is_sample: false, closes_at: new Date(Date.now() + 60 * 86_400_000).toISOString() })
    .select('id')
    .single()
  if (error) throw error
  posts.push(post.id)
  const { error: returnError } = await admin.from('returns').insert({
    found_post_id: post.id,
    finder_id: finder.id,
    owner_id: owner.id,
    marked_by: 'owner',
    owner_confirmed_at: new Date().toISOString(),
    points_given: 10,
    badge_level: 1,
  })
  if (returnError) throw returnError
  await admin.from('badges').insert({ person_id: finder.id, level: 1 })
  await admin.from('profiles').update({ points: 10 }).eq('id', finder.id)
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

test('an opted-in finder shows on Returners with first name and badge; an opted-out one does not', async ({ page }) => {
  test.setTimeout(120_000)
  const listed = await makeMember('ret-listed', `Ira${suffix}`)
  const unlisted = await makeMember('ret-unlisted', `Kabir${suffix}`)
  const owner = await makeMember('ret-owner', `Riya${suffix}`)
  await confirmedReturn(listed, owner)
  await confirmedReturn(unlisted, owner)

  // The finder turns it on from Me -> Points & badges.
  await signIn(page, listed)
  await page.goto('/me?tab=points')
  const firstBadge = page.getByRole('list', { name: 'Badges' }).getByRole('listitem').filter({ hasText: 'First return' })
  await expect(firstBadge).toContainText('Earned', FIRST_COMPILE)
  const toggle = page.getByRole('switch', { name: /Show me on the Returners list/ })
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await expect.poll(async () => (await admin.from('profiles').select('on_returners_list').eq('id', listed.id).single()).data?.on_returners_list).toBe(true)

  await page.goto('/returners')
  const list = page.getByRole('list', { name: /^Returners in / }).first()
  const row = list.getByRole('listitem').filter({ hasText: listed.firstName })
  await expect(row).toBeVisible(FIRST_COMPILE)
  await expect(row).toContainText('Badge: First return')
  await expect(row).toContainText(/1\s*return$/)
  await expect(page.getByText(unlisted.firstName)).toHaveCount(0)
  // Never a surname or email.
  await expect(page.getByText(listed.email)).toHaveCount(0)

  // Turning it off takes them off at once.
  await page.goto('/me/settings')
  await page.getByRole('switch', { name: /Show me on the Returners list/ }).uncheck()
  await expect.poll(async () => (await admin.from('profiles').select('on_returners_list').eq('id', listed.id).single()).data?.on_returners_list).toBe(false)
  await page.goto('/returners')
  await expect(page.getByRole('heading', { level: 1, name: 'Returners' })).toBeVisible()
  await expect(page.getByText(listed.firstName)).toHaveCount(0)
})

test('the block poster has a QR for the post form and prints on one A4 page', async ({ page, browserName }) => {
  await page.goto('/poster/block-34')
  const poster = page.getByRole('article', { name: 'Poster for Block 34' })
  await expect(poster).toBeVisible(FIRST_COMPILE)
  await expect(poster).toContainText('Found something here?')
  await expect(poster).toContainText('Scan, snap, done.')
  await expect(poster).toContainText('Free. Takes about a minute.')
  await expect(poster).toContainText('Not affiliated with or endorsed by Lovely Professional University.')
  await expect(poster.getByRole('img', { name: /QR code for http.*\/found\/new\?block=block-34$/ })).toBeVisible()
  await expect(poster.locator('svg')).toHaveCount(1)

  test.skip(browserName !== 'chromium', 'PDF printing is Chromium only')
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true })
  const pages = pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []
  expect(pages).toHaveLength(1)
})

test('an unknown block has no poster', async ({ page }) => {
  // The root loading.tsx streams every page, so Next sends the not-found page
  // with status 200 and a noindex tag (Next docs: loading.md "Status codes").
  await page.goto('/poster/no-such-block')
  await expect(page.getByRole('heading', { level: 1, name: "We couldn't find that" })).toBeVisible(FIRST_COMPILE)
  await expect(page.getByRole('article')).toHaveCount(0)
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toHaveCount(1)
})
