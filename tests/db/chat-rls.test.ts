// @vitest-environment node
// Phase 06: the chat. Proves the database holds the rules: only the finder and
// the approved claimant read or send messages, only while the claim is
// approved (P2); nobody sends as someone else; messages are text, 1-500
// characters; the inbox gets one "new message" alert per chat until it's read;
// get_chat shows first names only (P1); and only the two participants can join
// the private Realtime topic chat:<claim_id>.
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
type User = { id: string; email: string; client: Client }
const admin = createSeedClient()
const created: string[] = []
const tag = `chat-rls-${Date.now().toString(36)}`
const PHOTO = readFileSync('tests/fixtures/sample-bag-thumb.jpg')

function publicClient(): Client {
  return createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  })
}
const anon = publicClient()

async function member(label: string, firstName: string): Promise<User> {
  const email = testEmail(label)
  const user = await createTestUser(admin, email)
  created.push(user.id)
  const { error: profileError } = await admin
    .from('profiles')
    .update({ first_name: firstName, age_ok_at: new Date().toISOString() })
    .eq('id', user.id)
  if (profileError) throw profileError
  const client = publicClient()
  const { error } = await client.auth.verifyOtp({ email, token: await emailCodeFor(admin, email), type: 'email' })
  if (error) throw error
  return { id: user.id, email, client }
}

const ids = {} as { block: string; bottle: string }
let finder: User
let owner: User
let other: User
let stranger: User

beforeAll(async () => {
  const { data: block, error: blockError } = await admin
    .from('blocks')
    .insert({ name: `Block ${tag}`, slug: tag, area: 'other', is_sample: true }, { defaultToNull: false })
    .select('id')
    .single()
  if (blockError) throw blockError
  ids.block = block.id
  const { data: category } = await admin.from('categories').select('id').eq('slug', 'water-bottle').single()
  ids.bottle = category!.id
  ;[finder, owner, other, stranger] = await Promise.all([
    member('finder', 'Asha'),
    member('owner', 'Riya'),
    member('other', 'Kabir'),
    member('stranger', 'Dev'),
  ])
})

afterAll(async () => {
  // Deleting the users deletes their posts, claims, messages and notifications by cascade.
  await deleteTestUsers(admin, created)
  for (const id of created) {
    const { data } = await admin.storage.from('found-photos').list(id)
    if (data?.length) await admin.storage.from('found-photos').remove(data.map((f) => `${id}/${f.name}`))
  }
  await admin.from('found_posts').delete().eq('block_id', ids.block)
  await admin.from('blocks').delete().eq('id', ids.block)
})

/** The finder posts a bottle; owner and other claim; the finder approves the owner. */
async function approvedChat() {
  const postId = crypto.randomUUID()
  for (const name of [`${postId}.jpg`, `${postId}-thumb.jpg`]) {
    const { error } = await finder.client.storage.from('found-photos').upload(`${finder.id}/${name}`, PHOTO, { contentType: 'image/jpeg' })
    if (error) throw error
  }
  const { data: post, error } = await finder.client.rpc('create_found_post', {
    p_id: postId,
    p_category_id: ids.bottle,
    p_block_id: ids.block,
    p_room_spot: 'Room 302',
    p_status: 'with_finder',
    p_desk_id: null as unknown as string,
    p_hidden_question: 'What sticker is on it?',
    p_answer: 'A green frog',
    p_id_initial: '',
    p_seconds_to_post: 30,
  })
  if (error) throw error
  const shortId = post![0].post_short_id
  const mine = await owner.client.rpc('submit_claim', { p_short_id: shortId, p_answer: 'A frog sticker', p_note: '' })
  const theirs = await other.client.rpc('submit_claim', { p_short_id: shortId, p_answer: 'A cat sticker', p_note: '' })
  if (mine.error) throw mine.error
  if (theirs.error) throw theirs.error
  const claimId = mine.data![0].claim_id!
  const approve = await finder.client.rpc('approve_claim', { p_claim_id: claimId })
  if (approve.error) throw approve.error
  return { postId, shortId, claimId, declinedId: theirs.data![0].claim_id! }
}

