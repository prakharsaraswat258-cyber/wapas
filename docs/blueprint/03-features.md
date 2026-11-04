# 03 — Features

Reasons: `FEAR` (customer fear from research) · `PROMISE` (brand promise) · `TABLE STAKES` (category expects it) · `OPERATIONS` (can't run without it). Sizes are `[JUDGMENT]`. Status: all **missing** (no code yet).

## Signature features (make "returning it takes a minute" visible)
- **★ S1 — The one-minute found post.** Camera opens first. Then block chips, category chips, one hidden detail, and "what did you do with it?". Ends with an honest "Posted in 41 seconds. Thank you, Aman." The timer is real, measured on the device. It makes the promise visible and is the thing a finder would tell a friend about.
- **★ S2 — "Where to hand it in", block by block.** Every block shows its nearest checked desk, hours and the date the founder last checked it. Posters in each block carry a QR that opens the post form with that block already picked. No rival can name LPU blocks and desks.

## Features by journey stage

### Discovery
| ID | Feature | Reason | Size |
|---|---|---|---|
| F1 | Block posters with QR that prefill the block | PROMISE 1 (fewer taps) · OPERATIONS (awareness is rivals' #1 problem) | S (code) + by-hand printing |
| F2 | Public home = the found feed, with a one-line "what this is" and the independence note | PROMISE 6 · FEAR 2 (owner lands on items, not marketing) | S |
| F3 | Shareable item link with photo preview for WhatsApp groups | FEAR 2 (WhatsApp is where students already are) | S |

### Finder posts (S1)
| ID | Feature | Reason | Size |
|---|---|---|---|
| F4 | Photo capture from camera, compressed on the phone | TABLE STAKES | M |
| F5 | Block chips (+ optional room/spot text) | PROMISE 1 · FEAR 1 | S |
| F6 | Category chips from the survey: bottle, earphones, umbrella/clothing, phone, ID card, wallet/keys, bag, other | TABLE STAKES | S |
| F7 | One hidden detail (question + answer), visible only to the finder | PROMISE 4 · FEAR 4 · TABLE STAKES (iLost) | S |
| F8 | "What did you do with it?": I have it / I left it at [desk] / I left it where I found it | FEAR 1 · PROMISE 2 | S |
| F9 | Sign-in at the moment it's needed (after the photo, before publishing; never to browse) | OPERATIONS (accountability for chat and claims) | M |
| F10 | Real "Posted in N seconds" + thank you by first name | PROMISE 1 (signature) | S |
| F11 | Valuable-item nudge: phone, wallet, ID, laptop → "best handed to [nearest security desk]" | FEAR 4 (finder not blamed) · OPERATIONS | S |
| F12 | ID-card warning: cover name, photo and number before the photo | OPERATIONS (personal data) | S |
| F31 | Edit / delete / close your own post | TABLE STAKES | S |

### Owner searches
| ID | Feature | Reason | Size |
|---|---|---|---|
| F13 | Found feed, newest first, filter by block and category | TABLE STAKES · FEAR 2 | M |
| F14 | Item page: photo, block, time ago, where it is now | TABLE STAKES | S |
| F15 | Free-text search | TABLE STAKES (weak at low volume) | S |
| F16 | Block alert: "tell me if a [bottle] turns up in [Block 34]" | FEAR 2 (no dead end when the feed is empty) | M |
| F17 | Public "lost" posts | TABLE STAKES (KHOJ) | M |
| F18 | Automatic matching (AI or rules) | TABLE STAKES at KHOJ/Pixit | L |

### Claim and handover
| ID | Feature | Reason | Size |
|---|---|---|---|
| F19 | "This is mine": answer the hidden question to claim | PROMISE 4 · FEAR 5 | M |
| F20 | Finder reviews claims, side by side if several; approve / reject / ask one follow-up | PROMISE 4 · FEAR 4, 5 | M |
| F21 | Private chat that opens only after approval; no phone numbers shown | PROMISE 3 | M–L |
| F22 | Handover tips: public place, daytime, or use the desk | FEAR 4 | S |
| F23 | Both mark "returned"; owner sends a thank-you | PROMISE 5 · OPERATIONS (only way to count real returns) | S |
| F24 | Public count of confirmed returns only | PROMISE 5 | S |
| F25 | Notifications: claim received, claim decided, new message, alert match, nudges | OPERATIONS | M |

### Failure paths
| ID | Feature | Reason | Size |
|---|---|---|---|
| F26 | Post expiry with a nudge ("Still have it? Drop it at [desk] / keep 7 more days / close") | OPERATIONS · FEAR 2 (no stale feed) | S |
| F27 | Claim time limits: finder reminded if no answer; claim reopens if owner no-shows | OPERATIONS · FEAR 2 | M |
| F28 | Report a post / report or block a user | OPERATIONS | S |
| F29 | Desk directory page (S2) | PROMISE 2 · FEAR 1 | S |
| F30 | "This is for lost items. Theft? Go to security" note on claim and post pages | OPERATIONS (brand gives up theft cases) | S |

### Running the business
| ID | Feature | Reason | Size |
|---|---|---|---|
| F32 | Moderation: hide post, ban user, view reports | OPERATIONS | M |
| F33 | Edit desk list | OPERATIONS | S |
| F34 | Weekly numbers (posts, claims, returns) | OPERATIONS | S |
| F35 | Desk staff accounts to post items held at desks | FEAR 2 (desk visibility, weak evidence) | L |
| F36 | Seed the feed with items held at desks (founder photographs with desk permission) | FEAR 2 · OPERATIONS (cold start) | — (by hand) |
| F37 | Hindi / Punjabi interface | none yet (survey answered in English) | M |
| F38 | Installable web app (add to home screen) | OPERATIONS (notifications on phones) | S |
| F39 | Native Android / iOS app | none yet | L |
| F40 | Finder points, rewards, leaderboard | Reclaim does it; no evidence LPU finders want it | M |
| F41 | Photo blur tool for ID cards | OPERATIONS | M |

## Added after Step 5 decisions
| ID | Feature | Reason | Size |
|---|---|---|---|
| F16+F17 (revised) | **Lost report**: owner searches first; no match → one tap saves item type, block(s), day, plus a **private** description | FEAR 2 · PROMISE 4 (details stay secret, so they work as proof) | M |
| F42 | **"Looking for" strip**: public, basics only (type · block · day, count) | FEAR 3 (finder knows someone is looking) | S |
| F18 (rules) | **Two-way matching**: same type, same or nearby block, found within the lost window; notifies owner on new found post and shows found items on new lost report | FEAR 2 | M |
| F43 | **"Written before they saw your photo"**: a claimant's earlier lost description shown to the finder during review | PROMISE 4 · FEAR 5 | S |
| F40 (revised) | **Rewards**: points and badges on owner-confirmed returns only; opt-in monthly "Returners" list | Prakhar's decision; supports bystander-effect fix (thank by name) | M |

## Rejected for having no reason (or a reason against)
- **Paid boosts for owners** (Reclaim's Unicoins): breaks "free for the person who lost it" and is pay-to-surface.
- **Theft / police reporting:** brand gives up theft cases.
- **Staff inventory tools** (Pixit): brand gives up staff tools.
- **LPU login / UMS integration / registration number as ID:** implies affiliation; collecting registration numbers adds personal-data risk with no user benefit.
- **Public finder phone numbers:** breaks promise 3.
- **Other campuses:** brand gives up anywhere outside LPU for now.
