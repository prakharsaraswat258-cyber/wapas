import { expect, test } from '@playwright/test'
import { formatDate } from '../../lib/format/time'

const FIRST_COMPILE = { timeout: 20_000 }

const INDEPENDENCE_LINE =
  'Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University.'

test('filter the feed by Block 34 and open the water bottle at the desk', async ({ page }) => {
  test.slow()
  await page.goto('/')

  await page.getByRole('navigation', { name: 'Filter by block' }).getByRole('link', { name: 'Block 34', exact: true }).click()
  await expect(page).toHaveURL(/[?&]block=block-34\b/)

  const cards = page.getByRole('list', { name: 'Found items' }).getByRole('listitem')
  await expect(cards.first()).toBeVisible(FIRST_COMPILE)
  const count = await cards.count()
  expect(count).toBeGreaterThan(0)
  for (let i = 0; i < count; i++) {
    await expect(cards.nth(i)).toContainText('Block 34')
    await expect(cards.nth(i)).not.toContainText(/Block 3[^4]|Library|Hostel/)
  }

  await cards.filter({ hasText: 'Water bottle' }).getByRole('link').click()
  await expect(page).toHaveURL(/\/item\/[a-z0-9]{8}$/, FIRST_COMPILE)
  await expect(page.getByRole('heading', { level: 1, name: 'Water bottle' })).toBeVisible(FIRST_COMPILE)

  // Seeded desk: last checked 2 days ago (Kolkata date).
  const lastChecked = formatDate(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10))
  await expect(page.getByRole('heading', { name: 'Block 34 security post' })).toBeVisible()
  await expect(page.getByText('8 am to 8 pm, every day')).toBeVisible()
  await expect(page.getByText(`Last checked ${lastChecked}`)).toBeVisible()
  await expect(page.getByText('Bring your ID.', { exact: false })).toBeVisible()
  // Rule C7: no in-app claim for items at a desk.
  await expect(page.getByRole('button', { name: /This is mine/ })).toHaveCount(0)
  await expect(page.getByText('Wapas is for lost items.', { exact: false })).toBeVisible()
  await expect(page.getByText(INDEPENDENCE_LINE)).toBeVisible()
})

test('item pages carry WhatsApp preview tags', async ({ page }) => {
  await page.goto('/?block=block-34&category=water-bottle')
  await page.getByRole('list', { name: 'Found items' }).getByRole('link').first().click()
  await expect(page).toHaveURL(/\/item\//)

  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Water bottle found in Block 34')
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    'content',
    /^Found (\d+ hours? ago|\d+ minutes? ago|just now)\. Is it yours\? Check on Wapas\.$/,
  )
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/found-photos\/sample\/[a-z0-9]{8}-thumb\.jpg$/)

  const share = page.getByRole('link', { name: 'Share on WhatsApp' })
  await expect(share).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=Water%20bottle%20found%20in%20Block%2034%20/)
})

test('an ID card never shows its photo and names only the initial', async ({ page }) => {
  test.slow()
  await page.goto('/?category=id-card')
  const card = page.getByRole('list', { name: 'Found items' }).getByRole('listitem').first()
  await expect(card).toContainText('name starts with P', FIRST_COMPILE)
  await expect(card).toContainText('Photo hidden to protect the owner')
  await expect(card.locator('img')).toHaveCount(0)

  await card.getByRole('link').click()
  await expect(page.getByRole('heading', { level: 1, name: 'ID card' })).toBeVisible(FIRST_COMPILE)
  await expect(page.locator('main img')).toHaveCount(0)
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'ID card found in Block 33')
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /Name starts with P\./)
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(0)
  // With the finder: "This is mine" is visible (claiming opened in phase 05).
  await expect(page.getByRole('button', { name: 'This is mine' })).toBeVisible()
})

test('older open posts leave the feed but stay on the block desk page', async ({ page }) => {
  await page.goto('/?block=block-32&category=umbrella-clothing')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'No umbrella or clothing in Block 32 in the last 7 days.',
  )
  // Empty state: the block's desk and the post link, never a dead end.
  await expect(page.getByRole('heading', { name: 'Block 32 front counter' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Post a found item' })).toHaveAttribute('href', '/found/new')

  await page.goto('/desks/block-32')
  await expect(page.getByRole('list', { name: 'Found items' })).toContainText('Umbrella or clothing')
})

test('a block without a desk points to the nearest listed desk', async ({ page }) => {
  await page.goto('/desks/block-33')
  await expect(page.getByText('No listed desk here yet. The nearest listed desk is in')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Block 32 front counter' })).toBeVisible()
})

test('unknown items get a friendly 404', async ({ page }) => {
  const response = await page.goto('/item/zzzzzzzz')
  expect(response?.status()).toBe(404)
  await expect(page.getByRole('heading', { name: "We couldn't find that" })).toBeVisible()
  await expect(page.getByRole('link', { name: 'See desks' })).toBeVisible()
})

test('every public page ends with the independence line', async ({ page }) => {
  test.slow()
  for (const path of ['/', '/desks', '/desks/block-34', '/how-it-works', '/about', '/safety', '/privacy', '/terms', '/found/new']) {
    await page.goto(path)
    // In the footer (CLAUDE.md: every public page footer ends with it); /privacy also repeats it in the page.
    await expect(page.getByRole('contentinfo').getByText(INDEPENDENCE_LINE), path).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, path).toBeLessThanOrEqual(0)
  }
})
