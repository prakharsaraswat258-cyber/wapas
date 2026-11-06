// @vitest-environment node
// Phase 04: posting found items. Proves the database (not just the app) holds
// the rules: only the finder reads the hidden answer, finders write only their
// own posts and allowed columns, photos go to the finder's own folder, ID-card
// photos are private, banned or unfinished accounts can't post.
// Runs against the dev project with throwaway @example.test users and its own
// is_sample block.
import { readFileSync } from 'node:fs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Database } from '@/lib/database.types'
import { loadEnvFiles, requireEnv } from '@/scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '@/scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])

type Client = SupabaseClient<Database>
const admin = createSeedClient()
const created: string[] = []
const tag = `post-rls-${Date.now().toString(36)}`
const PHOTO = readFileSync('tests/fixtures/sample-bag-thumb.jpg')
const DAY_MS = 86_400_000

function publicClient(): Client {
  return createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
}
const anon = publicClient()

async function signedInUser(label: string, profile: { first_name?: string; age_ok_at?: string; status?: string } = {}) {
  const email = testEmail(label)
  const user = await createTestUser(admin, email)
  created.push(user.id)
  if (Object.keys(profile).length) {
    const { error } = await admin.from('profiles').update(profile).eq('id', user.id)
    if (error) throw error
  }
  const client = publicClient()
  const { error } = await client.auth.verifyOtp({ email, token: await emailCodeFor(admin, email), type: 'email' })
  if (error) throw error
  return { id: user.id, client }
}

const member = (first_name: string) => ({ first_name, age_ok_at: new Date().toISOString() })

let finder: Awaited<ReturnType<typeof signedInUser>>
let other: Awaited<ReturnType<typeof signedInUser>>
let unfinished: Awaited<ReturnType<typeof signedInUser>>
let banned: Awaited<ReturnType<typeof signedInUser>>
const ids = {} as { block: string; desk: string; bottle: string; idCard: string }

beforeAll(async () => {
  const { data: block, error: blockError } = await admin
    .from('blocks')
    .insert({ name: `RLS ${tag}`, slug: tag, area: 'other', is_sample: true }, { defaultToNull: false })
    .select('id')
    .single()
  if (blockError) throw blockError
  ids.block = block.id
  const { data: desk, error: deskError } = await admin
    .from('desks')
    .insert(
      { block_id: ids.block, name: `${tag} desk`, where_in_block: 'Ground floor', hours: '9 to 5', kind: 'security', permission_noted_on: '2026-11-01', is_sample: true },
      { defaultToNull: false },
    )
    .select('id')
    .single()
  if (deskError) throw deskError
  ids.desk = desk.id
  const { data: categories } = await admin.from('categories').select('id, slug')
  ids.bottle = categories!.find((c) => c.slug === 'water-bottle')!.id
  ids.idCard = categories!.find((c) => c.slug === 'id-card')!.id

  finder = await signedInUser('finder', member('Asha'))
  other = await signedInUser('other', member('Ravi'))
  unfinished = await signedInUser('unfinished')
  banned = await signedInUser('banned', { ...member('Kabir'), status: 'banned' })
})

afterAll(async () => {
  // Deleting the users deletes their posts (and secrets) by cascade.
  await deleteTestUsers(admin, created)
  for (const bucket of ['found-photos', 'found-photos-private']) {
    for (const id of created) {
      const { data } = await admin.storage.from(bucket).list(id)
      if (data?.length) await admin.storage.from(bucket).remove(data.map((f) => `${id}/${f.name}`))
    }
  }
  await admin.from('found_posts').delete().eq('block_id', ids.block)
  await admin.from('desks').delete().eq('block_id', ids.block)
  await admin.from('blocks').delete().eq('id', ids.block)
})

async function uploadPhotos(client: Client, folder: string, postId: string, bucket = 'found-photos') {
  for (const name of [`${postId}.jpg`, `${postId}-thumb.jpg`]) {
    const { error } = await client.storage.from(bucket).upload(`${folder}/${name}`, PHOTO, { contentType: 'image/jpeg' })
    if (error) return error
  }
  return null
}

