# 06 — Business rules

Format: **if this → then that.** `DECIDE` = founder's call (default + trade-off). `CHECK` = legal/regulatory; looked up with sources, **a professional should confirm**. This is not legal advice.

## Money
- **M1.** If anyone uses Wapas → it's free. No fees for finders, owners or desks. No in-app payments in V1.
- **M2.** If a finder asks the owner for money or a "reward" to hand an item back → that's a report reason ("scam / asking for money"); first time a warning, second time a ban. Owners may thank finders in person however they like; Wapas never asks for or handles money.
- **M3.** If a campus shop offers perks → founder gives them by hand to opted-in top returners; no cash value is shown in the app. Points have **no cash value** and can't be transferred (stated in Terms).
- **M4.** Sponsors (later) → never shown inside the post or claim flow; never paid placement for lost items.

## Rewards
- **R1.** If the owner confirms a return → finder gets **10 points** [DEFAULT]. Posting, claiming, or a return the owner doesn't confirm earns **0**.
- **R2.** Badges at 1, 5, 10 and 25 confirmed returns [DEFAULT].
- **R3.** If the same finder–owner pair returns more than 1 item to each other within 30 days → only the first earns points (blocks friends trading fake returns) [DEFAULT].
- **R4.** Monthly "Returners" list → only people who opted in; shows first name + badge + return count; never surname, course or photo.
- **R5.** If a return is later reported as fake → points removed, and repeat → ban.

## Permissions
| Who | Can see | Can change |
|---|---|---|
| Anyone, signed out | Found feed, item pages (photo, category, block, room, time, status), "Looking for" basics, desks, Returners | Nothing |
| Signed-in user | + their own posts, lost reports, claims, chats, points | Their own posts (edit/close/delete), lost reports, claims, settings, account deletion |
| Finder of an item | Hidden question **and answer**; every claim's answer; claimants' earlier lost-report descriptions (tagged "written before they saw your photo") | Approve / reject / ask one follow-up; close; change status |
| Claimant | The finder's hidden **question** only (never the answer); their own claim | Withdraw claim |
| Owner with a lost report | Matches for their report | Edit/close report; description is private to them, shown only to finders of items they claim |
| Founder / moderator | Everything incl. reports | Hide posts, ban users, edit desks, remove points |

- **P1.** Phone numbers and email addresses are never shown to other users. Chat shows first names only.
- **P2.** If a claim is approved → chat opens between finder and that claimant only.
- **P3.** If a user deletes their account → their posts, lost reports, chats and points are deleted; confirmed returns remain only as an anonymous count. (Keep logs per C2.)

## Posting
- **PO1.** A found post needs: photo, block, category, "what I did with it". Hidden detail is **required** unless status is "left at desk" or "left where found" (the desk / the spot does the check) [DEFAULT].
- **PO2.** If category is **ID card** → photo is shown only to the finder and the approved claimant; the public card shows a category icon, block, time, "name starts with [letter]" and "Photo hidden to protect the owner". The finder enters the first letter of the name instead of a hidden question; the claim asks for the full name on the card (D3).
- **PO3.** If category is phone / wallet / laptop / ID card → nudge "Best handed to [nearest security desk]", naming it. Finder may still post with "I have it".
- **PO4.** If a post's photo shows a face, ID number, or private message on a screen → moderator hides it and asks the finder to retake.
- **PO5.** "Posted in N seconds" → measured from camera open to publish on the device; first-time sign-in time excluded and labelled as such. Never rounded down or faked.

## Lost reports and matching
- **L1.** Lost report = category + 1–3 blocks + day range (max 14 days back) + optional private description.
- **L2.** Max **3 open lost reports** per user [DEFAULT].
- **L3.** A match = same category **and** (same block **or** a block in its neighbour list) **and** found time within lost window + 2 days. [DEFAULT; neighbour list kept by hand]
- **L4.** If a new found post matches lost reports → notify those owners immediately ("A bottle was found in Block 34. Is it yours?"); the finder's live hint shows how many people are looking.
- **L5.** If a new lost report matches open found posts → show them on the spot.
- **L6.** "Looking for" strip → shows category · block · day only, grouped and counted. Never the description, name, or photo.
- **L7.** Lost reports expire after **30 days** with one "still looking?" reminder at day 25 [DEFAULT].