async function send(who: User, claimId: string, body: string) {
  return who.client.from('messages').insert({ claim_id: claimId, body }).select('id, sender_id, body, read_at').single()
}

async function messageAlerts(who: User, claimId: string) {
  const { data, error } = await who.client
    .from('notifications')
    .select('title, body, link, read_at')
    .eq('type', 'new_message')
    .eq('link', `/chat/${claimId}`)
  if (error) throw error
  return data
}

describe('who can chat', () => {
  let chat: Awaited<ReturnType<typeof approvedChat>>

  beforeAll(async () => {
    chat = await approvedChat()
  })

  test('the finder and the approved claimant send and read messages as themselves', async () => {
    const fromFinder = await send(finder, chat.claimId, 'Block 34 ground floor, 2pm?')
    expect(fromFinder.error).toBeNull()
    expect(fromFinder.data).toMatchObject({ sender_id: finder.id, body: 'Block 34 ground floor, 2pm?', read_at: null })
    const fromOwner = await send(owner, chat.claimId, 'Yes, see you there.')
    expect(fromOwner.error).toBeNull()

    for (const who of [finder, owner]) {
      const { data } = await who.client.from('messages').select('body').eq('claim_id', chat.claimId).order('created_at')
      expect(data!.map((m) => m.body)).toEqual(['Block 34 ground floor, 2pm?', 'Yes, see you there.'])
    }
  })

  test('a stranger and a declined claimant can neither read nor send', async () => {
    for (const who of [stranger, other]) {
      const { data } = await who.client.from('messages').select('id').eq('claim_id', chat.claimId)
      expect(data).toEqual([])
      const insert = await who.client.from('messages').insert({ claim_id: chat.claimId, body: 'Let me in' })
      expect(insert.error?.code).toBe('42501')
      const { data: viaChat } = await who.client.rpc('get_chat', { p_claim_id: chat.claimId })
      expect(viaChat).toEqual([])
    }
    // The declined claimant has no chat of their own either.
    const { data: ownDeclined } = await other.client.rpc('get_chat', { p_claim_id: chat.declinedId })
    expect(ownDeclined).toEqual([])
    const anonRead = await anon.from('messages').select('id')
    expect(anonRead.error?.code).toBe('42501')
  })

  test('nobody sends as someone else or sets the time or read receipt', async () => {
    const spoof = await owner.client.from('messages').insert({ claim_id: chat.claimId, body: 'Not me', sender_id: finder.id })
    expect(spoof.error?.code).toBe('42501')
    const backdated = await owner.client
      .from('messages')
      // created_at has no insert grant: the API refuses it.
      .insert({ claim_id: chat.claimId, body: 'Old news', created_at: '2020-01-01T00:00:00Z' })
    expect(backdated.error?.code).toBe('42501')
    const update = await owner.client.from('messages').update({ body: 'Edited' }).eq('claim_id', chat.claimId)
    expect(update.error?.code).toBe('42501')
    const remove = await owner.client.from('messages').delete().eq('claim_id', chat.claimId)
    expect(remove.error?.code).toBe('42501')
  })

  test('messages are 1 to 500 characters of text', async () => {
    expect((await send(owner, chat.claimId, 'x'.repeat(500))).error).toBeNull()
    expect((await send(owner, chat.claimId, 'x'.repeat(501))).error?.code).toBe('23514')
    expect((await send(owner, chat.claimId, '')).error?.code).toBe('23514')
    expect((await send(owner, chat.claimId, '  padded  ')).error?.code).toBe('23514')
    expect((await send(owner, chat.claimId, 'bell\u0007')).error?.code).toBe('23514')
    expect((await send(owner, chat.claimId, 'Two\nlines')).error).toBeNull()
  })

  test('get_chat gives first names only, never an email', async () => {
    const { data: forOwner } = await owner.client.rpc('get_chat', { p_claim_id: chat.claimId })
    expect(forOwner).toHaveLength(1)
    expect(forOwner![0]).toMatchObject({ claim_status: 'approved', is_finder: false, other_first_name: 'Asha', short_id: chat.shortId })
    const { data: forFinder } = await finder.client.rpc('get_chat', { p_claim_id: chat.claimId })
    expect(forFinder![0]).toMatchObject({ is_finder: true, other_first_name: 'Riya' })
    const text = JSON.stringify([forOwner, forFinder])
    for (const email of [finder.email, owner.email]) expect(text).not.toContain(email)

    const { data: myChats } = await owner.client.rpc('get_my_chats')
    expect(myChats!.find((c) => c.claim_id === chat.claimId)).toMatchObject({ is_finder: false, other_first_name: 'Asha' })
  })

  test('approval opens the chat from the inbox', async () => {
    const { data } = await owner.client.from('notifications').select('link').eq('type', 'claim_approved')
    expect(data!.map((n) => n.link)).toContain(`/chat/${chat.claimId}`)
  })
})

