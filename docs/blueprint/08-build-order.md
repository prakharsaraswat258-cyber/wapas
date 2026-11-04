# 08 — Build order

No code exists, so every slice is new. Each slice lets a real person do one complete thing. **Slices 1–8 must be done before posters go up**; slice 9 can follow launch.

| # | Slice | Done when | Relies on |
|---|---|---|---|
| 1 | **Browse what's been found** — found feed, item page, filters by block and category, desks pages, footer with independence line, How it works / About. Founder adds blocks, desks and a few seeded "at desk" posts directly in the database. | A visitor on an Android phone opens the home page, filters to Block 34, opens a bottle, and sees which desk holds it and its hours. | — |
| 2 | ★ **Post a found item in a minute** — camera-first form, block chips, `?block=` QR prefill, category chips, hidden question, "what did you do with it?" (have it / at desk / left in place), valuable nudge, ID-card flow (initial, hidden photo), sign-in (Google + email code) with age tick, EXIF strip, "Posted in N seconds. Thank you, [name]." | A first-time finder scans a Block 34 poster QR and posts a bottle with the block pre-picked; a returning finder does it in **under 60 seconds** by the on-screen timer; an ID card shows publicly with no photo. | 1 |
| 3 | **Claim and review** — "This is mine", answer the question (or name on ID card), finder sees answers side by side, approve / reject / one follow-up, one retry, in-app inbox. | An owner claims a bottle, the finder sees the answer in their inbox, approves it, and the other claimant is declined politely. | 2 |
| 4 | **Hand over and close** — chat after approval (no numbers), handover tips, mark returned, owner confirms, thank-you, public return count, points and badges (with the pair limit). | Finder and owner agree a time in chat, both mark returned, the owner's thank-you appears for the finder, the public count goes up by exactly one, and the finder gets 10 points + first badge. | 3 |
| 5 | **Never miss a claim** — web push, email fallback after ~30 min unread, installable app, push prompt on the "Posted" screen. | With the app closed, a finder gets a push within a minute of a claim; a user with push off gets an email; both alerts open the right screen. | 3, 4 |
| 6 | **Lost reports and matching** — search-first lost flow, private description, "Looking for" strip (basics only), neighbour-block rules, live hint while posting, match alerts both ways, "written before they saw your photo" tag. | An owner saves a lost report for a bottle in Block 34; a finder posting a bottle in neighbouring Block 33 sees "1 person is looking"; on publish the owner gets a match alert; when the owner claims, the finder sees their earlier description tagged "written before". | 2, 3, 5 |
| 7 | **When things go wrong** — 7-day feed exit + older items in search, day-7/30 nudges, 60-day close, "left in place" 3-day expiry, claim reminders (24h/72h), finder-silent lapse (7 days), approval lapse (7 days), claim limits, owner-unconfirmed close, theft note. | Fast-forward test: an unanswered claim triggers reminders and lapses at day 7 with desks shown; a 10-day-old post is gone from the feed but found via block search; a 60-day post is closed. | 2–6 |
| 8 | **Safe to open to campus** — report/block, auto-hide at 3 reports, report emails to founder, Safety, Privacy, Terms (incl. grievance officer, points have no cash value, finder duty), account deletion, activity log. | A user reports a post three times from three accounts and it disappears from the feed; the founder gets an email; a user deletes their account and their posts vanish. | 1–7 |
| 9 | **Recognition and running it** — opt-in Returners page, badge display on Me, founder's saved weekly query, poster template with block QR. (Admin screens stay by hand.) | The founder runs one query on Monday and sees posts, claims, confirmed returns and median seconds-to-post; an opted-in finder appears on the Returners page. | 4 |

**Why this order:** the core journey (slices 1–4) first, so a friend group can test a real return end to end; then the signature promise is protected by alerts (5); the second signature-level feature and matching (6); failure paths (7); safety before strangers arrive (8); admin and recognition last, because they start by hand.

**By hand before launch (in parallel):** visit and list desks with permission; ask desks about seeding photos; print posters for the 5 busiest academic blocks; check C4 (permission to put posters up).

## How we'll know it works

- **Main number: confirmed returns per week** (owner-confirmed only).
- **Supporting numbers:**
  1. Median seconds-to-post for returning finders (promise: ≤ 60).
  2. Share of found posts with a claim within 72 hours.
  3. Share of claims answered by the finder within 24 hours.
- **Value moment:** an owner confirms "Got it back".
- **First target [JUDGMENT, no baseline]:** 10 confirmed returns in the first 4 weeks after posters go up. Survey reference: 12 of 25 owners never got their item back [RESEARCH], so even a handful of returns is new.
