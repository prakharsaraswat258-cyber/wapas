# Phase 02: A visitor can browse what's been found, filter by block, and see which desk holds an item

## Goal
Owners land straight on real found items near where they lost something, with no sign-in. This is moment of truth #2 ("the owner's first search"): if the feed is empty or confusing, they never come back. It also ships signature feature S2, "where to hand it in, block by block", which no rival can copy.

## Before you start
- Phase 01 is `done` in `plans/STATUS.md` (app shell, Supabase dev project linked, `npm run check` and `npm run e2e` both run).

## Build
- Migration `blocks_desks_categories_found_posts` creating the tables in **Data** below, with row-level security on every table and the read policies listed. Grants: `blocks`, `desks`, `categories` → select to anon and authenticated; `profiles` → authenticated only (own row); `found_posts` → **no table-wide select for anon**. Anon and authenticated read found posts only through the `public_found_posts` view (see Data), so private columns can't be fetched through the Data API.
- `profiles` table linked to `auth.users` (created now so `found_posts.finder_id` has a target; sign-in arrives in phase 03).
- Category rows seeded by migration (fixed list, see Data).
- `scripts/seed-dev.ts` (run with `npm run seed:dev`): uses `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` from `.env.local`, and exits with an error unless the URL's host contains `SEED_ALLOWED_PROJECT_REF`. It is idempotent (deletes rows with `is_sample = true`, then re-inserts). It inserts sample blocks (Block 32, 33, 34, 35, 36, Library, Hostel BH-1; neighbours: 32↔33↔34↔35↔36 in a line, Library↔34), 3 sample desks (one security post in Block 34 with permission and last-checked dates, one counter in Block 32, one in Library) and ~8 sample found posts with `created_at` and `found_at` **relative to now** (1–48 hours ago, plus one 10 days old) so the 7-day feed always has data. Include a water bottle in Block 34 with status `at_desk`, and one ID-card post with no public photo. Photos come from `tests/fixtures/sample-*.jpg` (the build adds a few small, face-free item photos) and go to `found-photos/sample/{short_id}.jpg` and `{short_id}-thumb.jpg`. Sample rows have `is_sample = true` and only ever exist in the dev project.
- E2E tests call the same seed function in a Playwright `globalSetup`, so tests never depend on someone having run `seed:dev` by hand.
- Public storage bucket `found-photos` (read: public; write: nobody yet, added in phase 04). Each post has a full photo (max 1600 px) and a thumbnail (480 px), both made on the phone, because Supabase image transformations are not on the free plan. Cards use the thumbnail, the item page uses the full photo. Set `images.unoptimized: true` in `next.config.ts` (or use plain `<img>` with width/height) so Vercel's image quota isn't used.
- **Found feed** at `/` (Server Component): open posts (see "Open" below) created in the last 7 days with status `with_finder`, `at_desk` or `left_in_place`, newest first. Filters by block (chip row) and category (chip row) via URL search params (`/?block=block-34&category=water-bottle`). Shows the public return count ("12 items returned") only if > 0, read from `returns` count where owner-confirmed (table arrives in phase 07; until then hide the line).
- One-line "what this is" under the logo: "Found something on campus? Post it in a minute. Lost something? Look here first."
- **Item page** `/item/[shortId]`: photo, category, block (+ room/spot), "Found 2 hours ago" (from `found_at`), status line, and:
  - status `at_desk` → desk name, where in the block, hours, "last checked [date]", "Bring your ID" and a link to `/desks/[block]`.
  - status `left_in_place` → "Left where found: [block, room]. It may have moved."
  - status `at_desk` but the desk is now inactive or lacks permission → "At a desk in [block]" and a link to `/desks/[block]`.
  - status `with_finder` → "With the finder." and a disabled "This is mine" button labelled "Claiming opens soon" (claims arrive in phase 05). Do not fake a claim flow.
  - theft note (rule A5) in small text: "Wapas is for lost items. If something was stolen, report it to campus security or the police."
  - share to WhatsApp button (`https://wa.me/?text=` + title + URL) and Open Graph tags so the link previews in WhatsApp. Title: "[Category] found in [Block]" (e.g. "Water bottle found in Block 34"). Description: "Found [N hours ago / on 3 Nov]. Is it yours? Check on Wapas." Image: the thumbnail. ID-card posts: title "ID card found in [Block]", description adds "Name starts with [letter]", no image.
