# 05 — Pages and screens

## Device and language
- **Phone first.** Every flow starts from a phone: a poster QR, a WhatsApp link, or a photo of an item in hand. Desktop gets the same layout, centred. [JUDGMENT: survey was filled on phones by hostellers; posting needs a camera]
- **Android first** for testing; must also work in iPhone Safari. Installable web app (add to home screen) so push notifications work. [JUDGMENT]
- **English only in V1.** All 28 survey answers were written in English. Hindi/Punjabi is "Later". [RESEARCH: survey]
- **Light network:** photos compressed on the phone before upload; feed loads fast on campus mobile data. [JUDGMENT]

## First use (from `onboarding`)
- **Activation (the aha moment):**
  - *Finder:* "Posted in 41 seconds" (first value), then **an owner confirms a return** (real value).
  - *Owner:* seeing their item in the feed, or getting a "possible match" notification.
  - **Activation event we count:** a confirmed return. Everything else is a step toward it.
- **Remove every step before value:**
  - No splash, no tour, no signup wall. The home page *is* the feed.
  - Finder: the camera opens first. Sign-in comes **after** the photo and details are in, just before publishing, with the draft kept. The "Posted in N seconds" timer counts camera-open to publish and **does not count first-time sign-in** (says so in small text). Next time it's just the post.
  - Owner: search works signed out. Sign-in only when they claim or save a lost report.
  - Sign-in itself: one tap (Google) or email code. No profile form. Display name = first name from the account, editable later.
- **Empty states are never dead ends:** an empty block shows that block's desk and "Tell me when something turns up".
- **Second-visit hook:** the thank-you and badge after a return; the monthly "Returners" list (opt-in).

## Public pages (from `site-architecture`)
Site type: small local site, product-first. No blog in V1, so the internal-linking plan is skipped (no real content pages).

```
Home = Found feed (/)
│     (shows the last 7 days; older open posts appear only in block/category search)
├── Item page (/item/{short-id})             ← shared in WhatsApp, linked from notifications
├── Looking for (/looking-for)               ← basics only: type · block · day
├── Desks (/desks)
│   └── Block desks (/desks/{block-slug})    e.g. /desks/block-34
├── Returners (/returners)                   ← opt-in monthly list
├── How it works (/how-it-works)
├── Safety (/safety)                         ← meeting in public, valuables, theft ≠ lost
├── About (/about)                           ← who made it, "not affiliated with LPU"
├── Privacy (/privacy)
└── Terms (/terms)
```

| Page | URL | Parent | Nav | Priority |
|---|---|---|---|---|
| Found feed | `/` | — | Bottom nav "Found" | High |
| Item | `/item/{short-id}` | Feed | — (linked from cards, shares, notifications) | High |
| Looking for | `/looking-for` | Feed | Strip on feed + link | Medium |
| Desks | `/desks` | Feed | Footer + post flow + empty states | High |
| Block desks | `/desks/{block-slug}` | Desks | — | Medium |
| Returners | `/returners` | Feed | Footer | Low |
| How it works | `/how-it-works` | Feed | Footer | Medium |
| Safety | `/safety` | Feed | Footer + chat + claim | Medium |
| About | `/about` | Feed | Footer | Low |
| Privacy / Terms | `/privacy`, `/terms` | Feed | Footer | Low |

**Navigation**
- **Bottom bar (phone), 4 items:** Found · **＋ I found something** (centre, big lime button) · Lost something? · Me. Logo top-left goes home.
- **Footer (every public page):** How it works · Desks · Safety · Returners · About · Privacy · Terms. Last line: *"Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University."*
- **Breadcrumbs:** not needed (2 levels max).
- **Poster QR:** `/found/new?block={block-slug}` opens the camera with the block pre-picked. The query string pre-fills a form; it isn't content.

## Logged-in screens, by role

### Finder

