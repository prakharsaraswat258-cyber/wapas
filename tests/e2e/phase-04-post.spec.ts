// Phase 04: post a found item in under a minute (F-1, F-2, Me → Found by me).
// Pixel 7 viewport with Chromium's fake camera (playwright.config.ts).
import exifr from 'exifr'
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { loadEnvFiles, requireEnv } from '../../scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '../../scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])
const admin = createSeedClient()
const created: string[] = []

test.afterAll(async () => {
  // Deleting the users deletes their posts by cascade; then their photos.
  await deleteTestUsers(admin, created)
  for (const bucket of ['found-photos', 'found-photos-private']) {
    for (const id of created) {
      const { data } = await admin.storage.from(bucket).list(id)
      if (data?.length) await admin.storage.from(bucket).remove(data.map((f) => `${id}/${f.name}`))
    }
  }
})

const FIRST_COMPILE = { timeout: 20_000 }
const sheet = (page: Page) => page.getByRole('dialog')
const posted = (page: Page) => page.getByRole('heading', { level: 1, name: /^Posted in \d+ seconds?\.$/ })

async function stubCodeEmail(page: Page) {
  await page.route('**/auth/v1/otp*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  )
}

/** Signs in a returning user (finished profile) from the Me page. */
async function signInReturning(page: Page, label: string, firstName: string) {
  const email = testEmail(label)
  const user = await createTestUser(admin, email)
  created.push(user.id)
  await admin.from('profiles').update({ first_name: firstName, age_ok_at: new Date().toISOString() }).eq('id', user.id)
  await stubCodeEmail(page)
  await page.goto('/me')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await sheet(page).getByRole('button', { name: 'Use email instead' }).click()
  await sheet(page).getByLabel('Email').fill(email)
  await sheet(page).getByRole('button', { name: 'Send code' }).click()
  await sheet(page).getByLabel('Digit 1').fill(await emailCodeFor(admin, email))
  await expect(page.getByRole('heading', { level: 1, name: `Hi, ${firstName}` })).toBeVisible(FIRST_COMPILE)
  return user
}

async function takePhoto(page: Page) {
  const shutter = page.getByRole('button', { name: 'Take photo' })
  await expect(shutter).toBeEnabled(FIRST_COMPILE)
  await shutter.click()
  await expect(page.getByRole('img', { name: 'Your photo' })).toBeVisible()
}

async function postedSeconds(page: Page) {
  await expect(posted(page)).toBeVisible(FIRST_COMPILE)
  const text = (await posted(page).textContent()) ?? ''
  return Number(/Posted in (\d+) seconds?/.exec(text)![1])
}

async function newestPostBy(userId: string) {
  const { data, error } = await admin
    .from('found_posts')
    .select('id, short_id, block_id, category_id, status, desk_id, hidden_question, id_initial, seconds_to_post, photo_path, thumb_path, photo_is_private, room_spot, item_name')
    .eq('finder_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single()
  if (error) throw error
  return data
}

async function idOf(table: 'blocks' | 'categories', slug: string) {
  const { data } = await admin.from(table).select('id').eq('slug', slug).single()
  return data!.id
}

test('a signed-out first-time finder posts from a poster QR, signing in on the way', async ({ page }) => {
  test.slow()
  const email = testEmail('poster')
  const user = await createTestUser(admin, email)
  created.push(user.id)
  await stubCodeEmail(page)

  await page.goto('/found/new?block=block-34')
  await expect(page.getByRole('heading', { level: 1, name: 'I found something' })).toBeVisible()
  await expect(page.getByText('Takes about a minute.')).toBeVisible()
  await expect(page.getByRole('timer')).toBeVisible()
  await takePhoto(page)

  // Block 34 is pre-picked from the QR.
  await expect(page.getByRole('radio', { name: 'Block 34', exact: true })).toBeChecked()
  const post = page.getByRole('button', { name: 'Post', exact: true })
  await expect(post).toBeDisabled()
  await page.getByRole('radio', { name: 'Water bottle', exact: true }).check()
  await page.getByLabel('Room or spot').fill('Room 302, back row')
  await page.getByRole('radio', { name: 'I have it', exact: true }).check()
  // Required for "I have it" (rule PO1): still disabled until question and answer are in.
  await expect(post).toBeDisabled()
  await page.getByRole('button', { name: 'What sticker is on it?' }).click()
  await expect(page.getByLabel("Ask the owner something only they'd know")).toHaveValue('What sticker is on it?')
  await page.getByLabel('Their answer should be').fill('A green frog')
  await expect(post).toBeEnabled()
  await post.click()

  // The phase-03 sheet: email code, then the first-time step.
  await expect(sheet(page).getByRole('heading', { name: 'One quick step' })).toBeVisible()
  await expect(sheet(page).getByText('To post this')).toBeVisible()
  await sheet(page).getByRole('button', { name: 'Use email instead' }).click()
  await sheet(page).getByLabel('Email').fill(email)
  await sheet(page).getByRole('button', { name: 'Send code' }).click()
  await sheet(page).getByLabel('Digit 1').fill(await emailCodeFor(admin, email))
  await expect(sheet(page).getByRole('heading', { name: 'Nearly there' })).toBeVisible(FIRST_COMPILE)
  await sheet(page).getByLabel('What should we call you?').fill('Aman')
  await sheet(page).getByLabel("I'm 18 or older, or my parent/guardian is okay with me using Wapas.").check()
  await sheet(page).getByRole('button', { name: 'Done' }).click()

  // Publishing carries on by itself, draft intact.
  const seconds = await postedSeconds(page)
  await expect(page.getByText('Thank you, Aman.')).toBeVisible()
  await expect(page.getByText("Timer doesn't count signing in.")).toBeVisible()
  await expect(page.getByText("We'll tell you when someone claims it.")).toBeVisible()
  await expect(page.getByRole('link', { name: 'Share to WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=Water%20bottle%20found%20in%20Block%2034%20/)

  const row = await newestPostBy(user.id)
  expect(row).toMatchObject({
    block_id: await idOf('blocks', 'block-34'),
    category_id: await idOf('categories', 'water-bottle'),
    status: 'with_finder',
    room_spot: 'Room 302, back row',
    hidden_question: 'What sticker is on it?',
    photo_is_private: false,
    seconds_to_post: seconds,
  })
  const { data: secret } = await admin.from('found_post_secrets').select('answer').eq('found_post_id', row.id).single()
  expect(secret!.answer).toBe('A green frog')

  // Done goes to the item page; the post is public.
  await page.getByRole('link', { name: 'Done' }).click()
  await expect(page).toHaveURL(new RegExp(`/item/${row.short_id}$`), FIRST_COMPILE)
  await expect(page.getByRole('heading', { level: 1, name: 'Water bottle' })).toBeVisible()
  // Claiming arrives in phase 05.
  await expect(page.getByRole('button', { name: /This is mine/ })).toBeDisabled()
})

test('a signed-in returning finder posts a water bottle in under a minute', async ({ page }) => {
  test.slow()
  const user = await signInReturning(page, 'returning-finder', 'Neha')

  await page.getByRole('link', { name: 'I found something' }).click()
  await expect(page).toHaveURL(/\/found\/new$/)
  await takePhoto(page)
  await page.getByLabel('Block number or place').fill('34')
  await page.getByRole('radio', { name: 'Block 34', exact: true }).check()
  await page.getByRole('radio', { name: 'Water bottle', exact: true }).check()
  await page.getByRole('radio', { name: 'I have it', exact: true }).check()
  await page.getByLabel("Ask the owner something only they'd know").fill('What colour is the lid?')
  await page.getByLabel('Their answer should be').fill('Grey')
  await page.getByRole('button', { name: 'Post', exact: true }).click()

  const seconds = await postedSeconds(page)
  expect(seconds).toBeGreaterThan(0)
  expect(seconds).toBeLessThan(60)
  await expect(page.getByText('Thank you, Neha.')).toBeVisible()
  await expect(page.getByText("Timer doesn't count signing in.")).toHaveCount(0)
  expect((await newestPostBy(user.id)).seconds_to_post).toBe(seconds)

  // Me → Found by me, then the finder's own page with the hidden answer.
  await page.goto('/me')
  const mine = page.getByRole('list', { name: 'Found by me' })
  await expect(mine.getByText('Water bottle · Block 34')).toBeVisible(FIRST_COMPILE)
  await expect(mine.getByText('With you')).toBeVisible()
  await mine.getByRole('link').first().click()
  await expect(page.getByText('What colour is the lid?')).toBeVisible(FIRST_COMPILE)
  await expect(page.getByText('Grey', { exact: true })).toBeVisible()

  // Edit: left where found, with a spot.
  await page.getByLabel('Room or spot').fill('Bench by the lift')
  await page.getByRole('radio', { name: 'Left it where I found it', exact: true }).check()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved.')).toBeVisible(FIRST_COMPILE)
  const edited = await newestPostBy(user.id)
  expect(edited).toMatchObject({ status: 'left_in_place', room_spot: 'Bench by the lift' })

  // Close it.
  await page.getByRole('button', { name: 'Close it' }).click()
  await page.getByRole('button', { name: 'No longer have it' }).click()
  await expect(page.getByText('Closed. Thanks for letting us know.')).toBeVisible(FIRST_COMPILE)
  expect((await newestPostBy(user.id)).status).toBe('unclaimed_closed')

  // Delete it, photos included.
  await page.reload()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Yes, delete it' }).click()
  await expect(page).toHaveURL(/\/me$/, FIRST_COMPILE)
  await expect(page.getByText('Nothing here yet. Found something? Post it in a minute.')).toBeVisible()
  const { data: files } = await admin.storage.from('found-photos').list(user.id)
  expect(files ?? []).toEqual([])
})

test('an ID card shows publicly with no photo, and its photo is not public', async ({ page, browser }) => {
  test.slow()
  const user = await signInReturning(page, 'id-card', 'Ishaan')

  await page.goto('/found/new?block=block-33')
  await page.getByRole('button', { name: "It's an ID card" }).click(FIRST_COMPILE)
  // Rule PO2: warned before the photo is taken.
  await expect(page.getByText('Cover the name, photo and number first.')).toBeVisible()
  await takePhoto(page)
  await expect(page.getByRole('radio', { name: 'ID card', exact: true })).toBeChecked()
  // Phone, wallet, laptop, ID card: the valuable nudge names the nearest security desk (rule PO3).
  await expect(page.getByRole('note')).toContainText('Best handed to Block 34 security post, 8 am to 8 pm, every day.')
  await page.getByRole('radio', { name: 'I have it', exact: true }).check()
  // An initial instead of a hidden question.
  await expect(page.getByLabel("Ask the owner something only they'd know")).toHaveCount(0)
  await page.getByLabel('First letter of the name on the card').fill('p')
  await expect(page.getByLabel('First letter of the name on the card')).toHaveValue('P')
  await page.getByRole('button', { name: 'Post', exact: true }).click()
  await postedSeconds(page)

  const row = await newestPostBy(user.id)
  expect(row).toMatchObject({ photo_is_private: true, id_initial: 'P', hidden_question: null })

  // Signed out, in a fresh browser: no photo, the initial, the hidden-photo line.
  const visitor = await browser.newContext()
  const anon = await visitor.newPage()
  await anon.goto(`/item/${row.short_id}`)
  await expect(anon.getByRole('heading', { level: 1, name: 'ID card' })).toBeVisible(FIRST_COMPILE)
  await expect(anon.getByText('Name starts with P')).toBeVisible()
  await expect(anon.getByText('Photo hidden to protect the owner')).toBeVisible()
  await expect(anon.locator('article img')).toHaveCount(0)
  await visitor.close()

  // The stored photo is in the private bucket and not readable by URL.
  const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL')
  for (const bucket of ['found-photos-private', 'found-photos']) {
    const response = await fetchWithRetry(`${url}/storage/v1/object/public/${bucket}/${row.photo_path}`)
    expect(response.ok, bucket).toBe(false)
  }
  const { data: stored } = await admin.storage.from('found-photos-private').download(row.photo_path!)
  expect(stored!.size).toBeGreaterThan(1000)
})

test('a gallery photo with GPS is stored without any EXIF data', async ({ page }) => {
  test.slow()
  const fixture = readFileSync('tests/fixtures/gps-tagged.jpg')
  // The fixture really carries GPS, so the check below means something.
  expect(await exifr.gps(fixture)).toMatchObject({ latitude: expect.closeTo(31.25, 1) })

  const user = await signInReturning(page, 'gps', 'Simran')
  await page.goto('/found/new?block=block-34')
  await expect(page.getByRole('button', { name: 'Take photo' })).toBeEnabled(FIRST_COMPILE)
  await page.getByTestId('gallery-input').setInputFiles('tests/fixtures/gps-tagged.jpg')
  await expect(page.getByRole('img', { name: 'Your photo' })).toBeVisible()
  await page.getByRole('radio', { name: 'Bag', exact: true }).check()
  await page.getByRole('radio', { name: 'Left it where I found it', exact: true }).check()
  await page.getByRole('button', { name: 'Post', exact: true }).click()
  await postedSeconds(page)
  await expect(page.getByText('The owner will be sent to where you left it.')).toBeVisible()

  const row = await newestPostBy(user.id)
  for (const path of [row.photo_path!, row.thumb_path!]) {
    const { data, error } = await admin.storage.from('found-photos').download(path)
    expect(error).toBeNull()
    const stored = Buffer.from(await data!.arrayBuffer())
    expect(stored.subarray(0, 2).toString('hex')).toBe('ffd8')
    expect(await exifr.gps(stored), path).toBeUndefined()
    // Only EXIF-style blocks count (the browser's JFIF header and sRGB colour profile are fine).
    expect(
      await exifr.parse(stored, { tiff: true, exif: true, gps: true, interop: true, xmp: true, iptc: true, icc: false, jfif: false, ihdr: false }),
      path,
    ).toBeUndefined()
    expect(stored.includes(Buffer.from('Exif\0\0', 'latin1')), path).toBe(false)
    expect(stored.includes(Buffer.from('WapasTestCam', 'latin1')), path).toBe(false)
  }
})

test('offline: the draft stays and Try again posts it', async ({ page, context }) => {
  test.slow()
  const user = await signInReturning(page, 'offline', 'Tara')
  await page.goto('/found/new?block=block-32')
  await takePhoto(page)
  await page.getByRole('radio', { name: 'Umbrella or clothing', exact: true }).check()
  // Block 32 has a listed desk.
  await page.getByRole('radio', { name: /^Left at Block 32 front counter/ }).check()
  await expect(page.getByLabel("Ask the owner something only they'd know")).toHaveCount(0)

  await context.setOffline(true)
  await page.getByRole('button', { name: 'Post', exact: true }).click()
  await expect(page.locator('main').getByRole('alert')).toHaveText("No connection. We'll keep your post here. Try again.")
  await expect(page.getByRole('radio', { name: 'Umbrella or clothing', exact: true })).toBeChecked()

  await context.setOffline(false)
  await page.getByRole('button', { name: 'Try again' }).click()
  await postedSeconds(page)
  await expect(page.getByText('The owner will be sent to Block 32 front counter.')).toBeVisible()
  expect((await newestPostBy(user.id)).status).toBe('at_desk')
})

test('edge cases: unknown block slug, block without a desk', async ({ page }) => {
  await page.goto('/found/new?block=no-such-block')
  await expect(page.getByRole('button', { name: 'Take photo' })).toBeEnabled(FIRST_COMPILE)
  await page.getByRole('button', { name: 'Take photo' }).click()
  // Nothing pre-picked, no error.
  await expect(page.getByRole('radiogroup', { name: 'Block' }).getByRole('radio', { checked: true })).toHaveCount(0)
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0)
  // Hostel BH-1 has no listed desk and no neighbours: "Left at a desk" is hidden.
  await page.getByLabel('Block number or place').fill('bh')
  await page.getByRole('radio', { name: 'Hostel BH-1', exact: true }).check()
  await expect(page.getByRole('radio', { name: /^Left at / })).toHaveCount(0)
  await expect(page.getByRole('radio', { name: 'Left it where I found it', exact: true })).toBeVisible()
})

test('free words: Somewhere else with a typed spot, and the item in the finder\'s words', async ({ page }) => {
  test.slow()
  const user = await signInReturning(page, 'free-words', 'Kabir')
  await page.goto('/found/new')
  await takePhoto(page)
  // A place that isn't a block goes to "Somewhere else", with what was typed as the spot.
  await page.getByLabel('Block number or place').fill('Bench by the main gate')
  await page.getByRole('radio', { name: 'Somewhere else', exact: true }).check()
  await expect(page.getByLabel('Where exactly?')).toHaveValue('Bench by the main gate')
  // The words pick the category until a chip is tapped.
  await page.getByLabel('What is it?').fill('Steel tiffin box')
  await expect(page.getByRole('radio', { name: 'Something else', exact: true })).toBeChecked()
  await page.getByRole('radio', { name: 'Left it where I found it', exact: true }).check()
  await page.getByRole('button', { name: 'Post', exact: true }).click()
  await postedSeconds(page)

  const row = await newestPostBy(user.id)
  expect(row).toMatchObject({ room_spot: 'Bench by the main gate', item_name: 'Steel tiffin box' })
  await page.goto(`/item/${row.short_id}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Steel tiffin box' })).toBeVisible(FIRST_COMPILE)
  await expect(page.getByText('Left where found: Bench by the main gate. It may have moved.')).toBeVisible()
})