// Raw rows sent straight to the API, as an attacker would (closes_at is set by the trigger).
type InsertRow = Database['public']['Tables']['found_posts']['Insert']
const asRow = (row: Record<string, unknown>) => row as unknown as InsertRow

type PostArgs = Database['public']['Functions']['create_found_post']['Args']
function postArgs(postId: string, extra: Partial<PostArgs> = {}): PostArgs {
  return {
    p_id: postId,
    p_category_id: ids.bottle,
    p_block_id: ids.block,
    p_room_spot: 'Room 302',
    p_status: 'with_finder',
    p_desk_id: null as unknown as string,
    p_hidden_question: 'What sticker is on it?',
    p_answer: 'A green frog',
    p_id_initial: '',
    p_seconds_to_post: 41,
    ...extra,
  }
}

async function post(user: { id: string; client: Client }, extra: Partial<PostArgs> = {}, bucket = 'found-photos') {
  const postId = crypto.randomUUID()
  const uploadError = await uploadPhotos(user.client, user.id, postId, bucket)
  if (uploadError) throw uploadError
  const result = await user.client.rpc('create_found_post', postArgs(postId, extra))
  return { postId, ...result }
}

describe('creating a post', () => {
  test('a finder posts with a photo, a hidden question and its answer', async () => {
    const { postId, data, error } = await post(finder)
    expect(error).toBeNull()
    expect(data![0].post_short_id).toMatch(/^[a-z0-9]{8}$/)

    const { data: row } = await admin
      .from('found_posts')
      .select('finder_id, status, seconds_to_post, photo_path, thumb_path, photo_is_private, hidden_question, is_sample, seeded_by_founder, created_at, closes_at, found_at')
      .eq('id', postId)
      .single()
    expect(row).toMatchObject({
      finder_id: finder.id,
      status: 'with_finder',
      seconds_to_post: 41,
      photo_path: `${finder.id}/${postId}.jpg`,
      thumb_path: `${finder.id}/${postId}-thumb.jpg`,
      photo_is_private: false,
      hidden_question: 'What sticker is on it?',
      is_sample: false,
      seeded_by_founder: false,
    })
    // Rule E1: open for 60 days.
    expect(new Date(row!.closes_at).getTime() - new Date(row!.created_at).getTime()).toBe(60 * DAY_MS)
    const { data: secret } = await admin.from('found_post_secrets').select('answer').eq('found_post_id', postId).single()
    expect(secret!.answer).toBe('A green frog')
  })

  test('left where found closes after 3 days and needs no question (rules E2, PO1)', async () => {
    const { postId, error } = await post(finder, { p_status: 'left_in_place', p_hidden_question: '', p_answer: '' })
    expect(error).toBeNull()
    const { data: row } = await admin.from('found_posts').select('created_at, closes_at').eq('id', postId).single()
    expect(new Date(row!.closes_at).getTime() - new Date(row!.created_at).getTime()).toBe(3 * DAY_MS)
  })

  test('left at a desk needs a listed desk, and no question', async () => {
    const noDesk = await post(finder, { p_status: 'at_desk', p_hidden_question: '', p_answer: '' })
    expect(noDesk.error?.code).toBe('23514')
    const atDesk = await post(finder, { p_status: 'at_desk', p_desk_id: ids.desk, p_hidden_question: '', p_answer: '' })
    expect(atDesk.error).toBeNull()
  })

  test('keeping it without a hidden question is refused (rule PO1)', async () => {
    const { error } = await post(finder, { p_hidden_question: '', p_answer: '' })
    expect(error?.code).toBe('23514')
    expect(error?.message).toBe("Ask the owner something only they'd know.")
  })

  test('a post needs its photo uploaded first (rule PO1)', async () => {
    const { error } = await finder.client.rpc('create_found_post', postArgs(crypto.randomUUID()))
    expect(error?.code).toBe('23514')
    expect(error?.message).toBe('Add a photo first.')
  })

  test('a hidden question never exists without its answer, even straight through the API', async () => {
    const postId = crypto.randomUUID()
    expect(await uploadPhotos(finder.client, finder.id, postId)).toBeNull()
    // closes_at is left out on purpose: the trigger sets it.
    const { error } = await finder.client.from('found_posts').insert(asRow({
      id: postId,
      finder_id: finder.id,
      category_id: ids.bottle,
      block_id: ids.block,
      status: 'with_finder',
      photo_path: `${finder.id}/${postId}.jpg`,
      thumb_path: `${finder.id}/${postId}-thumb.jpg`,
      hidden_question: 'What colour is the lid?',
      seconds_to_post: 10,
    }))
    expect(error?.code).toBe('23514')
    const { count } = await admin.from('found_posts').select('id', { count: 'exact', head: true }).eq('id', postId)
    expect(count).toBe(0)
  })

  test("a finder can't set server-only columns or post as someone else", async () => {
    const postId = crypto.randomUUID()
    expect(await uploadPhotos(finder.client, finder.id, postId)).toBeNull()
    const base = {
      id: postId,
      finder_id: finder.id,
      category_id: ids.bottle,
      block_id: ids.block,
      status: 'left_in_place',
      photo_path: `${finder.id}/${postId}.jpg`,
      thumb_path: `${finder.id}/${postId}-thumb.jpg`,
      seconds_to_post: 10,
    }
    for (const extra of [
      { short_id: 'abcdefgh' },
      { is_sample: true },
      { seeded_by_founder: true },
      { closes_at: new Date(Date.now() + 365 * DAY_MS).toISOString() },
      { created_at: new Date(0).toISOString() },
    ]) {
      const { error } = await finder.client.from('found_posts').insert(asRow({ ...base, ...extra }))
      // 42501 = permission denied for the column.
      expect(error?.code, JSON.stringify(extra)).toBe('42501')
    }
    for (const extra of [{ finder_id: other.id }, { status: 'returned' }, { photo_path: `${other.id}/${postId}.jpg` }]) {
      const { error } = await finder.client.from('found_posts').insert(asRow({ ...base, ...extra }))
      // 42501 = the row breaks the insert policy.
      expect(error?.code, JSON.stringify(extra)).toBe('42501')
    }
  })

  test('a name initial cannot stand in for the hidden question on other items (rule PO1)', async () => {
    const postId = crypto.randomUUID()
    expect(await uploadPhotos(finder.client, finder.id, postId)).toBeNull()
    const { error } = await finder.client.from('found_posts').insert(asRow({
      id: postId,
      finder_id: finder.id,
      category_id: ids.bottle,
      block_id: ids.block,
      status: 'with_finder',
      photo_path: `${finder.id}/${postId}.jpg`,
      thumb_path: `${finder.id}/${postId}-thumb.jpg`,
      id_initial: 'P',
      seconds_to_post: 10,
    }))
    // Refused by the trigger (23514) before the policy (42501) is even checked.
    expect(['23514', '42501']).toContain(error?.code)
    const { count } = await admin.from('found_posts').select('id', { count: 'exact', head: true }).eq('id', postId)
    expect(count).toBe(0)
  })

  test("photos go only to the uploader's own folder", async () => {
    const error = await uploadPhotos(other.client, finder.id, crypto.randomUUID())
    expect(error?.message).toMatch(/row-level security/)
    const badName = await finder.client.storage
      .from('found-photos')
      .upload(`${finder.id}/not-a-post.png`, PHOTO, { contentType: 'image/jpeg' })
    expect(badName.error?.message).toMatch(/row-level security/)
  })

  test("unfinished or banned accounts can't upload or post", async () => {
    for (const user of [unfinished, banned]) {
      const postId = crypto.randomUUID()
      const uploadError = await uploadPhotos(user.client, user.id, postId)
      expect(uploadError?.message).toMatch(/row-level security/)
      const { error } = await user.client.rpc('create_found_post', postArgs(postId))
      expect(error).not.toBeNull()
    }
    const { count } = await admin
      .from('found_posts')
      .select('id', { count: 'exact', head: true })
      .in('finder_id', [unfinished.id, banned.id])
    expect(count).toBe(0)
  })

  test('anon cannot call the posting functions', async () => {
    const { error } = await anon.rpc('create_found_post', postArgs(crypto.randomUUID()))
    expect(error?.code).toBe('42501')
  })
})