## Claims and handover
- **C1.** A claim = answer to the finder's hidden question (+ optional note). One claim per user per item; if rejected, **one** retry.
- **C2.** If a user has **more than 3 open claims** at once, or **5 rejected claims in 30 days** → can't claim for 7 days; founder alerted (claim "shopper" check, as Crowdfind did) [DEFAULT].
- **C3.** If several people claim one item → finder sees all side by side; approving one auto-declines the rest with a polite note. If the finder can't tell → advise dropping it at the nearest desk and switching status to "at desk".
- **C4.** If the finder hasn't answered a claim in **24 hours** → reminder; at **72 hours** → second reminder + suggestion to drop it at a desk; claimant is told "the finder hasn't replied yet" [DEFAULT].
- **C4b.** If the finder still hasn't answered after **7 days** → pending claims lapse; the item is tagged "finder not responding"; claimants are told and shown the block's desks; the founder is alerted and may hide the post. (Closes the dead end found in the walk-through.)
- **C5.** If approved but not collected in **72 hours** → reminder to both; at **7 days** → approval lapses, item reopens for other claims [DEFAULT].
- **C6.** Handover tips shown in chat: meet in a public place on campus in daytime, or use a listed desk. Wapas never arranges meetings off campus.
- **C7.** If item status is "at desk" → no in-app claim; owner sees desk, hours and "bring your ID". The desk decides.

## Returns
- **RT1.** If either side taps "returned" → the other is asked to confirm.
- **RT2.** A return **counts** (public counter, points) only when the **owner** confirms.
- **RT3.** If the owner doesn't confirm within 7 days → item closes as "returned, not confirmed": no count, no points.
- **RT4.** If owner says "not returned" while finder says returned → founder emails both; the item stays open until sorted (by hand).

## Expiry
- **E1.** Found posts show in the **recent feed for 7 days**. Day 7: finder asked "Still have it?" → keep / I dropped it at [desk] / close. Open posts stay in search and matching, tagged "posted N days ago, may have moved". Day 30: one more nudge to drop it at a desk. Day 60: auto-closed as "unclaimed" and removed from search (D4).
- **E2.** "Left where found" posts expire after **3 days** (item has likely moved) [DEFAULT].
- **E3.** Desk-seeded posts (by hand) → founder closes them after 14 days or when the desk says it's gone.

## Abuse
- **A1.** Report reasons: fake post · personal data in photo · abusive · scam/asking for money · other. Each report emails the founder.
- **A2.** If a post gets 3 reports → auto-hidden until the founder reviews [DEFAULT].
- **A3.** Block → the blocked person can't message you or claim your items; existing chat closes.
- **A4.** Bans: one per account; repeat sign-ups from the same email are blocked. No registration-number checks (see "Never").
- **A5.** If someone reports a theft → "Wapas is for lost items. Please report theft to campus security or the police." No theft posts.
- **A6.** If a post or message is sexual, threatening or impersonates someone → hide immediately; aim to remove within 24 hours (see C3 below).

## Sign-in and age
- **S1.** Sign-in = Google one-tap or email code. Needed only to post, claim, save a lost report or chat.
- **S2.** Age: tick box at first sign-in (D1). Under-18 accounts get exactly the same features in V1. Revisit before 14 May 2027.
- **N1.** Every alert lands in the in-app inbox. If push is on → push now. If push is off, or the push is unread after ~30 min → email. Users can turn email off in Settings, but not the inbox (D2).

---

