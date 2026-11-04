// @vitest-environment node
// Profiles: each signed-in user reads and edits only their own row, and can't
// change status, points or the age tick. Also checks the sign-up trigger.
// Runs against the dev project with throwaway @example.test users.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Database } from '@/lib/database.types'
import { loadEnvFiles, requireEnv } from '@/scripts/lib/env'
import { createSeedClient, fetchWithRetry } from '@/scripts/lib/seed-sample'
import { createTestUser, deleteTestUsers, emailCodeFor, testEmail } from '../helpers/test-users'

loadEnvFiles(['.env.local', '.env.test'])

const admin = createSeedClient()
const created: string[] = []

function publicClient() {
  return createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
}

/** Signs in as a new user with an email code, the same way the sheet does. */
async function signedInUser(label: string, metadata: Record<string, string> = {}) {
  const email = testEmail(label)
  const user = await createTestUser(admin, email, metadata)
  created.push(user.id)
  const client = publicClient()
  const { error } = await client.auth.verifyOtp({ email, token: await emailCodeFor(admin, email), type: 'email' })
  if (error) throw error
  return { id: user.id, client }
}

let a: { id: string; client: SupabaseClient<Database> }
let b: { id: string; client: SupabaseClient<Database> }

beforeAll(async () => {
  a = await signedInUser('rls-a')
  b = await signedInUser('rls-b')
  await admin.from('profiles').update({ first_name: 'Bee', age_ok_at: new Date().toISOString() }).eq('id', b.id)
})

afterAll(async () => {
  await deleteTestUsers(admin, created)
})

describe('sign-up trigger', () => {
  test('creates a profile row with safe defaults', async () => {
    const { data } = await admin.from('profiles').select('*').eq('id', a.id).single()
    expect(data).toMatchObject({
      first_name: null,
      age_ok_at: null,
      status: 'active',
      push_on: false,
      email_on: true,
      on_returners_list: false,
      points: 0,
    })
  })

  test("takes the first name from Google's given_name, else the first word of full_name", async () => {
    const google = await createTestUser(admin, testEmail('google'), { given_name: 'Asha', full_name: 'Asha Verma' })
    const fullOnly = await createTestUser(admin, testEmail('fullname'), { full_name: '  Ravi Kumar Singh' })
    const long = await createTestUser(admin, testEmail('long'), { given_name: 'A'.repeat(40) })
    created.push(google.id, fullOnly.id, long.id)
    const { data } = await admin.from('profiles').select('id, first_name').in('id', [google.id, fullOnly.id, long.id])
    const name = (id: string) => data!.find((p) => p.id === id)!.first_name
    expect(name(google.id)).toBe('Asha')
    expect(name(fullOnly.id)).toBe('Ravi')
    expect(name(long.id)).toBe('A'.repeat(30))
  })
})

describe('signed-in user', () => {
  test("can't read another user's profile", async () => {
    const { data, error } = await a.client.from('profiles').select('id').eq('id', b.id)
    expect(error).toBeNull()
    expect(data).toEqual([])
    const all = await a.client.from('profiles').select('id')
    expect(all.data!.map((p) => p.id)).toEqual([a.id])
  })

  test('reads and renames their own row', async () => {
    const { error } = await a.client.from('profiles').update({ first_name: 'Ayaan' }).eq('id', a.id)
    expect(error).toBeNull()
    const { data } = await a.client.from('profiles').select('first_name').eq('id', a.id).single()
    expect(data!.first_name).toBe('Ayaan')
  })

  test('the database refuses blank, padded or multi-line names', async () => {
    for (const first_name of ['   ', ' Ayaan', 'Ay\naan', 'a'.repeat(31)]) {
      const { error } = await a.client.from('profiles').update({ first_name }).eq('id', a.id)
      // 23514 = check constraint failed.
      expect(error?.code, JSON.stringify(first_name)).toBe('23514')
    }
  })

  test("can't rename another user", async () => {
    const { data } = await a.client.from('profiles').update({ first_name: 'Hacked' }).eq('id', b.id).select('id')
    expect(data ?? []).toEqual([])
    const check = await admin.from('profiles').select('first_name').eq('id', b.id).single()
    expect(check.data!.first_name).toBe('Bee')
  })

  test("can't change their own points, status or age tick", async () => {
    for (const change of [{ points: 999 }, { status: 'active' }, { age_ok_at: new Date().toISOString() }]) {
      const { error } = await a.client.from('profiles').update(change).eq('id', a.id)
      // 42501 = permission denied for the column (not just any error).
      expect(error?.code, JSON.stringify(change)).toBe('42501')
    }
    const { data } = await admin.from('profiles').select('points, status, age_ok_at').eq('id', a.id).single()
    expect(data).toEqual({ points: 0, status: 'active', age_ok_at: null })
  })

  test("can't insert or delete profiles", async () => {
    const insert = await a.client.from('profiles').insert({ id: crypto.randomUUID(), first_name: 'Ghost' })
    expect(insert.error?.code).toBe('42501')
    const remove = await a.client.from('profiles').delete().eq('id', a.id)
    expect(remove.error?.code).toBe('42501')
  })

  test("can't read or write the activity log", async () => {
    const read = await a.client.from('activity_log').select('id').limit(1)
    expect(read.error?.code).toBe('42501')
    const write = await a.client.from('activity_log').insert({ action: 'sign_in', actor_id: a.id })
    expect(write.error?.code).toBe('42501')
  })
})

test('signed-out visitors cannot read profiles', async () => {
  const { error } = await publicClient().from('profiles').select('id').limit(1)
  expect(error?.code).toBe('42501')
})
