# Phase 10: When things go wrong, nothing waits forever: reminders, lapses and expiry keep the feed fresh and every claim moving

## Goal
No dead ends. A finder who goes quiet, an owner who never collects, a post nobody claims: each gets a reminder, then a clear next step (usually "drop it at [desk]"), then closes. Owners who search late still find older items. This protects the "never miss a claim" promise from phase 08 and keeps the feed honest.

## Before you start
- Phases 01–09 are `done` (the tick endpoint and `runTick(now, deps)` exist from phase 08).

## Build
- **One pure rules module** `lib/rules/time.ts` exporting functions that take the current time and rows and return the actions to take (send reminder X, set status Y, notify Z). No database or clock access inside. Every rule below gets unit tests at its exact boundaries (e.g. 23h59m vs 24h01m).
- **Extend `runTick(now, deps)`** to load due rows, call the rules module, apply actions in a transaction, and send alerts through `lib/notify.ts`. Each action is idempotent: store a timestamp per reminder (`last_nudged_at`, `reminded_24h_at`, etc.) so a reminder is never sent twice even if ticks overlap.
- **Test-only fast-forward:** `/api/cron/tick` accepts `{ "now": "<ISO time>" }` in the body **only** when `NODE_ENV !== 'production'` and `ALLOW_TICK_NOW=true`. In production it always uses the real time and ignores the field.
- **Search for older posts:** feed block/category filters and `/desks/[blockSlug]` include open posts 8–60 days old below the recent ones, tagged "Posted N days ago, may have moved". The home feed without filters stays 7 days.
- **Finder nudge actions** (from inbox/push links): "Still have it?" screen with **Keep it 7 more days** / **I dropped it at [desk]** (status → at_desk, pending claims declined with the desk named) / **Close** (status → unclaimed_closed).
- **"Finder not responding" tag** on item pages (rule C4b) with the block's desks.
- Theft note (A5) is already on post and claim pages; confirm it's present.

## Rules (all must be implemented and tested)
- **E1.** Found posts show in the **recent feed for 7 days**. Day 7: finder asked "Still have it?" → keep / I dropped it at [desk] / close. Open posts stay in search and matching, tagged "posted N days ago, may have moved". Day 30: one more nudge to drop it at a desk. Day 60: auto-closed as "unclaimed" and removed from search.
- **E2.** "Left where found" posts expire after **3 days** (item has likely moved).
- **E3.** Desk-seeded posts → the founder closes them by hand after 14 days or when the desk says it's gone. (No job; list them in the founder's weekly query in phase 12.)
- **C4.** If the finder hasn't answered a claim in **24 hours** → reminder; at **72 hours** → second reminder + suggestion to drop it at a desk; the claimant is told "The finder hasn't replied yet."
- **C4b.** If the finder still hasn't answered after **7 days** → pending claims lapse; the item is tagged "finder not responding"; claimants are told and shown the block's desks; the founder is alerted (email via `FOUNDER_EMAIL`) and may hide the post.
- **C5.** If approved but not collected in **72 hours** → reminder to both; at **7 days** → approval lapses, item reopens for other claims (status back to `with_finder`, chat closes with a note).
- **RT3.** If the owner doesn't confirm a return within **7 days** of the finder marking it → item closes as "returned, not confirmed": no count, no points.
- **L7.** Lost reports expire after **30 days** with one "Still looking?" reminder at day 25 (keep 30 more days / close).
- **D4.** Unclosed posts leave the recent feed but stay searchable until the 60-day close, which keeps personal data from sitting forever.
- Reminders are polite and never shaming: "Someone thinks your bottle is theirs. Take a look when you can." not "You're keeping someone waiting."

## Data
| Table | Change |
|---|---|
| `found_posts` | uses `last_nudged_at`, `closes_at`; add `nudged_day7_at`, `nudged_day30_at`, `finder_unresponsive` bool |
| `claims` | add `reminded_24h_at`, `reminded_72h_at`, `approved_at`, `collect_reminded_at` |
| `returns` | uses `marked_at`, `owner_confirmed_at` |
| `lost_reports` | uses `expires_at`, `reminded_at` |

Indexes for the tick queries (status + timestamps). The tick must finish well within its timeout on a few thousand rows.

## Skills to use
- `supabase-postgres-best-practices`: for the tick queries and indexes, and `for update skip locked` if two ticks could overlap.

## Docs to follow
- Vitest fake timers (if any code reads the clock outside the rules module): https://vitest.dev/guide/mocking#timers
- Supabase Cron (already scheduled every 5 minutes in phase 13): https://supabase.com/docs/guides/cron
- Postgres `SKIP LOCKED`: https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE

## Not in this phase
- Report/block and auto-hide (phase 11), admin screens (by hand), WhatsApp reminders.

## Done when
- [ ] `npm run check` passes with boundary tests for every rule above (E1 day 7/30/60, E2 3 days, C4 24h/72h, C4b 7 days, C5 72h/7 days, RT3 7 days, L7 25/30 days) and an idempotency test (running the same tick twice sends nothing new).
- [ ] `npm run e2e -- tests/phase-10-time.spec.ts` passes with fast-forward ticks: an unanswered claim gets the 24h and 72h reminders and lapses at day 7, and the claimant sees the block's desks; a 10-day-old post is gone from the home feed but found via the Block 34 filter tagged "Posted 10 days ago, may have moved"; a 60-day-old post is closed and gone from search.
- [ ] By hand: run `npm run tick` twice in a row and confirm no duplicate notifications in the inbox.