describe('the inbox and "Seen"', () => {
  test('one alert per chat: unchanged while unread, unread again (and on top) after it is read', async () => {
    const chat = await approvedChat()
    expect((await send(finder, chat.claimId, 'Hi Riya')).error).toBeNull()
    expect((await send(finder, chat.claimId, 'Are you free at 2?')).error).toBeNull()
    const first = await messageAlerts(owner, chat.claimId)
    expect(first).toEqual([
      {
        title: 'New message from Asha',
        body: 'About your bottle. Reply to agree where to meet.',
        link: `/chat/${chat.claimId}`,
        read_at: null,
      },
    ])
    // Never the message text in the alert.
    expect(JSON.stringify(first)).not.toContain('Hi Riya')

    // Opening the chat marks the finder's messages "Seen" and the alert read.
    const read = await owner.client.rpc('mark_chat_read', { p_claim_id: chat.claimId })
    expect(read.error).toBeNull()
    const { data: seen } = await finder.client.from('messages').select('read_at').eq('claim_id', chat.claimId)
    expect(seen!.every((m) => m.read_at !== null)).toBe(true)
    expect((await messageAlerts(owner, chat.claimId)).every((n) => n.read_at !== null)).toBe(true)

    const { data: before } = await owner.client.from('notifications').select('created_at').eq('type', 'new_message').eq('link', `/chat/${chat.claimId}`).single()
    expect((await send(finder, chat.claimId, 'See you')).error).toBeNull()
    const after = await messageAlerts(owner, chat.claimId)
    expect(after).toHaveLength(1)
    expect(after[0].read_at).toBeNull()
    const { data: moved } = await owner.client.from('notifications').select('created_at').eq('type', 'new_message').eq('link', `/chat/${chat.claimId}`).single()
    expect(Date.parse(moved!.created_at)).toBeGreaterThan(Date.parse(before!.created_at))

    // The sender's own messages aren't marked by their own visit, and a stranger marks nothing.
    await stranger.client.rpc('mark_chat_read', { p_claim_id: chat.claimId })
    const { data: last } = await admin.from('messages').select('read_at').eq('body', 'See you').eq('claim_id', chat.claimId).single()
    expect(last!.read_at).toBeNull()
  })
})

