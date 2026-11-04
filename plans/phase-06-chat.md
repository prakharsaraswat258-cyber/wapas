# Phase 06: Once a claim is approved, finder and owner can agree a time and place in a private chat

## Goal
Promise 3: owner and finder talk without sharing phone numbers or emails. The chat exists for one job, agreeing where and when to meet, and nudges both sides toward a safe handover (public place, daytime, or a listed desk).

## Before you start
- Phases 01–05 are `done` (approved claims exist; inbox works).

## Build
- Migration `chat_messages`: `messages` table (see Data) with RLS: only the finder of the claim's post and the approved claimant can select and insert, and only while the claim is `approved`. Insert sets `sender_id = auth.uid()` (checked in `with check`).
- **Realtime with Broadcast** (the Supabase-recommended way for chat): a trigger on `messages` insert calls `realtime.broadcast_changes()` on topic `chat:<claim_id>`; clients subscribe with `supabase.realtime.setAuth()` then `supabase.channel('chat:<claim_id>', { config: { private: true } }).on('broadcast', { event: 'INSERT' }, ...)`. Add RLS policies on `realtime.messages` so only the two participants can receive on that topic. Turn off "Allow public access" in Realtime settings (founder does this in the dashboard; ask). If realtime fails, the chat still works by refreshing every 10 s while open.
- **B-1 Chat** `/chat/[claimId]`:
  - Header: item card (thumbnail, category, block), other person's first name only.
  - Messages list (newest at the bottom), text only, max 500 characters, no images, no typing indicators, no read receipts beyond "Seen" on the last message.
  - Quick replies (tap to fill): "Block [item's block] ground floor, [next round hour]?", "I can come after my next class.", "Can we meet at [nearest desk]?"
  - Safety tip pinned at the top, dismissible: "Meet in a public place on campus in daytime, or use a listed desk. You don't need to share your phone number." Link to `/safety`.
  - If a message contains something that looks like a phone number (10+ digits), don't block it; show a one-time inline tip under the input: "You don't need to share your number here."
  - Menu: Report / Block (wired in phase 11; show the items disabled with "Coming soon" now, or hide them).
  - "Mark returned" button placeholder is added in phase 07; leave space in the layout.
- **Entry points:** after the finder approves in F-3, both sides see "Chat with [name]"; Me → My claims and Found by me link to the chat; inbox rows link to it.
- **Inbox:** a "New message from [name]" notification is created only if the recipient has no unread message notification for this chat already (one per chat until read), so the inbox doesn't flood.
- **ID cards:** in the chat header, the approved claimant can view the private photo through a short-lived signed URL; face check reminder for the finder: "Check the face on the card matches the person."
- Log `chat_opened` to `activity_log`.

## Screens
**B-1 Chat** `/chat/[claimId]`
- Who / job: finder and owner agreeing where and when to meet.
- In: F-3 after approval, inbox, Me. Out: handover (phase 07).
- Main action: Send.
- Edge cases: claim not approved, lapsed or withdrawn → "This chat is closed" with the item status; someone who isn't a participant → 404; empty chat → quick replies shown big; message too long → counter and disabled Send; offline → message stays in the box with "Not sent. Tap to retry."; other side blocked you (phase 11) → chat closes.

## Rules
- P1: Phone numbers and email addresses are never shown to other users. Chat shows first names only.
- P2: If a claim is approved → chat opens between finder and that claimant only.
- C6: Handover tips shown in chat: meet in a public place on campus in daytime, or use a listed desk. Wapas never arranges meetings off campus.
- Numbers typed in messages are not blocked, but a tip says you don't need to share them.
- M2: If a finder asks for money or a "reward" → that's a report reason (phase 11). Add to the safety tip on `/safety`: "Nobody should ask you for money to get your item back."
- No media in chat in V1.

## Data
| Table | Columns | Access |
|---|---|---|
| `messages` | `id`, `claim_id` → claims, `sender_id` → profiles, `body` text (1–500), `created_at`, `read_at` null | The two participants of an approved claim only. Index (claim_id, created_at). |
| `notifications` | type `new_message` | as in phase 05 |

## Skills to use
- `supabase`: before writing the broadcast trigger and `realtime.messages` policies.
- `frontend-design`: for the chat screen at phone width (keyboard open, input pinned).

## Docs to follow
- Realtime Broadcast from the database: https://supabase.com/docs/guides/realtime/subscribing-to-database-changes (section "Using Broadcast")
- Realtime authorization (private channels, `realtime.topic()`): https://supabase.com/docs/guides/realtime/authorization
- Realtime client: https://supabase.com/docs/reference/javascript/subscribe

## Not in this phase
- Mark returned, thank-you, points (phase 07); push/email for messages (phase 08); reminders when nobody replies (phase 10); report/block actions (phase 11).

## Done when
- [ ] `npm run check` passes.
- [ ] `npm run e2e -- tests/phase-06-chat.spec.ts` passes with two browser contexts: after approval, the finder sends "Block 34 ground floor, 2pm?" and the owner sees it without reloading within 5 seconds; a third signed-in user gets a 404 on the chat URL; neither side sees the other's email anywhere on the page (assert the test emails are absent from the HTML).
- [ ] An RLS test proves a non-participant can't select or insert messages, and a participant can't insert after the claim is withdrawn.
- [ ] By hand with two phones: chat back and forth; the safety tip shows; typing a 10-digit number shows the tip once.
