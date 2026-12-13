import { expect, test } from '@playwright/test'

test('home shows the wordmark and the four bottom-bar items, and no footer', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('banner').getByText('wapas', { exact: true })).toBeVisible()

  const bar = page.getByRole('navigation', { name: 'Main' })
  const items = bar.getByRole('link')
  await expect(items).toHaveCount(4)
  for (const name of ['Found', 'I found something', 'Lost something?', 'Me']) {
    await expect(bar.getByRole('link', { name, exact: true })).toBeVisible()
  }

  // The pages about Wapas live at the end of Me, not in a footer on every page.
  await expect(page.getByRole('contentinfo')).toHaveCount(0)

  // Nothing scrolls sideways at phone width.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
