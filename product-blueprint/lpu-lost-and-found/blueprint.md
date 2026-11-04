# Wapas: Product Blueprint (Deep)

Independent student project for Lovely Professional University (LPU), Phagwara. Not affiliated with or endorsed by LPU. Working name "Wapas" (trademark not checked). Prepared 3 Nov 2026. Evidence labels: [RESEARCH] with source, [JUDGMENT], [ASSUMED], [DEFAULT]. **Real customers haven't tested this plan yet.**

## 1. The product in one sentence
**Wapas is the campus lost-and-found where returning something you found takes under a minute: snap a photo, tap the block, and the owner proves it's theirs before you hand it over.**

Promises it keeps:
1. Posting a found item takes 60 seconds or less.
2. A checked list of real hand-in desks, block by block.
3. Owner and finder talk without sharing phone numbers.
4. The owner answers a check before handover, so the finder is never the suspect.
5. Only real, owner-confirmed returns are ever counted.
6. Never implies LPU approval.

## 2. Users
| Role | Wants | Fears | V1 screens |
|---|---|---|---|
| **Finder** (the hero) | Return it with almost no effort | Not knowing where to take it (12/28) [RESEARCH]; no time (5/28); being blamed (4/28) | Post, review claims, chat |
| **Owner** | Find out fast whether someone has it | Gone for good, nobody to ask: 12/25 never recovered [RESEARCH] | Feed, lost report, claim, chat |
| **Desk staff** | Items off their counter | Extra work, being spoken for | None. Listed by hand with permission |
| **Founder/moderator** | Keep it real and safe | Fake posts, ID data, mistaken for LPU | None. Database + email by hand |

Survey limits: 28 hostellers, friend network; no staff or day scholars. [RESEARCH: founder survey, 28 Oct–2 Nov 2026]

## 3. Core journey and moments of truth
**Finder:** sees poster in classroom → scans QR (block pre-picked) → camera → block, category, hidden question, "what I did with it" → (first time: sign in) → **"Posted in 41 seconds. Thank you, Aman."** → push: "Someone claimed your bottle" → compares answers, approves → chat (no numbers) → hands over → owner confirms → thank-you + points.

**Owner:** goes back to the place (23/25 do) [RESEARCH] → sees poster or WhatsApp link → picks item + block + day → sees matches → "This is mine" → answers question → approved → chat → collects → confirms.

**Moments of truth:** (1) the finder's first post: over a minute or a signup wall and the brand breaks; (2) the owner's first search: an empty or stale feed and they never return; (3) handover: right person, nobody feels accused.

## 4. Signature features
- ★ **The one-minute post.** Camera opens first; block and category are chips; an honest on-screen timer: "Posted in 41 seconds." The promise made visible.
- ★ **"Where to hand it in", block by block.** Every block shows its nearest checked desk, hours and last-checked date; posters carry a QR that pre-picks the block. No rival can name LPU's blocks and desks. [JUDGMENT, from rival scan]

## 5. Features
### Version 1, build (11, approved)
| # | Feature | Reason |
|---|---|---|
| 1 | ★ One-minute found post (photo, block, category, hidden question, status, valuable nudge, ID-card flow, timer) | PROMISE 1 · FEAR 1 |
| 2 | ★ Block & desk directory + QR prefill | PROMISE 2 · FEAR 1 |
| 3 | Found feed + item page + share to WhatsApp | TABLE STAKES · FEAR 2 |
| 4 | Sign-in only when needed (Google / email code, age tick) | OPERATIONS |
| 5 | Claim with hidden answer + finder review (side by side) | PROMISE 4 · FEAR 4, 5 |
| 6 | Private chat after approval | PROMISE 3 |
| 7 | Mark returned + thank-you + real return count + rewards (points/badges on confirmed returns only) | PROMISE 5 · founder decision |
| 8 | Notifications: in-app inbox → push → email fallback; installable | OPERATIONS |
| 9 | Expiry and time limits | OPERATIONS · FEAR 2 |
| 10 | Report / block | OPERATIONS |
| 11 | Lost reports + two-way matching (private details, public "Looking for" basics) | FEAR 2 · PROMISE 4 |

