# Phase 12: Finders get recognised, and the founder can run Wapas in ten minutes a week

## Goal
Thank people by name (the fix for the bystander effect) with an opt-in monthly Returners list, and give the founder what he needs to run Wapas by hand: one Monday query with the real numbers, printable block posters with a QR, and a runbook.

## Before you start
- Phases 01–11 are `done`.

## Build
- **Returners page** `/returners` (footer link now visible): this month's opted-in finders with at least one owner-confirmed return: first name, highest badge, return count this month. Sorted by count, then earliest return. Previous month below. Empty → "No returners yet this month. Found something? Post it in a minute." Never surname, course, photo or email.
- **Me → Points & badges** shows badge artwork for 1 / 5 / 10 / 25 (simple SVG tags in teal and lime) and the opt-in toggle shortcut "Show me on the Returners list".
- **Weekly numbers query** `supabase/queries/weekly-numbers.sql` (founder pastes it into the Supabase SQL editor every Monday). For the last 7 days and the 7 before:
  - found posts (excluding `is_sample` and `seeded_by_founder` separately), claims, **confirmed returns (main number)**;
  - median `seconds_to_post` for returning finders (exclude each finder's first post);
  - % of found posts with a claim within 72 hours;
  - % of claims answered by the finder within 24 hours;
  - open reports, hidden posts, desk-seeded posts older than 14 days (rule E3 reminder), desks with `last_checked_on` older than 30 days.
  Add a unit or SQL test that runs it against seeded data and checks the numbers.
- **Poster template** `/poster/[blockSlug]` (not linked from the app; print view): A4, teal background, lime tag, "Found something here? Scan, snap, done.", a QR code for `https://<site>/found/new?block=<slug>` (use the `qrcode` npm package, exact version, rendered as SVG on the server), the block name, "Free. Takes about a minute.", and the independence line. `@media print` CSS so it prints edge to edge from Chrome.
- **`docs/runbook.md`** (extend the phase-11 file): adding a desk after a visit (permission date, hours, last checked), monthly desk re-check, seeding desk-held items with permission (status `at_desk`, `seeded_by_founder = true`, no hidden answer), handling reports within 24 hours, disputes by email, ID-card post check the same day, giving shop perks to opted-in top returners, running the weekly query.

## Screens
- **Returners** `/returners`: as above. Edge cases: a user turns opt-in off → disappears immediately; a deleted account → gone; points removed for a fake return → count drops.
- **Poster** `/poster/[blockSlug]`: unknown slug → 404.

## Rules
- R4: Monthly "Returners" list → only people who opted in; shows first name + badge + return count; never surname, course or photo.
- R2: Badges at 1, 5, 10 and 25 confirmed returns.
- M3: Perks are given by hand; no cash value shown in the app; no redeem button.
- Promise 5: only owner-confirmed returns count anywhere, including the Returners list and the weekly numbers.
- Main number: confirmed returns per week. Supporting: median seconds-to-post (≤ 60), % of found posts claimed within 72h, % of claims answered within 24h.
- Promise 6: posters carry the independence line and no LPU logo or colours. (Permission to put posters up is a CHECK item for launch.)

## Data
- No new tables. A `security_invoker` view or RPC for the Returners list that only reads opted-in profiles.

## Skills to use
- `frontend-design`: for the poster (it's the first thing most people will see) and badge artwork.

## Docs to follow
- `qrcode` package: https://github.com/soldair/node-qrcode#readme
- CSS paged media / print: https://developer.mozilla.org/en-US/docs/Web/CSS/@page
- Postgres `percentile_cont` for the median: https://www.postgresql.org/docs/current/functions-aggregate.html

## Not in this phase
- Admin screens, perk redemption in the app, analytics trackers.

## Done when
- [ ] `npm run check` passes, including a test that the weekly query returns the expected posts, claims, confirmed returns and median seconds-to-post for seeded data.
- [ ] `npm run e2e -- tests/phase-12-returners.spec.ts` passes: an opted-in finder with a confirmed return appears on `/returners` with first name and badge; an opted-out finder doesn't.
- [ ] By hand: print `/poster/block-34` to PDF from Chrome; it fits one A4 page and the QR opens `/found/new?block=block-34` on a phone.
