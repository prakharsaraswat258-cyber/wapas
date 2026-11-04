# Phase 05: An owner can claim an item by answering the finder's question, and the finder picks the right person

## Goal
Promise 4: the owner proves it's theirs before anything changes hands, so the finder is never the suspect and never hands a bottle to the wrong person. The finder decides; the claimant never sees the answer. This also adds the in-app inbox, the one place every alert lands.

## Before you start
- Phases 01–04 are `done` (posts with hidden question and private answer, sign-in sheet, `/me`).

## Build
- Migration `claims_and_inbox` with `claims` and `notifications` (see Data), RLS on both, and server-side functions for every state change (submit, approve, reject, ask follow-up, answer follow-up, withdraw). State changes happen only through these functions or server actions, never by direct client updates of `status`.
- **"This is mine"** on item pages for `with_finder` posts (replace the phase-02/04 disabled button). Hidden for `at_desk` (show desk, hours, "Bring your ID" instead, rule C7) and `left_in_place` (show block/room and "It may have moved").
- A function `get_claim_question(short_id)` for signed-in users returns only the hidden question (or "ID card" mode) for an open `with_finder` post; the public view never includes it.
- **O-2 Claim** `/item/[shortId]/claim`: sign-in sheet if signed out (draft kept) → shows the item photo (not for ID cards), block, time, and the finder's **question** → answer field + optional short note → **Send claim** (lime) → "Sent. We'll tell you when [finder first name] decides." For ID cards: "Type the full name on the card" instead of a question (rule PO2/D3).
- **F-3 Review claims** `/me/found/[shortId]` (extends the phase-04 detail): item, my question and answer, claims list. One claim → card with their answer, note, time. Several claims → **side by side** (horizontal swipe on phone, columns on desktop), each with Approve / Reject / Ask one follow-up. Approving one declines the others automatically with a polite note. "Can't tell?" link → "Drop it at [nearest desk] and switch to 'At desk'" which sets status `at_desk` and declines pending claims with a note naming the desk.
- **Follow-up:** the finder may ask one follow-up question per claim; the claimant answers once (in O-2's status view); the finder then approves or rejects.
- **Retry:** after a rejection the claimant may send **one** more claim for the same item (attempt 2), then never again for that item.
- **Claim limits (rule C2):** before accepting a new claim, check: more than 3 open claims at once, or 5 rejected claims in the last 30 days → refuse with "You've reached the claim limit for now. You can claim again on [date]." and set a 7-day pause on the profile (`claims_paused_until`). Log the event for the founder (the founder alert email arrives in phase 11; record it in `notifications` for the founder account for now if one exists, otherwise just the log table from phase 01).
- On approval: `found_posts.status` → `claimed`; the approved claimant can see an ID-card photo via a short-lived signed URL from the private bucket.
- **B-6 Inbox** `/me/inbox` + bell icon with unread dot on every screen: newest first; each row links to F-3, O-2 or the item. Types in this phase: claim received (to finder), claim approved / rejected / declined because another was approved / follow-up asked / follow-up answered. Mark read on open. Empty → "No updates yet."
- **Me** gets a "My claims" tab: each claim with status and a link.
- Copy is warm and never accusing. Rejection note: "[Finder] doesn't think this one is yours. If you're sure, you can try once more with a different detail, or check [nearest desk]." Decline-on-approval note: "Someone else answered the finder's question. If you think it's yours, check [desk] or report it." (Report arrives in phase 11; until then omit "or report it".)

## Screens
**O-2 Claim an item** `/item/[shortId]/claim`
- Who / job: owner proving it's theirs without a fuss. In: item page. Out: waiting state, inbox.
- Edge cases: item already claimed and approved → "Someone's claim was accepted." (no form); item at desk → no claim, desk info; item left where found → no claim, block/room + "it may have moved"; own post → no claim button; already has a pending claim → show its status instead of the form; second attempt after rejection → allowed once, then "You've already tried twice for this item"; claim limits reached → wait message with date; signed out → sign-in sheet.

**F-3 My found item / review claims** `/me/found/[shortId]`
- Who / job: finder deciding who the owner is. In: inbox "Someone claimed your bottle", Me. Out: chat (phase 06).
- Edge cases: no claims → "No claims yet", the current expiry date (`closes_at`) and "Drop at [desk] instead"; several claims → side by side, approving one auto-declines others politely; blank or rude answer → Reject (report arrives in phase 11); status "left where found" or "at desk" → no review section.

**B-6 Inbox** `/me/inbox`
- Who / job: see every alert even if push and email were missed. Push/email arrive in phase 08; the banner "Turn on alerts so you don't miss a claim" arrives then too.

## Rules
- Claimant sees the finder's hidden **question** only, never the answer; sees their own claim. Can withdraw their claim.
- Finder of an item sees the hidden question **and answer** and every claim's answer and note; can approve / reject / ask one follow-up; close; change status.
- C1: A claim = answer to the finder's hidden question (+ optional note). One claim per user per item; if rejected, **one** retry.
- C2: If a user has **more than 3 open claims** at once, or **5 rejected claims in 30 days** → can't claim for 7 days; founder alerted.
- C3: If several people claim one item → finder sees all side by side; approving one auto-declines the rest with a polite note. If the finder can't tell → advise dropping it at the nearest desk and switching status to "at desk".
- C7: If item status is "at desk" → no in-app claim; owner sees desk, hours and "bring your ID". The desk decides.
- PO2/D3: ID cards: claim = type the full name on the card; the finder checks it against the card; face check at handover. Photo visible only to the finder and the approved claimant.
- P1: Phone numbers and emails are never shown to other users. Show first names only.
- N1 (partial): every alert lands in the in-app inbox. Users can't turn the inbox off.
- Never: points for claiming (R1 says claiming earns 0).
- Theft (A5): claim page carries the theft note.

## Data
| Table | Columns | Access |
|---|---|---|
| `claims` | `id`, `found_post_id`, `claimant_id` → profiles, `answer` text, `note` text null, `follow_up_question` text null, `follow_up_answer` text null, `lost_report_id` null (filled in phase 09), `status` (pending / follow_up_asked / approved / rejected / declined / withdrawn / lapsed), `attempt` (1 or 2), `created_at`, `decided_at` null | Claimant: select own rows. Finder of the post: select all claims on their posts. Nobody else. Unique (found_post_id, claimant_id, attempt). |
| `notifications` | `id`, `user_id`, `type`, `title`, `body`, `link`, `created_at`, `read_at` null, `pushed_at` null, `emailed_at` null | User selects/updates (read_at only) their own rows. Inserted only by server functions. |
| `profiles` | add `claims_paused_until` timestamptz null | Own row only. |
| `found_posts` | status `claimed` on approval | |

Index `claims (claimant_id, status)`, `claims (found_post_id)`, `notifications (user_id, created_at desc)`.

## Skills to use
- `supabase` + `supabase-postgres-best-practices`: when writing the claim state functions and RLS (watch the "UPDATE needs a SELECT policy" and "SECURITY DEFINER" traps).
- `frontend-design`: when building the side-by-side review on a phone.

## Docs to follow
- Postgres functions in Supabase: https://supabase.com/docs/guides/database/functions
- RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Signed URLs for private storage: https://supabase.com/docs/reference/javascript/storage-from-createsignedurl
- Next.js Server Actions: https://nextjs.org/docs/app/getting-started/updating-data

## Not in this phase
- Chat (phase 06), marking returned (phase 07), push and email (phase 08), claim reminders and lapses (phase 10), report/block (phase 11), "written before they saw your photo" tag (phase 09).

## Done when
- [ ] `npm run check` passes, including unit tests for the claim state machine (one retry only, limits C2, approve declines others).
- [ ] `npm run e2e -- tests/phase-05-claims.spec.ts` passes: owner A and owner B both claim the same bottle; the finder's inbox shows "Someone claimed your bottle"; F-3 shows both answers side by side; the finder approves A; B's inbox shows the polite decline; the post status is `claimed`.
- [ ] An RLS test proves a claimant can't read the hidden answer or other claimants' answers, and a stranger can't read any claim.
- [ ] A test proves a 4th open claim is refused and sets a 7-day pause.
- [ ] By hand with two phones: claim from one, approve from the other, and see both inboxes update.