## DECIDE (founder's call) — decided 3 Nov 2026
| # | Question | Decision | Trade-off / risk |
|---|---|---|---|
| D1 | Minimum age | **Prakhar: allow under-18s with a tick box** at sign-in: "I'm 18 or older, or my parent/guardian is okay with me using Wapas." | ⚠️ Lawful today because DPDP consent duties aren't in force yet, but a tick box is very unlikely to count as *verifiable* parental consent once they apply on **14 May 2027**. **Deadline:** before May 2027, build verifiable consent or restrict to 18+. Collect the minimum from everyone (name, email, nothing else). |
| D2 | Notifications | **Layered (Claude's call, Prakhar asked):** in-app inbox always → web push (primary) → email if push is off or the alert is unread after ~30 min. **WhatsApp alerts: Later.** | WhatsApp Business messages are paid per message and need Meta approval [JUDGMENT; prices not looked up]. Share-to-WhatsApp covers groups for free. Build WhatsApp when push + email miss most users. |
| D3 | ID card photos | **Hidden publicly. Public card: "ID card · Block 34 · today · name starts with P". Claim = type the name on the card; finder checks against the card; face check at handover.** Owners with an ID lost report are notified. | Protects personal data and blocks fake claims, while the card itself becomes the proof. Owner can't eyeball the photo, but the initial + block is enough. |
| D4 | Expiry | **Prakhar: unclosed posts leave the recent feed but stay searchable.** Recent feed = last 7 days. Older open posts appear in block/category search and matching, tagged "posted N days ago, may have moved". Day-7 nudge to finder (keep / drop at desk / close). Auto-close at **60 days** [DEFAULT]. Claim reminders 24h/72h; 7 days to collect. | Owners who search late still find items; the home feed stays fresh; the 60-day close keeps personal data from sitting forever (DPDP "erase when purpose is served"). |

## CHECK (look-ups with sources; a professional should confirm)
- **C1. India's data protection law (DPDP Act 2023 + DPDP Rules 2025).** Rules notified 14 Nov 2025; notice and consent, security safeguards, breach reporting, user rights and **verifiable parental consent for children's data** apply from **14 May 2027**; all data fiduciaries must keep personal data, traffic data and processing logs for at least one year. [RESEARCH: [AMS Shardul, Nov 2025](https://www.amsshardul.com/insight/enforcement-of-the-dpdp-act-and-notification-of-the-dpdp-rules/); [BDO India](https://www.bdo.in/en-gb/news/2025/digital-personal-data-protection-rules-2025-%E2%80%94-check-provisions,-implementation-plan,-penalties)] The Act defines a child as under 18 [ASSUMED from the Act's text; confirm]. **Implication:** build notice, consent, deletion and breach handling now so V1 is ready before May 2027; D1 decides whether children's-data rules apply.
- **C2. Intermediary rules (IT Rules 2021).** As a platform hosting user posts, Wapas is likely an intermediary: publish terms, privacy policy and user agreement; name a grievance officer with contact details; acknowledge complaints within 24 hours and resolve within 15 days; remove intimate or impersonation content within 24 hours of a complaint; act on government/court orders within 36 hours. [RESEARCH: [Trilegal](https://trilegal.com/knowledge-repository/information-technology-rules-2021/)] Founder can be the grievance officer. Later amendments may have changed timelines; confirm.
- **C3. Finder's legal duty.** Indian Contract Act s.71: a person who finds goods belonging to another and takes them into custody "is subject to the same responsibility as a bailee". [RESEARCH: [LawX](https://lawx.in/acts/section/6/105/1277)] **Implication:** Safety/Terms should say finders must take reasonable care and return items only to the owner or a desk; Wapas never takes custody. Confirm what this means for a platform.
- **C4. Using "LPU" in the product.** Describing the campus ("for students at LPU") may be fine; using the logo, colours or "official" is out by brand rule. Whether the university's name in the product name, domain or posters needs permission → **not checked; ask a lawyer or the university** before printing posters inside buildings. Putting posters on notice boards may also need permission from block staff. [JUDGMENT]
- **C5. Photos of people.** Photos may accidentally capture faces or screens. PO4 handles it; covered by C1 once in force.