describe('the hidden answer (finder only, ever)', () => {
  let postId: string
  beforeAll(async () => {
    const result = await post(finder, { p_answer: 'Two scratches on the lid' })
    if (result.error) throw result.error
    postId = result.postId
  })

  test('the finder reads their own answer', async () => {
    const { data, error } = await finder.client.from('found_post_secrets').select('answer').eq('found_post_id', postId)
    expect(error).toBeNull()
    expect(data).toEqual([{ answer: 'Two scratches on the lid' }])
  })

  test('another signed-in user reads nothing', async () => {
    const { data, error } = await other.client.from('found_post_secrets').select('answer').eq('found_post_id', postId)
    expect(error).toBeNull()
    expect(data).toEqual([])
    const all = await other.client.from('found_post_secrets').select('answer')
    expect(all.data).toEqual([])
    const posts = await other.client.from('found_posts').select('hidden_question').eq('id', postId)
    expect(posts.data).toEqual([])
  })

  test('the anon role is refused', async () => {
    const { data, error } = await anon.from('found_post_secrets').select('answer').limit(1)
    expect(data).toBeNull()
    expect(error?.code).toBe('42501')
  })

  test('the public view carries neither the question nor the answer', async () => {
    for (const column of ['hidden_question', 'answer']) {
      const { error } = await anon.from('public_found_posts').select(column).limit(1)
      expect(error, column).not.toBeNull()
    }
  })

  test("nobody can add an answer to someone else's post", async () => {
    const { error } = await other.client.from('found_post_secrets').insert({ found_post_id: postId, answer: 'hijack' })
    expect(error?.code).toBe('42501')
  })
})

