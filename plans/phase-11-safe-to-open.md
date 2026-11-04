# Phase 11: Wapas is safe to open to the whole campus: report and block, auto-hide, account deletion, and real Terms and Privacy

## Goal
Before strangers arrive, a peer-to-peer app with photos and chat needs minimum safety and the legal basics: anyone can report or block, bad posts hide themselves at 3 reports, the founder hears about every report, a user can delete their account, and the Terms/Privacy pages name a grievance officer. This keeps promise 6 (independence) and the "finder is never the suspect" promise credible.

## Before you start
- Phases 01–10 are `done`.
- The founder confirms the grievance officer details for the Terms page (name, email, and a postal address or "Phagwara, Punjab"), stored as env vars `GRIEVANCE_NAME`, `GRIEVANCE_EMAIL`. Ask if missing.

## Build
- Migration `reports_blocks_bans_deletion`: `reports`, `user_blocks`, `banned_email_hashes` (see Data) with RLS.
- **B-5 Report sheet** (modal) on item pages, chat messages, F-3 claims and profiles-in-chat. Reasons: Fake post · Personal data in photo · Abusive · Scam / asking for money · Other (+ optional note). Submit → "Thanks. The founder will look at this within 24 hours." Each report emails `FOUNDER_EMAIL` immediately (subject includes the reason and a link) via `lib/notify.ts`.
- **Auto-hide (A2):** when a post reaches **3 reports from 3 different accounts** → status `hidden` (out of feed, search, matching; item page shows "This post is being checked"). Founder un-hides or deletes by hand (SQL in `docs/runbook.md`).
- **Urgent content (A6):** a report with reason Abusive on a **message** hides that message for the reporter at once and marks the founder email "URGENT: remove within 24 hours".
- **Block (A3):** "Block [name]" in chat and claim menus → the blocked person can't message you or claim your items; any open chat between you closes and the item reopens for others (if they were the approved claimant).
- **Bans (A4):** founder bans by hand (runbook SQL sets `profiles.status = banned` and stores a SHA-256 hash of the lowercased email in `banned_email_hashes`). The sign-up trigger rejects emails whose hash is banned. Banned users can't post, claim, chat or save reports (checked server-side and in RLS).
- **Money (M2):** reports with reason "Scam / asking for money" are flagged in the founder email with the rule: first time a warning, second time a ban.
- **Item page claim conflict:** "Someone's claim was accepted. If you think it's yours, report it." now links to the report sheet.
- **Account deletion (P3)** in `/me/settings`: "Delete my account" → confirmation sheet listing what goes ("your posts, lost reports, claims, chats and points") → deletes via a server action using the admin client: removes storage objects for the user's photos, deletes the auth user (cascades to profile, posts, secrets, lost reports, claims, messages, subscriptions, notifications), keeps confirmed `returns` as anonymous counts (null the person ids, keep `owner_confirmed_at`), and writes `account_deleted` to `activity_log` with no personal data. Signs the user out everywhere.
- **Settings complete (B-4):** display name · alerts (phase 08) · "Show me on the Returners list" (off by default; page in phase 12) · sign out · delete my account.
- **Activity log coverage:** confirm every one of these writes a row: sign-in, post, claim, approve, hide, ban, delete. Logs are kept at least 1 year (no automatic deletion of `activity_log` under 365 days).
- **Pages with real copy (plain English, short sections, dated "Last updated"):**
  - `/terms`: what Wapas is (independent student project, not affiliated with or endorsed by LPU); free, never handles money, points have **no cash value** and can't be transferred; finders must take reasonable care of items and return them only to the owner or a listed desk, and Wapas never takes custody (finder's duty under Indian Contract Act s.71, as researched; the founder should confirm with a professional); not for theft (report to campus security or police); acceptable use and report reasons; bans; under-18 users need a parent's/guardian's okay; **grievance officer** name and email, complaints acknowledged within 24 hours and resolved within 15 days; content that is sexual, threatening or impersonates someone is removed within 24 hours of a complaint.
  - `/privacy`: what's collected (first name, email, age tick, posts, photos with location data removed, claims, messages, lost reports, push subscriptions, activity logs) and why; what is never collected (phone, registration number, course, hostel room, photos of people); who sees what (hidden answers and lost descriptions only to the finder reviewing a claim); how long (posts close by 60 days, lost reports 30 days, logs at least 1 year); how to delete your account; service providers used (hosting, database, email, push); contact the grievance officer.
  - `/safety`: meet in public on campus in daytime or use a listed desk; valuables to security; nobody should ask for money; how to report and block; theft goes to security or police.
  - Mark both legal pages with a note in `plans/STATUS.md`: "Draft, not legal advice. Founder to have a professional review before launch (phase 13)."

