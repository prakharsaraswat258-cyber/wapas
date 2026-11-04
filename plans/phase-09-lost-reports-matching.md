# Phase 09: An owner who finds nothing can save a private lost report, and is alerted the moment a matching item is posted

## Goal
The owner's top fear is "it's gone for good and there's nobody to ask" (12 of 25 never got their item back), and the feed will often be empty at launch. Owners search first; if nothing fits, one tap saves a **private** lost report. Simple rules match it to found posts both ways. Descriptions stay secret so they work as proof, and scammers can't mine them.

## Before you start
- Phases 01–08 are `done` (posting, claims, inbox, push/email via `lib/notify.ts`).

## Build
- Migration `lost_reports_matching`: `lost_reports`, `lost_report_blocks`, `matches` (see Data) with RLS; a SQL function `find_matches_for_post(post_id)` and `find_matches_for_report(report_id)` implementing rule L3; a public `security_invoker` view or RPC for the "Looking for" strip that returns only category, block and day, grouped and counted.
- **O-1 Lost something?** `/lost/new` (bottom bar "Lost something?"), search first, works signed out:
  1. Pick category (chips), block(s) (1–3 chips), roughly when (Today / Yesterday / This week / pick dates; max 14 days back).
  2. **See what's been found**: matching open found posts, recent first; older open posts (8–60 days) below, tagged "Posted N days ago, may have moved". Each with "This is mine".
  3. If nothing fits: the chosen blocks' desks ("Items are often handed to: Block 34 security post, 9am–5pm") and **Tell me when it turns up** (lime). This opens the sign-in sheet if needed, then an optional private description: "Anything only you'd know (sticker, scratch, what's inside). Only used to check claims. Nobody else sees it." → Save.
  - Saved → "Saved. We'll tell you if a [water bottle] is posted near [Block 34]." and the report appears in Me → My lost reports (edit / close).
- **Empty states** (feed filtered by block, block desk pages) get "Tell me when something turns up", which opens O-1 with the block pre-picked.
- **Matching both ways (rules L3–L5):**
  - When a found post is published (phase 04 action): run `find_matches_for_post`, insert `matches`, and notify each matching owner through `lib/notify.ts`: "A [water bottle] was found in [Block 33]. Is it yours?" linking to the item.
  - When a lost report is saved: run `find_matches_for_report` and show matches on the spot.
- **Live hint on F-1 (post form):** once category and block are picked, show "[N] people lost a [bottle] near [Block 34] this week. They'll be told first." (count only, no names or details). Hidden when N = 0.
- **F-2 Posted:** if matches exist, "We've told [N] people who lost a [bottle] near here."
- **"Looking for" strip** on the feed (and `/looking-for` page): "Looking for: Water bottle · Block 34 · Mon (2)". Basics only. Never description, name or photo.
- **"Written before they saw your photo"** (F-3): when a claimant claims an item that matches one of their lost reports created **before** the post, link the claim to that report (`claims.lost_report_id`) and show the finder that report's private description with the tag "Written before they saw your photo". Never show it if the report was created after the post.
- Owners can dismiss a match ("Not mine"); dismissed matches don't notify again.
- **Me → My lost reports** tab: open reports, matches for each, edit/close.

## Screens
**O-1 Lost something?** `/lost/new`
- Who / job: owner finding out fast if someone has it.
- In: bottom bar, empty states, WhatsApp link. Out: item page / claim, saved report.
- Edge cases: matches found → item cards with "This is mine"; zero matches → desks for the chosen blocks + save report; signed out → sign-in only when saving; more than 3 open lost reports → "You have 3 open reports. Close one to add another." with the list; date more than 14 days ago → not selectable.

**Looking for** `/looking-for`: grouped list by block, basics only, link to "Found something? Post it in a minute."

## Rules
- L1: Lost report = category + 1–3 blocks + day range (max 14 days back) + optional private description.
- L2: Max **3 open lost reports** per user.
- L3: A match = same category **and** (same block **or** a block in its neighbour list) **and** found time within lost window + 2 days. (Neighbour lists are kept by hand in `blocks.neighbour_slugs`.)
- L4: If a new found post matches lost reports → notify those owners immediately ("A bottle was found in Block 34. Is it yours?"); the finder's live hint shows how many people are looking.
- L5: If a new lost report matches open found posts → show them on the spot.
- L6: "Looking for" strip → shows category · block · day only, grouped and counted. Never the description, name, or photo.
- L7: Lost reports expire after **30 days** with one "still looking?" reminder at day 25. (Job in phase 10; set `expires_at` now.)
- Permissions: an owner with a lost report sees matches for their report and can edit/close it; the description is private to them, shown **only** to finders of items they claim.
- Never: public lost descriptions or photos (they hand fake claimants the owner's proof).
- D4: results include older open posts (8–60 days), tagged "posted N days ago, may have moved".

## Data
| Table | Columns | Access |
|---|---|---|
| `lost_reports` | `id`, `owner_id`, `category_id`, `lost_from` date, `lost_to` date, `description` text null (private), `status` (open / found / closed / expired), `created_at`, `expires_at`, `reminded_at` null | Owner selects/updates own. Finder of a post sees `description` only through the claim review function, only when `claims.lost_report_id` links it and `lost_reports.created_at < found_posts.created_at`. |
| `lost_report_blocks` | `lost_report_id`, `block_id` (1–3 rows) | Same as owner. Public "Looking for" reads through the basics-only view. |
| `matches` | `id`, `found_post_id`, `lost_report_id`, `created_at`, `notified_at` null, `dismissed_by_owner` bool; unique pair | Owner of the report selects own. |
| `claims` | uses `lost_report_id` | |

## Skills to use
- `supabase-postgres-best-practices`: for the match functions (indexes on category, block, time) and the basics-only view (`security_invoker`).
- `frontend-design`: for O-1 so "search first, then save" feels like one flow.

## Docs to follow
- Postgres functions and RPC: https://supabase.com/docs/guides/database/functions · https://supabase.com/docs/reference/javascript/rpc
- RLS and views: https://supabase.com/docs/guides/database/postgres/row-level-security
- Postgres arrays (`neighbour_slugs`): https://www.postgresql.org/docs/current/functions-array.html

## Not in this phase
- AI/photo matching, free-text search, public lost posts, the 25/30-day lost-report jobs (phase 10), WhatsApp alerts.

## Done when
- [ ] `npm run check` passes, including unit tests for L3 (same block, neighbour block, non-neighbour, window + 2 days edge) and L2.
- [ ] `npm run e2e -- tests/phase-09-matching.spec.ts` passes: an owner saves a lost report for a water bottle in Block 34; a finder posting a bottle in neighbouring Block 33 sees "1 person lost a bottle near Block 33 this week"; on publish the owner's inbox gets the match alert; the owner claims, and the finder's F-3 shows the owner's description tagged "Written before they saw your photo".
- [ ] A test proves the "Looking for" strip and anon/other users can never read a lost-report description, and that a report written after the post is never shown as "written before".
- [ ] By hand: save a lost report on one phone and get a push when a matching item is posted from another.