- **Desks** `/desks`: every active block with its desks (name, where, hours, kind, last-checked date). **Block desks** `/desks/[blockSlug]`: one block, its desks, and its open found posts.
- **Empty states** (never dead ends): empty feed or empty block → that block's desk(s) and "Found something? Post it in a minute." (links to `/found/new`, which can be a placeholder page until phase 04 saying "Posting opens soon"). No "Tell me when something turns up" button yet (phase 09).
- Static pages with real short copy in the brand voice: `/how-it-works` (3 steps for finders, 3 for owners), `/about` (who made it, independence line), `/safety` (meet in public on campus in daytime or use a listed desk; valuables to security; theft is not lost; never pay anyone to get an item back). `/privacy` and `/terms` are placeholder pages saying "Coming before launch" (written in phase 11).
- Bottom bar (already in the shell): "Found" goes to `/`. Footer on every public page (see Screens).

### Open, visibility and time
- **Open** = status in (`with_finder`, `at_desk`, `left_in_place`) **and** now < `closes_at`. `closes_at` defaults to `created_at + 60 days` (`+ 3 days` for `left_in_place`). Put this definition in the pure time module (`lib/rules/time.ts`) so later phases reuse it.
- What anon sees per status:

| Status | In feed / search | Item page shows |
|---|---|---|
| with_finder, at_desk, left_in_place (open) | yes | full public card (as above) |
| claimed | no | "Someone has claimed this. If it's yours, check your inbox." + category and block only |
| returned | no | "Returned to its owner." + category and block only |
| returned_unconfirmed, unclaimed_closed | no | "This post is closed." + category, block and the block's desks link |
| hidden | no | 404 page |

- **Dates and times** render in **Asia/Kolkata** (Vercel servers run in UTC): "Found 2 hours ago", "today", "Last checked 2 Nov 2026" (format `d MMM yyyy`). Use one formatting helper with the time zone fixed.

## Screens

**Found feed `/`**
- Who / job: owner (or curious visitor) checking whether someone has their thing.
- In: poster QR, WhatsApp link, bookmark. Out: item page, desks, post (later).
- Layout (phone): logo top-left, bell placeholder top-right (inbox arrives in phase 05) · one-line description · block chip row (horizontal scroll) · category chip row · return count line (if > 0) · item cards (photo 4:3, lime block tag, category, time ago, status line) · footer · bottom bar.
- Main action: tap a card.
- Edge cases: no posts in 7 days → empty state with all desks; filtered block empty → that block's desk + post link; photo fails to load → category icon placeholder; ID-card post → icon instead of photo, "ID card · Block 34 · today · name starts with P" and "Photo hidden to protect the owner" (rule PO2; ID-card posts only appear once posting exists, but render them correctly now using a seeded sample); slow network → server-rendered list, images lazy-loaded with fixed aspect ratio (no layout jump).

**Item page `/item/[shortId]`**
- Who / job: owner deciding "is this mine, and where is it?"
- In: feed card, WhatsApp share. Out: desk page, back to feed.
- Edge cases: unknown or hidden id → friendly 404 with link to feed and desks; closed/returned post → "This item has been returned" (no details beyond category and block); `at_desk` → no claim button at all (rule C7, the desk decides).