## Screens
- **B-5 Report sheet:** reasons list, note, Send. Edge cases: reporting your own post → not offered; reporting the same thing twice → "You've already reported this."; signed out → sign-in sheet.
- **Delete account confirmation:** destructive red action, requires typing "delete". Edge case: user has an approved claim or open chat → warn that the other person will be told the chat closed.
- **Hidden post** item page: "This post is being checked." No photo.

## Rules
- A1: Report reasons: fake post · personal data in photo · abusive · scam/asking for money · other. Each report emails the founder.
- A2: If a post gets 3 reports → auto-hidden until the founder reviews.
- A3: Block → the blocked person can't message you or claim your items; existing chat closes.
- A4: Bans: one per account; repeat sign-ups from the same email are blocked. No registration-number checks.
- A5: Theft → "Wapas is for lost items. Please report theft to campus security or the police." No theft posts.
- A6: If a post or message is sexual, threatening or impersonates someone → hide immediately; aim to remove within 24 hours.
- M2: A finder asking for money → report reason; first time a warning, second time a ban (founder, by hand).
- PO4: If a photo shows a face, ID number or private message → moderator hides it and asks the finder to retake (by hand; runbook).
- R5: A return reported as fake → points removed; repeat → ban (by hand; runbook).
- P3: Deleting an account deletes posts, lost reports, chats and points; confirmed returns remain only as an anonymous count; logs kept per the law (at least 1 year).
- IT Rules (CHECK C2): terms, privacy policy, grievance officer with contact, acknowledge complaints in 24 hours, resolve in 15 days. DPDP (CHECK C1): notice, deletion, minimum data. These are drafts; a professional must confirm (launch phase).

## Data
| Table | Columns | Access |
|---|---|---|
| `reports` | `id`, `reporter_id`, `target_type` (post / message / person / claim), `target_id`, `reason`, `note`, `status` (open / acted / dismissed), `created_at`; unique (reporter_id, target_type, target_id) | Reporter inserts and selects own; founder via dashboard. |
| `user_blocks` | `blocker_id`, `blocked_id`, `created_at`; pk both | Blocker selects/inserts/deletes own. Enforced in claim and message insert policies. |
| `banned_email_hashes` | `email_hash` pk, `banned_at` | No client access. |
| `found_posts` | status `hidden` | |
| `returns` | `finder_id`/`owner_id` nullable for anonymised rows | |

Also write `docs/runbook.md` with copy-paste SQL for: hide/unhide a post, ban a user, remove points for a fake return, close a desk-seeded post, add or edit a desk (with `last_checked_on` and `permission_noted_on`).

## Skills to use
- `supabase`: for deletion (auth admin delete + storage cleanup) and the ban trigger.
- `cso`: once at the end of the phase for a security review of auth, RLS, storage and the deletion path. It needs gstack; if unavailable, ask the `reviewer` subagent for a security-focused pass instead.

## Docs to follow
- Delete a user (admin): https://supabase.com/docs/reference/javascript/auth-admin-deleteuser
- Storage delete: https://supabase.com/docs/reference/javascript/storage-from-remove
- Auth hooks / triggers on sign-up (for the ban check): https://supabase.com/docs/guides/auth/auth-hooks
- RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Research notes for the legal pages: `docs/blueprint/06-rules.md` (CHECK C1–C5, with sources)

## Not in this phase
- Admin screens (by hand until 20+ reports a week), photo blur tool, Returners page, verifiable parental consent (deadline 14 May 2027, tracked in STATUS).

## Done when
- [ ] `npm run check` passes.
- [ ] `npm run e2e -- tests/phase-11-safety.spec.ts` passes: three different accounts report one post and it disappears from the feed and search; the founder email is sent for each report (mock sender records 3 emails); a blocked user can't claim the blocker's item or send a message; a user deletes their account and their posts, lost reports and photos are gone, while the public return count is unchanged.
- [ ] A test proves a banned email can't sign up again.
- [ ] `/terms`, `/privacy` and `/safety` render with the grievance officer details, the independence line and "Last updated".
- [ ] By hand: report a post from a phone and receive the founder email.
