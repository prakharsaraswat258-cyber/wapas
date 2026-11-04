# Phase 07: Both sides mark an item returned, the finder is thanked by name, and the public count goes up by exactly one

## Goal
Close the loop and measure success honestly (promise 5). A return counts, and earns the finder points, only when the **owner** confirms it. This is the activation moment ("Got it back") and the main number the founder watches.

## Before you start
- Phases 01–06 are `done` (approved claims, chat).

## Build
- Migration `returns_points_badges`: `returns` and `badges` tables (see Data), RLS, and one server-side function `confirm_return` that, in a single transaction: marks the return owner-confirmed, sets the post `returned`, awards points if allowed (rules R1, R3), updates `profiles.points`, awards any new badge (R2), and writes `activity_log`. Points and badges are never written from the client.
- **Mark returned** in B-1 Chat (and on F-3 / the owner's claim view): either side taps it.
  - Finder taps → owner gets "[Finder] says your [bottle] is back with you. Got it back?" with **Got it back** / **Not yet**.
  - Owner taps → that is the confirmation (owner is the one who counts); finder is told "[Owner] got it back."
- **Thank-you:** on confirming, the owner sees a short optional thank-you box ("Say thanks to [finder]", 140 chars, suggestions "Thank you so much!", "You saved my day.") and **Send**. The finder sees **B-2 Returned**: "[Owner] got it back. Thank you, [finder]." + the thank-you text + "+10 points" (if awarded) + badge if earned ("First return" etc.).
- **Not returned dispute (RT4):** owner taps "Not yet" after the finder said returned → item stays open, both told "We've let the founder know; they'll email you both." Log `return_disputed` and create a founder notification row (founder email arrives in phase 08).
- **Public return count** on the feed (top line, only if > 0): "[N] items returned through Wapas" = count of owner-confirmed returns. Never estimated, never "100+", never animated upward from a fake number.
- **Me → Points & badges** tab: points total, badges earned (1 / 5 / 10 / 25 returns), list of confirmed returns ("Water bottle · Block 34 · 3 Nov").
- Item page for `returned` posts: "Returned to its owner." (no photo of an ID card, no details beyond category and block).

## Screens
**B-2 Returned** (state on chat, item and F-3)
- Who / job: close the loop and say thanks.
- Flow: either side marks returned → owner confirms (or the 7-day no-confirmation close in phase 10) → owner sends a short thank-you → finder sees thank-you, points and badge.
- Edge cases: owner says "not returned" when finder said it was → founder notified, item stays open; no confirmation → nothing counted (phase 10 closes it as "returned, not confirmed" after 7 days); same finder and owner already had a rewarded return in the last 30 days → return still counts in the public number, but **0 points** and the finder sees "Thanks! (Points are limited to one return per person each month.)"; owner tries to confirm twice → no double count.

**Me → Points & badges**: empty → "Return something to earn your first badge."

## Rules
- RT1: If either side taps "returned" → the other is asked to confirm.
- RT2: A return **counts** (public counter, points) only when the **owner** confirms.
- RT3: If the owner doesn't confirm within 7 days → item closes as "returned, not confirmed": no count, no points. (Job built in phase 10; the status value exists now.)
- RT4: If owner says "not returned" while finder says returned → founder emails both; the item stays open until sorted (by hand).
- R1: If the owner confirms a return → finder gets **10 points**. Posting, claiming, or a return the owner doesn't confirm earns **0**.
- R2: Badges at 1, 5, 10 and 25 confirmed returns.
- R3: If the same finder–owner pair returns more than 1 item to each other within 30 days → only the first earns points (blocks friends trading fake returns).
- R5: If a return is later reported as fake → points removed, and repeat → ban (founder does this by hand; add the SQL to `docs/runbook.md`).
- M3: Points have **no cash value** and can't be transferred (stated in Terms, phase 11). No "redeem" button in V1.
- Promise 5: only real, owner-confirmed returns are ever shown or counted.

## Data
| Table | Columns | Access |
|---|---|---|
| `returns` | `id`, `found_post_id` (unique), `claim_id`, `finder_id`, `owner_id`, `marked_by` (finder/owner), `marked_at`, `owner_confirmed_at` null, `thank_you` text null, `points_given` int default 0, `disputed` bool default false | Finder and owner select their own; public count through a `security_invoker` view or RPC that returns only `count(*) where owner_confirmed_at is not null`. |
| `badges` | `person_id`, `level` (1/5/10/25), `earned_at`; unique (person_id, level) | Owner of the badge selects own; public selects only for people with `on_returners_list` (phase 12). |
| `profiles.points` | updated only by `confirm_return` (and founder removal) | |
| `found_posts.status` | `returned` on owner confirmation | |

## Skills to use
- `supabase-postgres-best-practices`: when writing `confirm_return` as one transaction (locking the return row so a double tap can't double count).
- `frontend-design`: for the B-2 thank-you moment (the second-visit hook; make it feel good, not gamey).

## Docs to follow
- Postgres functions: https://supabase.com/docs/guides/database/functions
- Calling functions from the client/server: https://supabase.com/docs/reference/javascript/rpc
- Views with `security_invoker`: https://supabase.com/docs/guides/database/postgres/row-level-security (section on views)

## Not in this phase
- Returners page (phase 12), perks (by hand), push/email for these events (phase 08), the 7-day unconfirmed close (phase 10), fake-return reports (phase 11).

## Done when
- [ ] `npm run check` passes, including unit tests for points: 10 on first confirmed return, 0 for the same pair within 30 days, badges at 1/5/10/25.
- [ ] `npm run e2e -- tests/phase-07-return.spec.ts` passes: finder and owner agree a time in chat, the finder marks returned, the owner confirms "Got it back" and sends a thank-you; the finder sees the thank-you, "+10 points" and the first badge; the feed count goes from N to exactly N+1; a second confirm call does not change the count.
- [ ] A test proves a client can't update `profiles.points` or insert into `badges` directly.
- [ ] By hand with two phones: complete a real return and see the count on the home page go up by one.
