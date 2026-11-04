# 07 — Data and outside services

## Things to remember

| Thing | Key details | Connects to |
|---|---|---|
| **Person** | first name (display), email, sign-in method, age tick (yes + date), notification settings (push on/off, email on/off), opt-in to Returners list, points, status (active / banned), created date | posts, lost reports, claims, messages, returns, reports, blocks |
| **Block** | name ("Block 34"), short slug, area/type (academic, hostel, mess, sports, library, other), **neighbour blocks** (for matching), active yes/no | desks, found posts, lost reports |
| **Desk** | name ("Block 34 security post"), block, where in the block, hours, kind (security / block counter / warden), **last checked date**, active, permission noted (yes + date) | block; found posts with status "at desk" |
| **Category** | name (water bottle, earphones, umbrella/clothing, phone, ID card, wallet/keys, bag, laptop/charger, other), is valuable (yes/no), hidden-question suggestions | found posts, lost reports |
| **Found post** | short id, photo(s), category, block, room/spot (optional), found time, **hidden question + answer** (or ID-card initial), status (with finder / at desk + which desk / left where found / claimed / returned / returned-unconfirmed / unclaimed-closed / hidden), seconds-to-post, seeded-by-founder (yes/no), finder, created, last nudged, closes at | person (finder), block, desk, category, claims, matches, reports |
| **Lost report** | category, 1–3 blocks, lost-from and lost-to dates, **private description**, status (open / found / closed / expired), owner, expires at | person (owner), blocks, category, matches |
| **Match** | found post, lost report, created, notified (yes/time), dismissed by owner (yes/no) | found post, lost report |
| **Claim** | found post, claimant, answer, optional note, linked lost report (for the "written before" tag), status (pending / follow-up asked / approved / rejected / withdrawn / lapsed), attempt number, decided at | found post, person, lost report, chat |
| **Chat message** | claim, sender, text, sent time, read time | claim, person |
| **Return** | found post, finder, owner, marked by, owner confirmed (yes/no + time), thank-you text, points given, disputed (yes/no) | found post, people |
| **Badge** | person, badge level (1/5/10/25), earned date | person |
| **Notification** | person, type, link, created, pushed (time), emailed (time), read (time) | person |
| **Report** | reporter, target (post / message / person), reason, note, status (open / acted / dismissed), created | person, post, message |
| **Block (user)** | blocker, blocked | people |
| **Log** | who did what and when (sign-in, post, claim, approve, hide, ban, delete) | everything; kept ≥1 year (06-rules C1) |

**Privacy notes**
- The hidden answer and lost-report descriptions are the most sensitive fields: never sent to anyone except the finder (answers, descriptions of their claimants).
- No phone numbers, registration numbers, course, hostel room or photos of people are stored.
- Account deletion removes person, posts, lost reports, messages; returns become anonymous counts; logs kept as the law requires (06-rules P3, C1).
- Photos: strip location metadata (EXIF) on upload so a photo never reveals where the finder lives. [JUDGMENT]

## Outside services

| Need | V1 truly needs it? | By-hand alternative | Notes |
|---|---|---|---|
| **Sign-in** (Google + email code) | **Yes**: claims and chat need accountable accounts | None good | Email code needs an email-sending service (below) |
| **Photo storage + resize** | **Yes**: every post has a photo | None | Compress on the phone first; strip EXIF |
| **Email sending** | **Yes**: sign-in codes, fallback alerts, report emails to founder | None | Free tiers exist; limits not checked |
| **Web push** | **Yes**: primary alert channel (D2) | Email only (slower) | Works on Android browsers; iPhone needs the app on the home screen [JUDGMENT; confirm current iOS behaviour] |
| **Database** | Yes | — | Founder also uses it directly for moderation, desks, numbers (by hand) |
| **Scheduled jobs** | Yes: expiry nudges, claim reminders, email fallback, 60-day close | Founder runs a daily script by hand (fragile) | Needs something that runs every ~15 minutes |
| **Maps** | **No** | Blocks are named chips; desks have a text "where in the block" | A campus map is "Later" if people can't find desks |
| **WhatsApp messages** | **No** (D2) | Share-to-WhatsApp link (free) | Later |
| **Payments** | **No**: Wapas never handles money | — | Never in V1 |
| **ID checks** | **No**: hidden question + name-on-card + desks | — | Never collect government ID |
| **AI image tagging** | **No** | Category chips | Later, if posting takes over 60 s |
| **QR codes** | Yes, but only for printing | Free QR generator by hand | Code only needs the `?block=` prefill |
| **Analytics** | Light: count posts, claims, returns, seconds-to-post | Weekly database query by hand | Avoid trackers that collect personal data |

No prices or limits named: none were looked up. The build plan picks providers.