*Over the 10-feature limit on purpose (#11): the owner's top fear is high-confidence and the feed will often be empty at launch.*

**Lost reports, decided:** owner searches first; if no match, one tap saves a private lost report. A public strip shows only "Water bottle · Block 34 · Mon". Matching = same category + same/neighbour block + time window; matching owners are told first when a finder posts. Full public lost posts were rejected: they hand fake claimants the owner's proof, and scammers mine public lost posts to demand money ([BBB](https://www.bbb.org/article/scams/8612-lost-pet-watch-out-for-this-text-message-scam); [iLost](https://support.ilost.co/en/articles/341041-why-do-some-found-items-not-have-a-photo)).

### Version 1, by hand
Posters with block QR in the 5 busiest academic blocks · desk list (visit, permission, monthly re-check) · **seed the feed with items desks already hold (with permission)** · daily moderation in the database · weekly numbers query · disputes by email · ID-card post checks · reward perks from campus shops.

### Later (trigger)
Photo/AI matching (rule matches mostly wrong) · unlisted found posts (finders ask for privacy) · free-text search (100+ open posts) · WhatsApp alerts (push + email miss most users) · admin screens (20+ reports/week) · photo blur tool (2+ unblurred IDs/month) · desk staff accounts (a desk asks) · Hindi/Punjabi (customers say English is a barrier) · native app (web push unreliable) · in-app perk redemption (regular shop partner) · **verifiable parental consent or 18+ limit: hard deadline 14 May 2027**.

### Never
Paid boosts · theft reports · staff inventory tools · LPU login/logo/colours/"official" · registration numbers · public phone numbers · public lost descriptions/photos · points for posting · inflated counters · other campuses (for now).

## 6. Page and screen map
Phone first, English, installable web app. Home **is** the found feed (last 7 days). Bottom bar: Found · ＋ I found something · Lost something? · Me. Bell = inbox.

```
/ (found feed)              /item/{id}            /item/{id}/claim
/found/new?block=…          /lost/new             /looking-for
/desks  /desks/{block}      /returners            /how-it-works
/safety  /about  /privacy  /terms
/me  /me/found/{id}  /me/inbox  /me/settings  /chat/{id}
```

Screens: F-1 Post · F-2 Posted · F-3 Review claims · O-1 Lost something? (search first, then report) · O-2 Claim · B-1 Chat · B-2 Returned · B-3 Me · B-4 Settings · B-5 Report · B-6 Inbox. Founder and desks: no screens. Full detail and edge cases: `05-pages.md`.

**First use:** no splash, no tour, no signup wall. Sign-in appears after the photo and details, draft kept; the timer excludes first-time sign-in and says so.

## 7. Rules, decisions and checks
**Top rules** (full list: `06-rules.md`)
- Free for everyone; no money in the app; finders asking for money get warned, then banned.
- Points only when the **owner confirms** a return; 10 per return; one rewarded return per finder–owner pair per 30 days.
- Claimant sees the question, never the answer. One retry. 3+ open or 5 rejected claims in 30 days → 7-day pause (anti-"shopper", as Crowdfind did).
- Multiple claims → side by side; approve one, others declined; unsure → drop at a desk.
- Finder silent: reminders at 24h/72h; claims lapse at 7 days with desks shown. Approved but not collected: lapses at 7 days.
- Return counts only on owner confirmation; unconfirmed after 7 days → closes with no count.
- 3 reports → auto-hidden until founder reviews. Theft → security/police.

**Decisions made (3 Nov 2026)**
| | Decision |
|---|---|
| Scope | 11 features approved; desk seeding by hand: yes |
| Rewards | Points + badges + opt-in monthly Returners list; perks by hand |
| Lost posts | Private lost reports + basics-only public strip + rule matching (Claude's call at founder's request) |
| Age | **Under-18s allowed with a tick box** (founder). ⚠️ Revisit before 14 May 2027 |
| Alerts | Inbox → push → email; WhatsApp later |
| ID cards | Photo hidden publicly; "name starts with P"; claim by name on card |
| Expiry | Out of recent feed after 7 days, still searchable; nudges day 7 and 30; auto-close day 60 |

**Check with a professional (not legal advice)**
- **DPDP Act 2023 + Rules 2025:** notice/consent, security, breach reporting, user rights and verifiable parental consent apply from **14 May 2027**; logs kept ≥1 year. ([AMS Shardul](https://www.amsshardul.com/insight/enforcement-of-the-dpdp-act-and-notification-of-the-dpdp-rules/), [BDO](https://www.bdo.in/en-gb/news/2025/digital-personal-data-protection-rules-2025-%E2%80%94-check-provisions,-implementation-plan,-penalties))
- **IT Rules 2021 (intermediary):** publish terms/privacy, name a grievance officer, acknowledge complaints in 24h, resolve in 15 days. ([Trilegal](https://trilegal.com/knowledge-repository/information-technology-rules-2021/))
- **Finder's duty:** Contract Act s.71: a finder who takes custody has a bailee's responsibility. ([LawX](https://lawx.in/acts/section/6/105/1277))
- **Using "LPU" and putting up posters:** permission not checked.

## 8. Data and outside services
**Stored:** person · block (with neighbour list) · desk (with last-checked date) · category · found post · lost report · match · claim · chat message · return · badge · notification · report · user block · log. No phone numbers, registration numbers or photos of people; photo location data stripped. Full detail: `07-data.md`.

**Needed in V1:** sign-in, photo storage, email sending, web push, database, scheduled jobs. **Not needed:** maps, WhatsApp, payments, ID checks, AI tagging. Providers left to the build plan; no prices checked.

## 9. Build order
| # | Slice | Done when |
|---|---|---|
| 1 | Browse what's been found | A visitor filters to Block 34, opens a bottle, sees which desk holds it |
| 2 | ★ Post in a minute | A returning finder posts from a poster QR in under 60 s by the on-screen timer |
| 3 | Claim and review | Owner claims, finder approves, the other claimant is declined |
| 4 | Hand over and close | Both mark returned; count +1; finder gets thank-you, 10 points, first badge |
| 5 | Never miss a claim | Push within a minute with the app closed; email if push is off |
| 6 | Lost reports + matching | Owner's Block 34 report is alerted by a Block 33 bottle post; "written before" tag shows |
| 7 | When things go wrong | Unanswered claim lapses at day 7 with desks shown; old posts leave feed but stay searchable |
| 8 | Safe to open to campus | 3 reports hide a post; account deletion removes posts; Terms/Privacy/grievance officer live |
| 9 | Recognition and running it | Monday query shows returns and median post time; Returners page works |

Slices 1–8 before posters go up. By hand in parallel: desk visits, seeding permission, posters, poster permission.

## 10. How we'll know it works
- **Main number:** confirmed returns per week.
- **Supporting:** median seconds-to-post (≤60); % of found posts claimed within 72h; % of claims answered within 24h.
- **Value moment:** owner taps "Got it back".
- **First target [JUDGMENT]:** 10 confirmed returns in 4 weeks after launch.

## 11. Customer check (before building slice 2)
**Show 5 people:** 2 hostellers, 1 day scholar, 1 staff member, 1 desk/security person. Use a clickable mock of F-1, O-1 and F-3.
**Do and ask:**
- Time them posting a pretend found bottle. *Can they do it in under a minute?*
- "The last time you found something, would you have posted it here instead of what you did?"
- "Would you sign in with Google to post? What would stop you?"
- Owners: "Would you check this before walking back to the room?"
- Desk person: "Can we list your desk and hours? Can we photograph items you hold?"
**What would change the plan:**
- 2+ of 5 balk at sign-in → test posting without sign-in (claims still need it).
- Desks refuse listing → S2 becomes "safe spots" instead of desks; lean harder on "I have it".
- Day scholars/staff say they'd never use it → keep V1 hostel-and-academic-block only.
- Nobody cares about points → drop rewards to thank-yous only.

## 12. Open questions and sources
**Open:**
- Is "Wapas" available as a name/domain, and trademark-clear?
- Will desks permit listing and photographing held items?
- Permission to put posters in academic blocks?
- Is a 17-year-old's tick box acceptable to the founder's risk appetite after May 2027?
- How many academic blocks and desks are there, and which are neighbours (for matching)?
- Does push on iPhone (home-screen install) work well enough for LPU students?

**Sources:** founder's survey CSV (n=28); brand DNA files 00–06 · [KHOJ](https://khoj-in.netlify.app/) · [KHOJ report-found](https://khoj-in.netlify.app/report-found) · [iLost: register found item](https://support.ilost.co/en/articles/341077-how-to-register-a-found-item-on-ilost) · [iLost: verify owner](https://support.ilost.co/en/articles/341047-how-can-i-verify-that-i-am-the-owner-of-an-item) · [iLost: doubting](https://support.ilost.co/en/articles/341048-i-am-doubting-if-the-item-on-ilost-is-mine) · [iLost: matching](https://helpcenter.ilost.co/en/articles/340988-3-information-about-the-lost-form-matching-process) · [iLost: hidden photos](https://support.ilost.co/en/articles/341041-why-do-some-found-items-not-have-a-photo) · [Pixit](https://www.pixithq.com/) · [Collegiate Times on Crowdfind](https://www.collegiatetimes.com/news/new-crowdsourced-lost-and-found-system-helps-track-down-items/article_585d93ec-a442-11e6-b45e-0f16888af82c.html) · [Goucher Reclaim](https://www.goucher.edu/news/reclaim-app) · [BBB lost-pet scams](https://www.bbb.org/article/scams/8612-lost-pet-watch-out-for-this-text-message-scam) · [AMS Shardul DPDP](https://www.amsshardul.com/insight/enforcement-of-the-dpdp-act-and-notification-of-the-dpdp-rules/) · [BDO DPDP](https://www.bdo.in/en-gb/news/2025/digital-personal-data-protection-rules-2025-%E2%80%94-check-provisions,-implementation-plan,-penalties) · [Trilegal IT Rules](https://trilegal.com/knowledge-repository/information-technology-rules-2021/) · [LawX s.71](https://lawx.in/acts/section/6/105/1277)

## Next steps (in this order, when you're ready)
1. **Customer check** with 5 people (section 11).
2. **`design-shotgun`** on F-1, O-1, F-3 and the feed, using `05-pages.md`. Copy the brand's design file to the project root as `DESIGN.md` if none exists.
3. **`make-plan`, then `do`**, with each slice in section 9 as a phase.
4. **`qa`, then `ship`**, using each "done when" as a test.
