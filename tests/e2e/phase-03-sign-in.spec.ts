import { expect, test, type Page } from '@playwright/test'
import { loadEnvFiles } from '../../scripts/lib/env'
import { createSeedClient } from '../../scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])
const admin = createSeedClient()
const created: string[] = []

test.afterAll(async () => {
  await deleteTestUsers(admin, created)
})

// The sheet asks Supabase to email a code. Tests answer that request here, so
// nothing is ever sent to the @example.test address; the code itself comes
// from the admin API.
async function stubCodeEmail(page: Page) {
  await page.route('**/auth/v1/otp*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  )
}

const sheet = (page: Page) => page.getByRole('dialog')
// The first visit to a route makes the dev server compile it (and its server
// actions), which can take longer than the default 5 s.
const FIRST_COMPILE = { timeout: 20_000 }

test('browsing never opens the sign-in sheet', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('list', { name: 'Found items' })).toBeVisible()
  await expect(sheet(page)).toHaveCount(0)

  await page.getByRole('list', { name: 'Found items' }).getByRole('link').first().click()
  await expect(page).toHaveURL(/\/item\/[a-z0-9]{8}$/, FIRST_COMPILE)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(sheet(page)).toHaveCount(0)

  await page.goto('/desks')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(sheet(page)).toHaveCount(0)
})

test('email-code sign-in keeps the draft and finishes the action', async ({ page }) => {
  // Two server round trips per step, and the first run compiles each route.
  test.slow()
  const email = testEmail('sheet')
  const user = await createTestUser(admin, email)
  created.push(user.id)
  await stubCodeEmail(page)

  await page.goto('/dev/sign-in')
  const note = 'Blue bottle, left by the window'
  await page.getByLabel('Note').fill(note)
  await page.getByRole('button', { name: 'Save note' }).click()

  await expect(sheet(page)).toBeVisible()
  await expect(sheet(page).getByRole('heading', { name: 'One quick step' })).toBeVisible()
  await expect(sheet(page).getByText('To save this note')).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Continue with Google' })).toBeVisible()

  await sheet(page).getByRole('button', { name: 'Use email instead' }).click()
  await sheet(page).getByLabel('Email').fill(email)
  await sheet(page).getByRole('button', { name: 'Send code' }).click()
  await expect(sheet(page).getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await expect(sheet(page).getByText(email)).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: /Resend code in \d+ s/ })).toBeDisabled()

  // A wrong code: clear message, still in the sheet.
  await sheet(page).getByLabel('Digit 1').fill('000000')
  await expect(sheet(page).getByRole('alert')).toHaveText("That code didn't work. Check the email or resend.")

  const code = await emailCodeFor(admin, email)
  await sheet(page).getByLabel('Digit 1').fill(code)

  // First sign-in: first name and age tick are both required.
  await expect(sheet(page).getByRole('heading', { name: 'Nearly there' })).toBeVisible(FIRST_COMPILE)
  await sheet(page).getByRole('button', { name: 'Done' }).click()
  await expect(sheet(page).getByRole('alert')).toHaveText('Add your first name.')
  await sheet(page).getByLabel('What should we call you?').fill('Asha')
  await sheet(page).getByRole('button', { name: 'Done' }).click()
  await expect(sheet(page).getByRole('alert')).toHaveText('Tick the box to carry on.')
  await sheet(page).getByLabel("I'm 18 or older, or my parent/guardian is okay with me using Wapas.").check()
  await sheet(page).getByRole('button', { name: 'Done' }).click()

  // Back on the same page, input intact, action finished.
  await expect(sheet(page)).toHaveCount(0)
  await expect(page).toHaveURL(/\/dev\/sign-in$/)
  await expect(page.getByLabel('Note')).toHaveValue(note)
  await expect(page.getByRole('status')).toHaveText(`Saved: ${note}`)

  // Signed in now: the sheet never opens again.
  await page.getByLabel('Note').fill('Second note')
  await page.getByRole('button', { name: 'Save note' }).click()
  await expect(page.getByRole('status')).toHaveText('Saved: Second note')
  await expect(sheet(page)).toHaveCount(0)

  const { data: profile } = await admin.from('profiles').select('first_name, age_ok_at').eq('id', user.id).single()
  expect(profile!.first_name).toBe('Asha')
  expect(profile!.age_ok_at).not.toBeNull()
  const { data: log } = await admin.from('activity_log').select('action').eq('actor_id', user.id)
  expect(log!.map((row) => row.action).sort()).toEqual(['sign_in', 'sign_up'])

  await page.goto('/me')
  await expect(page.getByRole('heading', { level: 1, name: 'Hi, Asha' })).toBeVisible(FIRST_COMPILE)
  await expect(page.getByText('Nothing here yet.')).toBeVisible()
})

