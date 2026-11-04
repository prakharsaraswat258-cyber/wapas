# Phase 04: A finder can post a found item in under a minute, straight from a poster QR

## Goal
This is the brand promise made visible (signature feature S1, moment of truth #1): camera first, a few taps, then an honest "Posted in 41 seconds. Thank you, Aman." If posting takes over a minute or hits a sign-up wall first, the brand breaks here.

## Before you start
- Phases 01–03 are `done` (feed, desks, sign-in sheet with draft-keeping, `profiles.first_name`).

## Build
- Migration `found_post_secrets_and_posting`:
  - `found_posts.hidden_question` text null (not in `public_found_posts`; signed-in claimants get it through a function in phase 05) and `found_post_secrets` table (`found_post_id` pk → found_posts on delete cascade, `answer` text not null). RLS on `found_post_secrets`: only the post's finder can select; nobody can select via anon. Insert only alongside the post by its finder.
  - Insert policy on `found_posts`: authenticated users insert rows where `finder_id = auth.uid()`, `seeded_by_founder = false`, `is_sample = false`, `status in ('with_finder','at_desk','left_in_place')`. Update/delete policies: finder only, on their own posts, with both `using` and `with check`; a finder can only move status between `with_finder`, `at_desk`, `left_in_place` and `unclaimed_closed` (close).
  - Storage: bucket `found-photos` gets an insert policy for authenticated users writing under `{auth.uid()}/...`; new **private** bucket `found-photos-private` for ID-card photos (no public read; finder can read their own; approved claimant access comes in phase 05).
  - A database function or server action that creates the post and its secret in one transaction (so a post never exists without its answer when one is required).
- **F-1 Post found item** `/found/new` (accepts `?block={slug}` from poster QRs):
  - **Step 1 Photo:** an in-page camera viewfinder starts as soon as the page loads (`navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })`) with a big shutter button, plus "Use gallery" and "Retake". If the camera is denied or unsupported, fall back to a large button using `<input type="file" accept="image/*" capture="environment">`, and a gallery picker.
  - **Category ID card is special:** if the finder taps "It's an ID card" (a small link under the shutter) or picks ID card later, show before (re)taking the photo: "Cover the name, photo and number first. Only the owner will see this photo."
  - Photo processing on the phone: draw to a canvas, resize to max 1600 px on the long edge, re-encode as JPEG (quality ~0.8), which removes EXIF/GPS metadata. Target under 400 KB. Also make a 480 px thumbnail the same way. Upload both processed blobs (`{uid}/{postId}.jpg` and `{uid}/{postId}-thumb.jpg`), never the original file. Supabase image transformations are not on the free plan, so all resizing happens on the phone.
  - **Step 2 Details (one screen):** block chips (pre-picked from `?block=`; then the user's recent blocks first, saved in `localStorage` with try/catch) · optional "Room or spot" text · category chips · hidden detail: "Ask the owner something only they'd know" + "Their answer should be" with 2–3 tappable suggestions from `categories.question_suggestions` · "What did you do with it?": **I have it** / **Left at [nearest desk for this block]** (hidden if the block has no listed desk) / **Left it where I found it**.
  - Valuable nudge (rule PO3): if the category `is_valuable` → a teal info box "Best handed to [nearest security desk for this block], [hours]." The finder can still post with "I have it".
  - ID card (rule PO2): instead of the hidden question, ask "First letter of the name on the card" (single letter A–Z). Photo goes to the private bucket.
  - Theft note (rule A5) in small text at the bottom of step 2.
  - Main action: **Post** (lime). Disabled until required fields are filled (rule PO1).
  - First-time line under the title: "Takes about a minute."
  - **Signed out:** tapping Post opens the phase-03 sign-in sheet; the draft (including the processed photo blob, kept in memory or IndexedDB with try/catch) survives, and publishing continues automatically after sign-in.
  - **Timer (rule PO5):** starts when step 1 is shown (camera ready or fallback shown), pauses while the sign-in sheet is open, stops when the server confirms the post. Store `seconds_to_post` (whole seconds, rounded **up**). Never fake, round down, or cap it.
  - Offline / upload failure: keep the draft, show "No connection. We'll keep your post here. Try again." with a retry button.
- **F-2 Posted** (success state on the same route): "Posted in **N seconds**. Thank you, [first name]." If sign-in happened during this post, add a small line: "Timer doesn't count signing in." Then "We'll tell you when someone claims it." · Share to WhatsApp · Done (to the item page). If status is "left at desk", say "The owner will be sent to [desk]." instead of the claim line.
- **Bottom bar centre button** "＋ I found something" now opens `/found/new`. Empty states' "Post it in a minute" links work.
- **Me, minimal** `/me` with the "Found by me" list: each post with status; open one to **edit** (room/spot, status between with_finder / at_desk / left_in_place), **close** ("I gave it back another way" / "No longer have it") or **delete** (F31). Hidden question and answer are visible here to the finder only.
- Item page: for `with_finder` posts the "This is mine" button stays disabled ("Claiming opens soon") until phase 05.

## Screens
**F-1 Post found item** `/found/new`
- Who / job: finder with the item in hand; get it posted and get back to class.
- In: poster QR (`/found/new?block=block-34`), bottom bar button, "Post it" on an empty block. Out: sign-in sheet (if needed) → F-2.
- Edge cases (all required): camera permission denied → gallery/file input; no network → keep draft, retry; photo too big → compress; category phone/wallet/ID/laptop → valuable nudge naming the nearest security desk; category ID card → "cover name, photo and number first" before the camera, initial instead of hidden question; block has no listed desk → "Left at desk" option hidden; unknown `?block=` slug → no block pre-picked, no error; signed out → sign-in sheet, draft kept; first-time user → "Takes about a minute."

**F-2 Posted** (success state)
- Who / job: finder feels thanked and knows what happens next.
- Shows: timer line, thank-you by first name, next step, Share to WhatsApp, Done.

**Me → Found by me** `/me`
- Who / job: finder managing their posts. Empty → "Nothing here yet. Found something? Post it in a minute."

## Rules
- PO1: A found post needs: photo, block, category, "what I did with it". Hidden detail (question + answer) is **required** unless status is "left at desk" or "left where found".
- PO2: If category is ID card → photo is shown only to the finder (and later the approved claimant); the public card shows a category icon, block, time, "name starts with [letter]" and "Photo hidden to protect the owner". The finder enters the first letter of the name instead of a hidden question; the claim (phase 05) asks for the full name on the card.
- PO3: If category is phone / wallet / laptop / ID card → nudge "Best handed to [nearest security desk]", naming it. Finder may still post with "I have it".
- PO5: "Posted in N seconds" is measured from camera open to publish on the device; first-time sign-in time excluded and labelled as such. Never rounded down or faked.
- S1: Sign-in is needed only to post, claim, save a lost report or chat. Never to browse.
- Permissions: the finder of an item can see its hidden question **and answer**; nobody else can read the answer, ever, through any API.
- R1 (for later phases, don't break it): posting earns **0 points**. Do not add any reward for posting.
- Privacy: strip EXIF/GPS on the phone before upload; never store the original photo.
- A5: theft note on the post page; no theft posts.

## Data
| Table | Change |
|---|---|
| `found_posts` | uses existing columns (`photo_path`, `thumb_path`); adds `hidden_question` text null. `status` set from "what did you do with it" (with_finder / at_desk + `desk_id` / left_in_place). `seconds_to_post` set from the timer. `closes_at` = created + 60 days (rule E1; the jobs arrive in phase 10). For `left_in_place`, `closes_at` = created + 3 days (rule E2). `id_initial` for ID cards. `photo_is_private = true` for ID cards. |
| `found_post_secrets` | new: `found_post_id`, `answer`. Finder-only read. |
| Storage | `found-photos` (public read, owner-folder write), `found-photos-private` (no public read). |

## Skills to use
- `design-shotgun`: once, before building F-1 and F-2, to explore 3 directions for the camera step and the details screen (chips, hidden detail, big lime Post). If unavailable, use `frontend-design`.
- `frontend-design`: when building F-1 / F-2 so the screen feels quick and warm, not like a form.
- `supabase`: before writing the insert policies, the transaction function and the storage policies.

## Docs to follow
- MDN `getUserMedia`: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia and `HTMLCanvasElement.toBlob`: https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob
- HTML `capture` attribute: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/capture
- Supabase Storage uploads: https://supabase.com/docs/guides/storage/uploads/standard-uploads and access control: https://supabase.com/docs/guides/storage/security/access-control
- Next.js Server Actions / forms: https://nextjs.org/docs/app/getting-started/updating-data
- Playwright fake camera: launch Chromium with `--use-fake-ui-for-media-stream` and `--use-fake-device-for-media-stream` (https://playwright.dev/docs/api/class-browsertype#browser-type-launch-option-args)

## Not in this phase
- Claims and the "This is mine" flow, chat, push prompt on F-2, live hint "2 people are looking" and "We've told 2 people" (phase 09), expiry nudges (phase 10), report/block (phase 11), points.

## Done when
- [ ] `npm run check` passes, including a unit test for the timer (pauses during sign-in, rounds up) and for "which fields are required" (rule PO1).
- [ ] `npm run e2e -- tests/phase-04-post.spec.ts` passes at a Pixel 7 viewport with a fake camera:
  - a signed-out first-time finder opens `/found/new?block=block-34`, sees Block 34 pre-picked, takes the photo, fills details, signs in through the sheet with the email-code test account, and the post publishes with the draft intact;
  - a signed-in returning finder posts a water bottle and the F-2 screen shows a number under 60 and matches `seconds_to_post` in the database;
  - an ID-card post shows publicly with no photo, "name starts with P" and "Photo hidden to protect the owner", and the photo URL is not publicly readable.
- [ ] A test uploads `tests/fixtures/gps-tagged.jpg` through the real pipeline, downloads the stored object and asserts it has no EXIF/GPS data (use `exifr` in the test).
- [ ] An RLS test proves a different signed-in user and the anon role cannot read `found_post_secrets`.
- [ ] By hand on an Android phone: scan a printed test QR for `/found/new?block=block-34`, post a real bottle, and see "Posted in N seconds" under 60.