**Desks `/desks`, `/desks/[blockSlug]`**
- Who / job: finder asking "where do I take this?", owner asking "where might it be?"
- Shows per desk: name, where in the block, hours, kind (security / block counter / warden), "Last checked 2 Nov 2026". Desks with `active = false` never show. A block with no desk says "No listed desk here yet. The nearest listed desk is [neighbour block desk]" using the neighbour list, or "No listed desk yet" if none.

**Footer (every public page)**
How it works · Desks · Safety · Returners (link hidden until phase 12) · About · Privacy · Terms, then: "Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University."

## Rules
- Anyone, signed out, can see: found feed, item pages (photo, category, block, room, time, status), desks. They can change nothing.
- Recent feed = found posts created in the last 7 days. Older open posts (8–60 days) are not in the feed; they appear only in block/category search results (phase 10 adds the "posted N days ago, may have moved" tag; for now, `/desks/[blockSlug]` lists all open posts for that block, newest first).
- PO2: If category is ID card → the photo is never public: the public card shows a category icon, block, time, "name starts with [letter]" and "Photo hidden to protect the owner". The storage object for ID-card photos must not be in the public bucket (phase 04 stores them in a private bucket; nothing to build now beyond rendering).
- C7: If item status is "at desk" → no in-app claim; owner sees desk, hours and "bring your ID". The desk decides.
- A5: Theft → "Wapas is for lost items. Please report theft to campus security or the police." No theft posts.
- Promise 5: never show a return count that isn't a real count of owner-confirmed returns. If the number is 0 or the table doesn't exist yet, show nothing.
- Promise 6: no LPU logo, colours or "official".
- P1: emails are never shown to other users.

## Data
| Table | Columns | Notes |
|---|---|---|
| `profiles` | `id` (uuid, = `auth.users.id`, on delete cascade), `first_name` text, `created_at` | More columns arrive in phase 03. RLS: a user selects/updates only their own row. Public pages never read emails. |
| `blocks` | `id`, `name` ("Block 34"), `slug` unique ("block-34"), `area` (academic / hostel / mess / sports / library / other), `neighbour_slugs` text[], `active` bool, `sort_order` int, `is_sample` bool | RLS: anon + authenticated select where `active`. Writes only by the founder in the Supabase dashboard. |
| `desks` | `id`, `block_id` → blocks, `name`, `where_in_block`, `hours`, `kind` (security / block_counter / warden), `last_checked_on` date, `permission_noted_on` date, `active` bool, `is_sample` bool | RLS: select where `active` and `permission_noted_on is not null`. Founder edits by hand. |
| `categories` | `id`, `slug`, `name`, `icon` (outline icon name), `is_valuable` bool, `question_suggestions` text[], `sort_order` | Public select. Seeded in this order (slug · name · valuable · suggestions): `water-bottle` · Water bottle · no · "What sticker is on it?", "What colour is the lid?" — `earphones` · Earphones · no · "What brand and colour is the case?", "Anything stuck on the case?" — `umbrella-clothing` · Umbrella or clothing · no · "What colour is it?", "Is there a name tag or print?" — `phone` · Phone · yes · "What's the lock-screen picture?", "What colour is the cover?" — `id-card` · ID card · yes · (none: uses the name initial) — `wallet-keys` · Wallet or keys · yes · "What keyring is on it?", "What colour is the wallet?" — `bag` · Bag · no · "What's inside the front pocket?", "What colour and brand?" — `laptop-charger` · Laptop or charger · yes · "What brand, and any stickers?", "What's the wallpaper?" — `other` · Something else · no · "Describe one detail only the owner would know". |
| `found_posts` | `id` uuid, `short_id` text unique (8 chars from a lowercase alphabet without look-alikes, generated by a database default function; on the rare clash, the insert retries), `finder_id` → profiles (nullable for founder-seeded desk posts), `category_id`, `block_id`, `room_spot` text null, `found_at` timestamptz, `photo_path` text null, `thumb_path` text null, `photo_is_private` bool, `id_initial` char(1) null, `status` (with_finder / at_desk / left_in_place / claimed / returned / returned_unconfirmed / unclaimed_closed / hidden), `desk_id` null, `seconds_to_post` int null, `seeded_by_founder` bool, `is_sample` bool, `created_at`, `last_nudged_at` null, `closes_at` | Checks: category `id-card` ⇒ `photo_is_private = true` and `id_initial` not null; `status = 'at_desk'` ⇒ `desk_id` not null. Private columns (never public): `finder_id`, `seconds_to_post`, `last_nudged_at`, `is_sample`, `seeded_by_founder`, and the photo paths when `photo_is_private`. The hidden question and answer live in a **separate table** (`found_post_secrets`, phase 04) so a public select can never leak them. RLS on; no select grant for anon; authenticated users may select their own posts (`finder_id = auth.uid()`), everything public goes through `public_found_posts`. Indexes on (status, created_at desc), (block_id, created_at desc), (category_id). |