describe('editing, closing, deleting', () => {
  test("another user can't change or delete the post", async () => {
    const { postId } = await post(finder)
    const update = await other.client.from('found_posts').update({ room_spot: 'Hacked' }).eq('id', postId).select('id')
    expect(update.data ?? []).toEqual([])
    const remove = await other.client.from('found_posts').delete().eq('id', postId).select('id')
    expect(remove.data ?? []).toEqual([])
    const rpc = await other.client.rpc('update_found_post', {
      p_id: postId,
      p_room_spot: 'Hacked',
      p_status: 'left_in_place',
      p_desk_id: null as unknown as string,
      p_hidden_question: '',
      p_answer: '',
    })
    expect(rpc.error).not.toBeNull()
    const { data } = await admin.from('found_posts').select('room_spot, status').eq('id', postId).single()
    expect(data).toEqual({ room_spot: 'Room 302', status: 'with_finder' })
  })

  test('the finder edits the spot and status; left where found shortens the window', async () => {
    const { postId } = await post(finder)
    const { error } = await finder.client.rpc('update_found_post', {
      p_id: postId,
      p_room_spot: 'Bench outside 302',
      p_status: 'left_in_place',
      p_desk_id: null as unknown as string,
      p_hidden_question: '',
      p_answer: '',
    })
    expect(error).toBeNull()
    const { data } = await admin.from('found_posts').select('room_spot, status, closes_at').eq('id', postId).single()
    expect(data!.room_spot).toBe('Bench outside 302')
    expect(data!.status).toBe('left_in_place')
    expect(new Date(data!.closes_at).getTime()).toBeLessThanOrEqual(Date.now() + 3 * DAY_MS + 60_000)
  })

  test('moving to "I have it" without a question needs one, with its answer', async () => {
    const { postId } = await post(finder, { p_status: 'left_in_place', p_hidden_question: '', p_answer: '' })
    const args = { p_id: postId, p_room_spot: '', p_status: 'with_finder', p_desk_id: null as unknown as string }
    const missing = await finder.client.rpc('update_found_post', { ...args, p_hidden_question: '', p_answer: '' })
    expect(missing.error?.code).toBe('23514')
    const ok = await finder.client.rpc('update_found_post', { ...args, p_hidden_question: 'What colour?', p_answer: 'Blue' })
    expect(ok.error).toBeNull()
    const { data } = await finder.client.from('found_post_secrets').select('answer').eq('found_post_id', postId)
    expect(data).toEqual([{ answer: 'Blue' }])
  })

  test("a finder can't change server-only columns or mark a post returned", async () => {
    const { postId } = await post(finder)
    const time = await finder.client.from('found_posts').update({ seconds_to_post: 1 }).eq('id', postId)
    expect(time.error?.code).toBe('42501')
    const returned = await finder.client.from('found_posts').update({ status: 'returned' }).eq('id', postId)
    expect(returned.error?.code).toBe('42501')
    const { data } = await admin.from('found_posts').select('status, seconds_to_post').eq('id', postId).single()
    expect(data).toEqual({ status: 'with_finder', seconds_to_post: 41 })
  })

  test('the hidden question cannot be changed after posting', async () => {
    const { postId } = await post(finder)
    const { error } = await finder.client.from('found_posts').update({ hidden_question: 'Something easier?' }).eq('id', postId)
    expect(error?.code).toBe('23514')
    const { data } = await admin.from('found_posts').select('hidden_question').eq('id', postId).single()
    expect(data!.hidden_question).toBe('What sticker is on it?')
  })

  test('closing is final for the finder', async () => {
    const { postId } = await post(finder)
    const close = await finder.client.from('found_posts').update({ status: 'unclaimed_closed' }).eq('id', postId).select('id')
    expect(close.data).toHaveLength(1)
    const reopen = await finder.client.from('found_posts').update({ status: 'with_finder' }).eq('id', postId).select('id')
    expect(reopen.data ?? []).toEqual([])
  })

  test('deleting removes the post and its answer', async () => {
    const { postId } = await post(finder)
    const remove = await finder.client.from('found_posts').delete().eq('id', postId).select('id')
    expect(remove.data).toHaveLength(1)
    const { count } = await admin.from('found_post_secrets').select('found_post_id', { count: 'exact', head: true }).eq('found_post_id', postId)
    expect(count).toBe(0)
  })
})

