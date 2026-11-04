# 04 — Version 1 scope

**Status: approved by Prakhar, 3 Nov 2026.** Decisions:
- 11 build features approved, including the one over the limit.
- Seed the feed with desk items by hand: **yes**.
- Lost posts: Prakhar asked for a lost feed, automatic matching and a way to "search before posting", and left the design to Claude. **Decision [JUDGMENT, backed by research below]:** private lost reports + a public "Looking for" strip with basics only + rule-based two-way matching. This **replaces block alerts** as #11 and makes it L-sized.
- Rewards: **yes, in V1.** Points and badges for owner-confirmed returns only, an opt-in monthly "Returners" list, perks by hand.

### Why lost details stay private
- Public descriptions let someone claim a found item by copying the owner's details. iLost hides some photos "to prevent fraudulent claims". [RESEARCH: [iLost](https://support.ilost.co/en/articles/341041-why-do-some-found-items-not-have-a-photo)]
- Scammers mine public lost posts and ask owners for money; BBB advises leaving out unique details so you can verify a finder. [RESEARCH: [BBB](https://www.bbb.org/article/scams/8612-lost-pet-watch-out-for-this-text-message-scam)]
- Finders shouldn't have to browse anything: the promise is "a minute". [JUDGMENT]
- Matching at iLost is manual by staff [RESEARCH: [iLost matching](https://helpcenter.ilost.co/en/articles/340988-3-information-about-the-lost-form-matching-process)]. On one campus with named blocks, simple rules can do it automatically. [JUDGMENT]

## Version 1, build (11)
| # | Feature (IDs) | Reason it can't wait |
|---|---|---|
| 1 | ★ **One-minute found post** (F4–F8, F10–F12, F31) | The brand promise. Without it there's no finder side. |
| 2 | ★ **Block & desk directory + QR prefill** (F29, F1 code) | Solves the #1 finder fear ("don't know where", 12/28). Signature. |
| 3 | **Found feed + item page + share link** (F2, F13, F14, F3) | Owners can't find anything without it. Share link reaches WhatsApp groups. |
| 4 | **Sign-in only when needed** (F9) | Claims and chat need a real account. Browsing never does. |
| 5 | **Claim with hidden detail + finder review** (F19, F20, F22, F30) | Promise 4: finder isn't the suspect; handles multiple claims. |
| 6 | **Private chat after approval** (F21) | Promise 3: no phone numbers. Kept simple (no typing indicators, no media). |
| 7 | **Mark returned + thank-you + real return count + finder rewards** (F23, F24, F40) | Promise 5 and the only honest way to measure success. Points and badges only on owner-confirmed returns (Prakhar's call), so posting alone earns nothing and fake posts don't pay. |
| 8 | **Notifications + installable web app** (F25, F38) | Without them, claims sit unseen; the whole loop stalls. |
| 9 | **Expiry and time limits** (F26, F27) | Keeps the feed fresh; no claim waits forever. |
| 10 | **Report / block** (F28) | Minimum safety for a peer-to-peer app with chat. |
| 11 | **Lost reports + two-way matching** (F16, F17 private, F18 rules-only) | *Over the 10 limit, approved:* the owner's top fear is High confidence (12/25 never recovered) and the feed will often be empty at launch. Owner searches first; no match → private lost report; public "Looking for" strip shows only item type · block · day; rules match same type + same/nearby block + time window and notify both sides. Size L. |

## Version 1, by hand
| Feature | How | Why not build |
|---|---|---|
| Posters in academic blocks (F1 print) | Print A4 posters with block QR, put up in the 5 busiest blocks; replace monthly | Awareness was rivals' #1 problem; no code fixes it |
| Desk list research & upkeep (F33) | Visit each desk, ask permission to list it, note hours; re-check monthly; edit the list directly in the database | Fewer than ~30 rows; changes monthly |
| Seed the feed with desk items (F36) | With a desk's permission, photograph what it holds and post it as "At [desk]" (no hidden details shown; desk does its own check) | Fixes the empty feed on day one and tests the desk-visibility idea |
| Moderation (F32) | Check new posts daily; hide or ban by editing the database; reply to reports by email | Low volume at launch |
| Weekly numbers (F34) | One saved database query, run every Monday | One person reads it |
| Disputes | Founder emails both sides; the item goes to a desk if unresolved | Rare; needs judgment |
| ID-card privacy (F41) | Warning before photo + founder checks every ID-card post the same day | Blur tool not worth building until it's needed |
| Reward perks | Founder asks campus shops (canteen, stationery) for a small monthly perk; gives it to opted-in top returners | No partner yet; may never need code |

## Later (with the event that justifies building)
| Feature | Build when |
|---|---|
| Photo/description AI matching (F18 full) | Rule matches produce too many false matches (e.g. finders say "not it" to over half of suggestions) |
| "Show only to matching owners" (unlisted found posts) | Finders ask for privacy, or a valuable item is shopped |
| Free-text search (F15) | More than ~100 open posts at once |
| WhatsApp alerts | Push + email miss most users (e.g. under half of claims get a reply within 24h) |
| Verifiable parental consent (or 18+ limit) | **Hard deadline: before 14 May 2027** (DPDP, see 06-rules D1) |
| Admin screens (F32 built) | Over ~20 reports a week, or a second moderator joins |
| Photo blur tool (F41) | More than 2 unblurred ID cards a month slip through |
| Desk staff accounts (F35) | A desk asks to post items itself |
| Hindi / Punjabi (F37) | Customer check or feedback shows English is a barrier |
| Native app (F39) | Notifications on the web app prove unreliable for most users |
| Perks redeemed inside the app | A campus shop agrees to regular perks and by-hand handling takes over ~1 hour a month |

## Never
| Feature | Why |
|---|---|
| Paid boosts for owners | Breaks "free for the person who lost it"; pay-to-surface is a dark pattern |
| Theft or police reports | The brand gives up theft cases; send to security/police |
| Staff inventory tools | The brand gives up staff tools (Pixit owns that) |
| LPU login, logo, colours, "official" wording | Must never imply LPU approval |
| Asking for registration numbers | Personal-data risk with no user benefit |
| Public phone numbers | Breaks promise 3 |
| Public lost descriptions or photos | Hands fake claimants and scammers the owner's proof (see research above) |
| Points for posting (not for returns) | Pays for fake posts |
| Inflated or "estimated" return counters | Breaks promise 5 |
| Other campuses | Out of scope until LPU works |
