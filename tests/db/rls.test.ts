// @vitest-environment node
// Row-level security checks against the dev Supabase project, as a signed-out
// visitor (anon, publishable key). Creates its own is_sample rows and removes them.
// Later phases: add every new table to PUBLIC_TABLES.
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Database } from '@/lib/database.types'
import { loadEnvFiles, requireEnv } from '@/scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '@/scripts/lib/seed-sample'

loadEnvFiles(['.env.local', '.env.test'])

const admin = createSeedClient()
const anon = createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: fetchWithRetry },
})

const PUBLIC_TABLES = ['profiles', 'blocks', 'desks', 'categories', 'found_posts', 'found_post_secrets', 'activity_log', 'claims', 'notifications', 'messages', 'returns', 'badges', 'founder_alerts', 'push_subscriptions', 'email_pause', 'lost_reports', 'lost_report_blocks', 'matches', 'reports', 'user_blocks', 'banned_email_hashes'] as const

const tag = `rls-${Date.now().toString(36)}`
const ids = {} as {
  block: string
  inactiveBlock: string
  listedDesk: string
  noPermissionDesk: string
  inactiveDesk: string
  openPost: string
  hiddenPost: string
  idCardPost: string
}

beforeAll(async () => {
  const { data: blocks, error: blockError } = await admin
    .from('blocks')
    .insert([
      { name: `RLS ${tag}`, slug: tag, area: 'other', is_sample: true },
      { name: `RLS inactive ${tag}`, slug: `${tag}-off`, area: 'other', active: false, is_sample: true },
    ], { defaultToNull: false })
    .select('id, slug')
  if (blockError) throw blockError
  ids.block = blocks.find((b) => b.slug === tag)!.id
  ids.inactiveBlock = blocks.find((b) => b.slug !== tag)!.id

  const desk = (name: string, extra: object) => ({
    block_id: ids.block,
    name,
    where_in_block: 'Ground floor',
    hours: '9 to 5',
    kind: 'security',
    is_sample: true,
    ...extra,
  })
  const { data: desks, error: deskError } = await admin
    .from('desks')
    .insert([
      desk(`${tag} listed`, { permission_noted_on: '2026-11-01' }),
      desk(`${tag} no permission`, { permission_noted_on: null }),
      desk(`${tag} inactive`, { permission_noted_on: '2026-11-01', active: false }),
    ], { defaultToNull: false })
    .select('id, name')
  if (deskError) throw deskError
  ids.listedDesk = desks.find((d) => d.name.endsWith('listed'))!.id
  ids.noPermissionDesk = desks.find((d) => d.name.endsWith('no permission'))!.id
  ids.inactiveDesk = desks.find((d) => d.name.endsWith('inactive'))!.id

  const { data: categories, error: categoryError } = await admin.from('categories').select('id, slug')
  if (categoryError) throw categoryError
  const category = (slug: string) => categories.find((c) => c.slug === slug)!.id

  const now = new Date()
  const post = (extra: object) => ({
    block_id: ids.block,
    category_id: category('water-bottle'),
    found_at: now.toISOString(),
    closes_at: new Date(now.getTime() + 86_400_000).toISOString(),
    status: 'with_finder',
    is_sample: true,
    seconds_to_post: 42,
    ...extra,
  })
  const { data: posts, error: postError } = await admin
    .from('found_posts')
    .insert([
      post({ room_spot: 'open' }),
      post({ room_spot: 'hidden', status: 'hidden' }),
      post({
        room_spot: 'id-card',
        category_id: category('id-card'),
        photo_is_private: true,
        id_initial: 'P',
        photo_path: `private/${tag}.jpg`,
        thumb_path: `private/${tag}-thumb.jpg`,
      }),
    ], { defaultToNull: false })
    .select('id, short_id, room_spot')
  if (postError) throw postError
  ids.openPost = posts.find((p) => p.room_spot === 'open')!.short_id
  ids.hiddenPost = posts.find((p) => p.room_spot === 'hidden')!.short_id
  ids.idCardPost = posts.find((p) => p.room_spot === 'id-card')!.short_id
})

afterAll(async () => {
  await admin.from('found_posts').delete().eq('block_id', ids.block)
  await admin.from('desks').delete().eq('block_id', ids.block)
  await admin.from('blocks').delete().in('id', [ids.block, ids.inactiveBlock])
})