describe('ID cards (rule PO2)', () => {
  test('the photo is private: anon and other users get nothing, the finder can open it', async () => {
    const { postId, data, error } = await post(
      finder,
      { p_category_id: ids.idCard, p_hidden_question: '', p_answer: '', p_id_initial: 'p' },
      'found-photos-private',
    )
    expect(error).toBeNull()
    const path = `${finder.id}/${postId}.jpg`

    const { data: view } = await anon
      .from('public_found_posts')
      .select('photo_path, thumb_path, id_initial')
      .eq('short_id', data![0].post_short_id)
      .single()
    expect(view).toEqual({ photo_path: null, thumb_path: null, id_initial: 'P' })

    const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL')
    const publicUrl = await fetchWithRetry(`${url}/storage/v1/object/public/found-photos-private/${path}`)
    expect(publicUrl.ok).toBe(false)
    const wrongBucket = await fetchWithRetry(`${url}/storage/v1/object/public/found-photos/${path}`)
    expect(wrongBucket.ok).toBe(false)

    const anonDownload = await anon.storage.from('found-photos-private').download(path)
    expect(anonDownload.data).toBeNull()
    const anonSigned = await anon.storage.from('found-photos-private').createSignedUrl(path, 60)
    expect(anonSigned.data).toBeNull()
    const otherDownload = await other.client.storage.from('found-photos-private').download(path)
    expect(otherDownload.data).toBeNull()

    const own = await finder.client.storage.from('found-photos-private').download(path)
    expect(own.error).toBeNull()
    expect(own.data!.size).toBe(PHOTO.length)
  })

  test('an ID card needs the initial, and its photo must be in the private bucket', async () => {
    const noInitial = await post(
      finder,
      { p_category_id: ids.idCard, p_hidden_question: '', p_answer: '', p_id_initial: '' },
      'found-photos-private',
    )
    expect(noInitial.error?.code).toBe('23514')
    const publicBucket = await post(finder, { p_category_id: ids.idCard, p_hidden_question: '', p_answer: '', p_id_initial: 'P' })
    expect(publicBucket.error?.message).toBe('Add a photo first.')
  })
})
