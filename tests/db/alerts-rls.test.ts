// @vitest-environment node
// Phase 08: push subscriptions. A person reads and removes only their own, and
// nobody can add one through the API (server code does, after checking the
// session). The email pause row is server-only. Alert delivery columns can't
// be written by users. Dev project, throwaway @example.test users.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Database } from '@/lib/database.types'
import { loadEnvFiles, requireEnv } from '@/scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '@/scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])

type Client = SupabaseClient<Database>
type User = { id: string; client: Client }
const admin = createSeedClient()
const created: string[] = []

async function member(label: string): Promise<User> {
  const email = testEmail(label)
  const user = await createTestUser(admin, email)
  created.push(user.id)
  await admin.from('profiles').update({ first_name: 'Asha', age_ok_at: new Date().toISOString() }).eq('id', user.id)
  const client = createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
  const { error } = await client.auth.verifyOtp({ email, token: await emailCodeFor(admin, email), type: 'email' })
  if (error) throw error
  return { id: user.id, client }
}

const endpoint = (name: string) => `https://push.example.test/${name}-${Date.now().toString(36)}`
let alice: User
let bob: User

async function addDevice(who: User, name: string) {
  const { data, error } = await admin
    .from('push_subscriptions')
    .insert({ user_id: who.id, endpoint: endpoint(name), p256dh: 'key', auth: 'secret' })
    .select('id, endpoint')
    .single()
  if (error) throw error
  return data
}

beforeAll(async () => {
  ;[alice, bob] = await Promise.all([member('alice'), member('bob')])
})

afterAll(async () => {
  await deleteTestUsers(admin, created)
})

describe('push_subscriptions', () => {
  test('a person sees only their own devices', async () => {
    const mine = await addDevice(alice, 'a-phone')
    await addDevice(bob, 'b-phone')
    const { data, error } = await alice.client.from('push_subscriptions').select('id')
    expect(error).toBeNull()
    expect(data).toEqual([{ id: mine.id }])
    await admin.from('push_subscriptions').delete().eq('id', mine.id)
  })

  test('nobody can add one through the API, even for themselves', async () => {
    const { error } = await alice.client
      .from('push_subscriptions')
      .insert({ user_id: alice.id, endpoint: endpoint('sneaky'), p256dh: 'x', auth: 'x' })
    expect(error?.code).toBe('42501')
  })

  test("deleting someone else's device removes nothing", async () => {
    const theirs = await addDevice(bob, 'b-tablet')
    const { data } = await alice.client.from('push_subscriptions').delete().eq('id', theirs.id).select('id')
    expect(data).toEqual([])
    const { data: still } = await admin.from('push_subscriptions').select('id').eq('id', theirs.id)
    expect(still).toHaveLength(1)
  })

  test('a person can remove their own device', async () => {
    const mine = await addDevice(alice, 'a-old')
    const { data } = await alice.client.from('push_subscriptions').delete().eq('id', mine.id).select('id')
    expect(data).toEqual([{ id: mine.id }])
  })

  test('an endpoint must be https and unique', async () => {
    const bad = await admin.from('push_subscriptions').insert({ user_id: alice.id, endpoint: 'http://x.test/a', p256dh: 'x', auth: 'x' })
    expect(bad.error?.code).toBe('23514')
    const device = await addDevice(alice, 'a-dup')
    const dup = await admin.from('push_subscriptions').insert({ user_id: bob.id, endpoint: device.endpoint, p256dh: 'x', auth: 'x' })
    expect(dup.error?.code).toBe('23505')
  })

  test('deleting the account removes its devices', async () => {
    const gone = await member('gone')
    const device = await addDevice(gone, 'g-phone')
    await deleteTestUsers(admin, [gone.id])
    const { data } = await admin.from('push_subscriptions').select('id').eq('id', device.id)
    expect(data).toEqual([])
  })
})

describe('server-only alert state', () => {
  test('signed-in users cannot read or change the email pause', async () => {
    const read = await alice.client.from('email_pause').select('paused_until')
    expect(read.error?.code).toBe('42501')
    const write = await alice.client.from('email_pause').update({ paused_until: null }).eq('id', 1)
    expect(write.error?.code).toBe('42501')
  })

  test('users cannot set pushed_at or emailed_at on their alerts', async () => {
    const { data: row, error } = await admin
      .from('notifications')
      .insert({ user_id: alice.id, type: 'claim_received', title: 'T', body: 'B', link: '/me' })
      .select('id')
      .single()
    if (error) throw error
    const pushed = await alice.client.from('notifications').update({ pushed_at: new Date().toISOString() }).eq('id', row.id)
    expect(pushed.error?.code).toBe('42501')
    const emailed = await alice.client.from('notifications').update({ emailed_at: new Date().toISOString() }).eq('id', row.id)
    expect(emailed.error?.code).toBe('42501')
  })

  test('users cannot read the founder alerts', async () => {
    const { error } = await alice.client.from('founder_alerts').select('id')
    expect(error?.code).toBe('42501')
  })
})