describe('anon reads', () => {
  test('sees only active blocks', async () => {
    const { data, error } = await anon.from('blocks').select('id').in('id', [ids.block, ids.inactiveBlock])
    expect(error).toBeNull()
    expect(data!.map((b) => b.id)).toEqual([ids.block])
  })

  test('sees only active desks with permission noted', async () => {
    const { data, error } = await anon
      .from('desks')
      .select('id')
      .in('id', [ids.listedDesk, ids.noPermissionDesk, ids.inactiveDesk])
    expect(error).toBeNull()
    expect(data!.map((d) => d.id)).toEqual([ids.listedDesk])
  })

  test('cannot select found_posts directly', async () => {
    const { data, error } = await anon.from('found_posts').select('short_id').limit(1)
    expect(data).toBeNull()
    expect(error?.code).toBe('42501')
  })

  test('the public view never returns hidden posts', async () => {
    const { data, error } = await anon
      .from('public_found_posts')
      .select('short_id')
      .in('short_id', [ids.openPost, ids.hiddenPost])
    expect(error).toBeNull()
    expect(data!.map((p) => p.short_id)).toEqual([ids.openPost])
  })

  test('the public view hides private photo paths', async () => {
    const { data, error } = await anon
      .from('public_found_posts')
      .select('photo_path, thumb_path, id_initial')
      .eq('short_id', ids.idCardPost)
      .single()
    expect(error).toBeNull()
    expect(data).toEqual({ photo_path: null, thumb_path: null, id_initial: 'P' })
  })

  test('the public view has no private columns', async () => {
    for (const column of ['finder_id', 'seconds_to_post', 'last_nudged_at', 'is_sample', 'seeded_by_founder', 'photo_is_private']) {
      const { error } = await anon.from('public_found_posts').select(column).limit(1)
      expect(error, column).not.toBeNull()
    }
  })
})

describe('anon writes', () => {
  test('cannot insert into any table', async () => {
    const rows: Record<(typeof PUBLIC_TABLES)[number], object> = {
      profiles: { id: '00000000-0000-0000-0000-000000000000', first_name: 'Anon' },
      blocks: { name: 'Sneaky', slug: `${tag}-sneaky`, area: 'other' },
      desks: { block_id: ids.block, name: 'Sneaky', where_in_block: 'x', hours: 'x', kind: 'security', permission_noted_on: '2026-11-01' },
      categories: { slug: `${tag}-sneaky`, name: 'Sneaky', icon: 'package' },
      found_posts: { block_id: ids.block, category_id: ids.block, found_at: new Date().toISOString(), closes_at: new Date().toISOString() },
      found_post_secrets: { found_post_id: '00000000-0000-0000-0000-000000000000', answer: 'sneaky' },
      activity_log: { action: 'sneaky' },
      claims: { found_post_id: '00000000-0000-0000-0000-000000000000', claimant_id: '00000000-0000-0000-0000-000000000000', answer: 'sneaky', attempt: 1 },
      notifications: { user_id: '00000000-0000-0000-0000-000000000000', type: 'sneaky', title: 'Sneaky', body: 'Sneaky', link: '/' },
      messages: { claim_id: '00000000-0000-0000-0000-000000000000', body: 'Sneaky' },
      returns: { marked_by: 'owner', owner_confirmed_at: new Date().toISOString() },
      badges: { person_id: '00000000-0000-0000-0000-000000000000', level: 1 },
      founder_alerts: { kind: 'sneaky' },
      push_subscriptions: { user_id: '00000000-0000-0000-0000-000000000000', endpoint: 'https://push.example.test/sneaky', p256dh: 'x', auth: 'x' },
      email_pause: { id: 1 },
      lost_reports: { owner_id: '00000000-0000-0000-0000-000000000000', category_id: ids.block, lost_from: '2026-11-01', lost_to: '2026-11-01' },
      lost_report_blocks: { lost_report_id: '00000000-0000-0000-0000-000000000000', block_id: ids.block },
      matches: { found_post_id: '00000000-0000-0000-0000-000000000000', lost_report_id: '00000000-0000-0000-0000-000000000000' },
      reports: { reporter_id: '00000000-0000-0000-0000-000000000000', target_type: 'post', target_id: '00000000-0000-0000-0000-000000000000', reason: 'other' },
      user_blocks: { blocker_id: '00000000-0000-0000-0000-000000000000', blocked_id: '00000000-0000-0000-0000-000000000001' },
      banned_email_hashes: { email_hash: '0'.repeat(64) },
    }
    for (const table of PUBLIC_TABLES) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await anon.from(table).insert(rows[table] as any)
      // 42501 = permission denied (not just any error, so a network failure can't pass).
      expect(error?.code, table).toBe('42501')
    }
    // @ts-expect-error The view has no Insert type; this checks the API refuses it anyway.
    const { error: viewError } = await anon.from('public_found_posts').insert({ short_id: 'sneaky23' })
    // 55000: Postgres rejects writes to this function-backed view before checking privileges.
    expect(['42501', '55000']).toContain(viewError?.code)
  })

  test('cannot change or delete rows', async () => {
    const update = await anon.from('desks').update({ name: 'Changed' }).eq('id', ids.listedDesk)
    expect(update.error?.code).toBe('42501')
    const remove = await anon.from('blocks').delete().eq('id', ids.block)
    expect(remove.error?.code).toBe('42501')
    const { data } = await admin.from('desks').select('name').eq('id', ids.listedDesk).single()
    expect(data!.name).toBe(`${tag} listed`)
    const { count } = await admin.from('blocks').select('id', { count: 'exact', head: true }).eq('id', ids.block)
    expect(count).toBe(1)
  })

  test('cannot upload to the found-photos bucket', async () => {
    const { error } = await anon.storage
      .from('found-photos')
      .upload(`sample/${tag}.jpg`, new Blob(['x'], { type: 'image/jpeg' }), { contentType: 'image/jpeg' })
    expect(error?.message).toMatch(/row-level security/)
  })
})