describe('when the claim stops being approved', () => {
  test('a participant can no longer read or send after the claim is withdrawn', async () => {
    const chat = await approvedChat()
    expect((await send(owner, chat.claimId, 'On my way')).error).toBeNull()
    const { error } = await admin.from('claims').update({ status: 'withdrawn' }).eq('id', chat.claimId)
    if (error) throw error

    for (const who of [owner, finder]) {
      const insert = await who.client.from('messages').insert({ claim_id: chat.claimId, body: 'Still there?' })
      expect(insert.error?.code).toBe('42501')
      const { data } = await who.client.from('messages').select('id').eq('claim_id', chat.claimId)
      expect(data).toEqual([])
      // The page can still say "This chat is closed".
      const { data: closed } = await who.client.rpc('get_chat', { p_claim_id: chat.claimId })
      expect(closed![0]).toMatchObject({ claim_status: 'withdrawn' })
    }
  })

  test('a banned participant reads nothing, even with a token that still works', async () => {
    const chat = await approvedChat()
    expect((await send(finder, chat.claimId, 'Here at 2')).error).toBeNull()
    const ban = await admin.from('profiles').update({ status: 'banned' }).eq('id', owner.id)
    if (ban.error) throw ban.error
    try {
      const { data } = await owner.client.from('messages').select('id').eq('claim_id', chat.claimId)
      expect(data).toEqual([])
      const insert = await owner.client.from('messages').insert({ claim_id: chat.claimId, body: 'Still me' })
      expect(insert.error?.code).toBe('42501')
    } finally {
      const unban = await admin.from('profiles').update({ status: 'active' }).eq('id', owner.id)
      if (unban.error) throw unban.error
    }
  })

  test('deleting the post removes the alerts that open its chat', async () => {
    const chat = await approvedChat()
    expect((await send(finder, chat.claimId, 'Hi')).error).toBeNull()
    const link = `/chat/${chat.claimId}`
    const { count: before } = await admin.from('notifications').select('id', { count: 'exact', head: true }).eq('link', link)
    expect(before).toBeGreaterThan(0)
    const { error } = await finder.client.from('found_posts').delete().eq('id', chat.postId)
    expect(error).toBeNull()
    const { count: after } = await admin.from('notifications').select('id', { count: 'exact', head: true }).eq('link', link)
    expect(after).toBe(0)
    // The claimant is still told the claim ended (phase 05).
    const { data: ended } = await owner.client.from('notifications').select('link').eq('type', 'claim_ended')
    expect(ended!.length).toBeGreaterThan(0)
  })
})

describe('Realtime', () => {
  /** Joins the private chat topic and resolves with the subscribe status. */
  function join(who: User, claimId: string, onInsert?: (body: string) => void) {
    return new Promise<{ status: string; error?: string; leave: () => Promise<unknown> }>((resolve) => {
      const channel = who.client.channel(`chat:${claimId}`, { config: { private: true } })
      const leave = () => who.client.removeChannel(channel)
      const timer = setTimeout(() => resolve({ status: 'TIMED_OUT', leave }), 15_000)
      channel
        .on('broadcast', { event: 'INSERT' }, ({ payload }) => onInsert?.((payload as { record: { body: string } }).record.body))
        .subscribe((status, err) => {
          if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR') {
            clearTimeout(timer)
            resolve({ status, error: err?.message, leave })
          }
        })
    })
  }

  test('only the two participants join the chat topic, and new messages arrive', async () => {
    const chat = await approvedChat()
    await owner.client.realtime.setAuth()
    await stranger.client.realtime.setAuth()

    const received: string[] = []
    const ownerJoin = await join(owner, chat.claimId, (body) => received.push(body))
    const strangerJoin = await join(stranger, chat.claimId)
    try {
      expect(ownerJoin.status, ownerJoin.error).toBe('SUBSCRIBED')
      expect(strangerJoin.status).toBe('CHANNEL_ERROR')
      expect(strangerJoin.error).toMatch(/do not have permissions/)

      expect((await send(finder, chat.claimId, 'Block 34 ground floor, 2pm?')).error).toBeNull()
      const started = Date.now()
      while (!received.includes('Block 34 ground floor, 2pm?') && Date.now() - started < 10_000) {
        await new Promise((r) => setTimeout(r, 200))
      }
      expect(received).toContain('Block 34 ground floor, 2pm?')
    } finally {
      await ownerJoin.leave()
      await strangerJoin.leave()
    }
  }, 60_000)
})