**`public_found_posts`**: because anon has no select on `found_posts`, public reads go through either a view that runs with its owner's rights (no `security_invoker`), kept in a way the Supabase docs accept, or a `security definer` function in a non-exposed schema called through an RPC. Pick one after reading the `supabase` skill's security checklist, and check the Security Advisor afterwards. It returns only: columns `short_id`, `category_id`, `block_id`, `room_spot`, `found_at`, `created_at`, `status`, `desk_id`, `id_initial`, `closes_at`, and `photo_path`/`thumb_path` as null when `photo_is_private`. Rows: every status except `hidden`. The feed filters to open posts; the item page uses the status table above.

## Skills to use
- `design-shotgun`: once, before building the feed and item page, to generate 3 directions for those two screens from `DESIGN.md` and pick one with the founder; record the choice under "Chosen direction" in `DESIGN.md`. It needs gstack installed; if it isn't available, use `frontend-design` instead and show the founder two screenshots to choose from.
- `frontend-design`: when building the feed, item card, item page and desk pages, to keep them distinctive and true to `DESIGN.md`.
- `supabase` (and `supabase-postgres-best-practices`): before writing the migration and RLS policies.

## Docs to follow
- Next.js 16 App Router: https://nextjs.org/docs/app (pages, layouts, `searchParams` is a Promise and must be awaited, `generateMetadata` for Open Graph)
- Next.js Image: https://nextjs.org/docs/app/api-reference/components/image (`unoptimized`, and `remotePatterns` for the Supabase storage host, never `images.domains`)
- Supabase server client (`lib/supabase/server.ts` from phase 01): https://supabase.com/docs/guides/auth/server-side/nextjs
- Row level security: https://supabase.com/docs/guides/database/postgres/row-level-security and securing the Data API: https://supabase.com/docs/guides/api/securing-your-api
- Storage buckets: https://supabase.com/docs/guides/storage/buckets/fundamentals
- Database migrations with the CLI: https://supabase.com/docs/guides/deployment/database-migrations

## Not in this phase
- Posting, sign-in, claims, chat, notifications, lost reports, "Looking for" strip, Returners page, search by free text, Privacy/Terms content.

## Done when
- [ ] `npm run check` passes.
- [ ] `npx supabase db push` applies cleanly to the dev project and `npm run seed:dev` loads the sample data.
- [ ] `npm run e2e -- tests/phase-02-browse.spec.ts` passes. At a Pixel 7 viewport it: opens `/`, taps the "Block 34" chip, sees only Block 34 items, opens the sample water bottle with status "at desk", and sees the desk name, hours and last-checked date.
- [ ] An RLS test (Vitest or SQL run through the CLI) proves the anon role cannot select `desks` without `permission_noted_on`, cannot select hidden posts, and cannot insert into any table.
- [ ] A person opening the site on an Android phone sees the feed in under 3 seconds on mobile data, the footer independence line on every page, and no LPU colours or logo anywhere.