**F-1 Post found item** `/found/new` (signature S1)
- **Who / job:** finder with item in hand; get it posted and get back to class.
- **Flow:** from poster QR, bottom-bar button, or "Post it" on an empty block → step 1 Photo → step 2 Details → (sign-in if needed) → F-2.
- **Step 1 Photo:** camera opens immediately. Retake / use gallery.
- **Step 2 Details (one screen):** block chips (pre-picked from QR; recent blocks first) · optional room/spot · category chips · hidden detail ("Ask the owner something only they'd know" + answer; suggestions per category, e.g. "What sticker is on it?") · "What did you do with it?" (I have it / Left at [nearest desk for this block] / Left it where I found it).
- **Live hint:** once category + block are picked: *"2 people lost a bottle near Block 34 this week. They'll be told first."* (from the matching rules)
- **Main action:** **Post** (lime).
- **Edge cases:** camera permission denied → gallery upload; no network → keep draft, retry; photo too big → compress; category is phone/wallet/ID/laptop → valuable nudge naming the nearest security desk (can still post); category ID card → "cover name, photo and number first" before the camera; block has no listed desk → "Left at desk" option hidden; signed out → sign-in sheet, draft kept; first-time user → one line under the title: "Takes about a minute."

**F-2 Posted** (same URL, success state)
- **Job:** feel thanked, know what happens next.
- **Shows:** "Posted in 41 seconds. Thank you, Aman." · "We'll tell you when someone claims it." · Share to WhatsApp · Done.
- **Edge cases:** matching owners exist → "We've told 2 people who lost a bottle near here."; notifications not enabled yet → one-tap "Turn on alerts so you see claims" (asked here, at the moment it matters).

**F-3 My found item / review claims** `/me/found/{short-id}`
- **Job:** decide who the owner is.
- **Flow:** from notification "Someone claimed your bottle" or Me → F-4 chat after approval.
- **Shows:** item, my hidden question and answer, claims list: each with their answer, time, and (if they had a lost report) their earlier description tagged **"written before they saw your photo"**.
- **Main action:** Approve (one claim) · Reject · Ask one follow-up.
- **Edge cases:** no claims → "No claims yet" + current expiry date + "Drop at [desk] instead"; several claims → side by side, approving one auto-declines others politely; claim answer blank or rude → reject + report; item status "left where found" or "at desk" → no review; owner is sent to the spot/desk.

### Owner

**O-1 Lost something?** `/lost/new` (search-first lost report)
- **Job:** find out fast if someone has it.
- **Flow:** bottom bar → pick category + block(s) + roughly when → results → (none) save lost report → O-2.
- **Main action:** "See what's been found" → then, if nothing fits, **"Tell me when it turns up"**.
- **Saving the report:** optional private description ("Only used to check claims. Nobody else sees it.").
- **Results include older open posts** (8–60 days) below recent ones, tagged "posted N days ago, may have moved" (rule D4).
- **Edge cases:** matches found → item cards with "This is mine"; zero matches → desks for the chosen blocks + save report; signed out → sign-in only when saving; more than 3 open lost reports → ask to close an old one.

**O-2 Claim an item** `/item/{short-id}/claim`
- **Job:** prove it's mine without a fuss.
- **Flow:** item page "This is mine" → sign-in if needed → answer finder's question → submitted → wait for notification.
- **Main action:** Send claim.
- **ID cards:** instead of a hidden question, "Type the full name on the card" (rule PO2/D3).
- **Edge cases:** item already claimed and approved → "Someone's claim was accepted. If you think it's yours, report it."; item at desk → no claim; show desk name, hours and "bring your ID"; item left where found → show block/room and "it may have moved"; second attempt after rejection → allowed once; claim limits reached (see rules) → message to wait.

### Both

**B-1 Chat** `/chat/{short-id}`
- **Job:** agree where and when to meet.
- **Flow:** opens only after approval → meet → B-2.
- **Shows:** item card, messages, quick replies ("Block 34 ground floor, 2pm?"), safety tip, Report/Block in the menu. No phone numbers; numbers typed in messages are not blocked but a tip says you don't need to share them.
- **Main action:** Send · **Mark returned**.
- **Edge cases:** no reply for the time limit → reminders; other side blocked → chat closes and item reopens; abusive messages → report.