/** Signs in a user who already finished the first-time step, from the page's own Sign in button. */
async function signInReturning(page: Page, label: string, firstName: string) {
  const email = testEmail(label)
  const user = await createTestUser(admin, email)
  created.push(user.id)
  await admin.from('profiles').update({ first_name: firstName, age_ok_at: new Date().toISOString() }).eq('id', user.id)
  await stubCodeEmail(page)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await sheet(page).getByRole('button', { name: 'Use email instead' }).click()
  await sheet(page).getByLabel('Email').fill(email)
  await sheet(page).getByRole('button', { name: 'Send code' }).click()
  await sheet(page).getByLabel('Digit 1').fill(await emailCodeFor(admin, email))
  await expect(sheet(page)).toHaveCount(0, FIRST_COMPILE)
  return user
}

test('a returning user signs in without the first-time step', async ({ page }) => {
  await page.goto('/me')
  await signInReturning(page, 'returning', 'Ravi')
  await expect(page).toHaveURL(/\/me$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Hi, Ravi' })).toBeVisible()
})

test('settings: change the display name, then sign out', async ({ page }) => {
  await page.goto('/me/settings')
  await expect(page.getByText('Sign in to change your settings.')).toBeVisible(FIRST_COMPILE)
  const user = await signInReturning(page, 'settings', 'Meera')

  await expect(page.getByLabel('Display name')).toHaveValue('Meera')
  await page.getByLabel('Display name').fill('Meera K')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByText("Saved. We'll call you Meera K.")).toBeVisible(FIRST_COMPILE)
  const { data } = await admin.from('profiles').select('first_name').eq('id', user.id).single()
  expect(data!.first_name).toBe('Meera K')

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/$/, FIRST_COMPILE)
  await page.goto('/me')
  await expect(page.getByText('Sign in to see your posts and claims.')).toBeVisible()
})

test('a banned user is signed out and shown the banned page', async ({ page }) => {
  await page.goto('/me')
  const user = await signInReturning(page, 'banned', 'Kabir')
  await expect(page.getByRole('heading', { level: 1, name: 'Hi, Kabir' })).toBeVisible()

  await admin.from('profiles').update({ status: 'banned' }).eq('id', user.id)
  await page.goto('/me')
  await expect(page).toHaveURL(/\/banned$/, FIRST_COMPILE)
  await expect(page.getByRole('heading', { level: 1, name: "This account can't use Wapas" })).toBeVisible()

  // Signed out: the next page is the signed-out view, not the banned page again.
  await page.goto('/me')
  await expect(page.getByText('Sign in to see your posts and claims.')).toBeVisible()
})

test('a cancelled Google sign-in comes back to the sheet with the draft', async ({ page }) => {
  let redirectTo = ''
  // Stand in for Google: the person cancels, so Supabase sends them to the callback without a code.
  await page.route('**/auth/v1/authorize*', (route) => {
    redirectTo = new URL(route.request().url()).searchParams.get('redirect_to') ?? ''
    return route.fulfill({ status: 302, headers: { location: redirectTo } })
  })

  await page.goto('/dev/sign-in')
  await page.getByLabel('Note').fill('Black umbrella')
  await page.getByRole('button', { name: 'Save note' }).click()
  await sheet(page).getByRole('button', { name: 'Continue with Google' }).click()

  await expect(page).toHaveURL(/\/auth\/auth-code-error/)
  expect(new URL(redirectTo).pathname).toBe('/auth/callback')
  expect(new URL(redirectTo).searchParams.get('next')).toBe('/dev/sign-in')
  await page.getByRole('link', { name: 'Try again' }).click()

  await expect(page).toHaveURL(/\/dev\/sign-in$/)
  await expect(page.getByLabel('Note')).toHaveValue('Black umbrella')
  await expect(sheet(page).getByRole('heading', { name: 'One quick step' })).toBeVisible()
})

test('the callback refuses to redirect off-site', async ({ page }) => {
  await page.goto('/auth/callback?next=https://evil.example/')
  await expect(page).toHaveURL(/\/auth\/auth-code-error\?next=%2F$/)
})