**B-2 Returned** (state on chat and item)
- **Job:** close the loop and say thanks.
- **Flow:** either side marks returned → other side confirms (or auto-confirm after time limit, see rules) → owner sends a short thank-you → finder sees thank-you, points and badge.
- **Edge cases:** owner says "not returned" when finder said it was → founder notified (by hand); no confirmation → counts only when owner confirms or time limit passes without dispute.

**B-3 Me** `/me`
- **Job:** see everything I'm involved in.
- **Shows tabs:** Found by me · My lost reports · My claims · Points & badges.
- **Edge cases:** empty → "Nothing here yet. Found something? Post it in a minute."

**B-4 Settings** `/me/settings`
- Display name · notification channel (push / email) · show me on the Returners list (off by default) · sign out · **delete my account** (removes posts and personal data).

**B-6 Inbox** `/me/inbox` (bell icon, top-right on every screen)
- **Job:** see every alert even if push and email were missed.
- **Shows:** newest first: claims, decisions, matches, messages, nudges, thank-yous. Each links to F-3, O-2, B-1 or the item.
- **Edge cases:** empty → "No updates yet."; push not enabled → banner "Turn on alerts so you don't miss a claim".

**B-5 Report sheet** (modal on item, chat, profile)
- Reasons: fake post · personal data in photo · abusive · scam/asking for money · other. Goes to founder by email.

### Founder / moderator (by hand in V1)
- No screens. Database console for hide/ban/desk edits; email inbox for reports; saved query for weekly numbers.

### Desk staff
- No screens. See desk journey in `01-journeys.md`.

## Screen map

```mermaid
graph TD
  QR[Poster QR] --> POST
  WA[WhatsApp share] --> ITEM
  HOME[Found feed /] --> ITEM[Item page]
  HOME --> POST[F-1 Post found item]
  HOME --> LOST[O-1 Lost something?]
  HOME --> LF[Looking for]
  HOME --> DESKS[Desks]
  POST -->|if signed out| SIGN[Sign-in sheet]
  POST --> DONE[F-2 Posted]
  DONE -->|claim notification| REVIEW[F-3 Review claims]
  LOST -->|match| ITEM
  LOST -->|no match| REPORT[Save lost report]
  REPORT -.->|match notification| ITEM
  ITEM --> CLAIM[O-2 Claim]
  CLAIM -->|if signed out| SIGN
  CLAIM -.->|claim notification| REVIEW
  REVIEW -->|approve| CHAT[B-1 Chat]
  CHAT --> RET[B-2 Returned + thanks + points]
  ITEM -->|at desk / left in place| DESKS
  ME[B-3 Me] --> REVIEW
  ME --> CHAT
  ME --> SET[B-4 Settings]
  BELL[B-6 Inbox] --> REVIEW
  BELL --> CHAT
  BELL --> ITEM
```

## Two-way check
| V1 feature | Where it lives |
|---|---|
| 1 One-minute found post ★ | F-1, F-2 |
| 2 Block & desk directory + QR ★ | Desks, Block desks, F-1 (desk option), empty states, poster QR |
| 3 Feed + item page + share | Home, Item, F-2 share |
| 4 Sign-in when needed | Sign-in sheet from F-1, O-1 save, O-2 |
| 5 Claim + finder review | O-2, F-3, Safety |
| 6 Private chat | B-1 |
| 7 Returned + thanks + count + rewards | B-2, Home (count), B-3 points, Returners |
| 8 Notifications + installable | B-6 inbox, F-2 push prompt, B-4 settings; every alert links to F-3/O-2/B-1 |
| 9 Expiry & time limits | F-3 expiry, reminders → F-3/B-1 |
| 10 Report / block | B-5 on Item, Chat, F-3 |
| 11 Lost reports + matching | O-1, Looking for, F-1 live hint, F-3 "written before" tag |
| By hand: posters, desk upkeep, seeding, moderation, numbers, disputes, perks | Off-app (see 04-scope) |

Every screen above serves at least one V1 feature; How it works, Safety, About, Privacy and Terms serve promise 6 (independence), trust and the legal checks in `06-rules.md`.
