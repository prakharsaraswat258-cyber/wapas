# Phase 08: Nobody misses a claim: phone alerts within a minute, and an email if those are off or missed

## Goal
Without alerts, claims sit unseen and the whole loop stalls. Every alert already lands in the inbox (phase 05); this phase adds web push as the main channel and email as the fallback, and makes Wapas installable on the home screen so push works on phones.

## Before you start (the founder does these; ask if any is missing)
- Phases 01–07 are `done`.
- VAPID keys generated with `npx web-push generate-vapid-keys` and put in `.env.local` as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, plus `VAPID_SUBJECT` (`mailto:` + the founder's contact email).
- The Wapas Gmail account's SMTP details are in `.env.local` (`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER`, `SMTP_PASS` = App Password, `EMAIL_FROM=Wapas <the-gmail-address>`). `FOUNDER_EMAIL` and `CRON_SECRET` (a long random string) are set.

## Build
- Install `web-push@3.6.7` and `nodemailer` (+ `@types/nodemailer`), exact current versions. Server-only modules.
- **`lib/email.ts`**: one function `sendEmail({ to, subject, html, text })` behind a small driver interface. V1 driver `smtp` uses nodemailer with the `SMTP_*` env vars (Gmail, decided 3 Nov 2026: free to start). A `test` driver records emails in memory for e2e. Leave a clear spot for an HTTP-API driver (e.g. Resend) because SMTP doesn't work on Cloudflare Workers and a domain may come later. Nothing else in the app imports nodemailer.
- Watch the daily cap: Gmail limits how many emails one account sends per day, so the digest (one email per user per tick) matters. If a send fails with a quota error, log it and stop emailing until the next day; the inbox and push still work.
- **Installable app:** `app/manifest.ts` (name "Wapas", short_name "Wapas", `start_url: '/'`, `display: 'standalone'`, `background_color` paper `#F7F6F1`, `theme_color` teal `#0F5E54`, icons 192 and 512 incl. a maskable one made from the tag icon). Follow the Next.js PWA guide.
- **Service worker** (one file; pick the guide's approach and keep the security headers consistent with its path): handles `push` (show title, body, icon; tag per notification type so repeats collapse) and `notificationclick` (focus an open Wapas tab or open the notification's `link`). No offline caching in V1.
- **Push subscriptions:** `push_subscriptions` table (see Data). Server actions `subscribeUser(sub)` / `unsubscribeUser()` as in the guide, storing per user and device; sets `profiles.push_on`.
- **One notify module** `lib/notify.ts` (server-only) used by every server action that creates a notification (claims, decisions, follow-ups, messages, returns, disputes): inserts the `notifications` row (if the DB function didn't already), then, if the user has `push_on` and subscriptions, sends web push **immediately** with `webpush.sendNotification(subscription, JSON.stringify({ title, body, url }))` and sets `pushed_at`. Expired subscriptions (HTTP 404/410) are deleted. Never put the hidden answer, lost description or message text in a push body; use "New message from Aman".
- **Email fallback** via a scheduled endpoint `POST /api/cron/tick` (protected: requires header `Authorization: Bearer ${CRON_SECRET}`; returns 401 otherwise). Each run: for users with `email_on`, collect unread notifications where (push is off, or `pushed_at` is more than 30 minutes ago) and `emailed_at` is null; send **one digest email per user** (to save the daily email limit) with each alert and a link; set `emailed_at`. Founder notifications (disputes, claim-limit hits) always email `FOUNDER_EMAIL`.
  - The tick logic lives in a pure function `runTick(now, deps)` so tests can pass any time; the route only wires it up.
  - **Schedule:** Vercel's free (Hobby) plan only allows daily cron jobs, so the schedule is **Supabase Cron** (pg_cron + pg_net) calling the deployed URL every 5 minutes, with the URL and `CRON_SECRET` stored in Supabase Vault. Write the SQL now in `supabase/cron/schedule-tick.sql` (not a migration, because it needs the production URL) and apply it in phase 13. In development, run the tick by hand: `npm run tick` (a script that POSTs to localhost with the secret).
- **Prompts at the right moment:**
  - F-2 Posted: one-tap "Turn on alerts so you see claims" (asks the browser permission only after this tap).
  - Inbox banner when push is off: "Turn on alerts so you don't miss a claim".
  - iPhone Safari (not installed): instead of the push button, show "On iPhone: tap Share, then 'Add to Home Screen', then open Wapas from there to get alerts." Android: offer install via `beforeinstallprompt` where available, otherwise the browser menu hint.
- **Settings** `/me/settings`: Alerts on this phone (push on/off), Email me if I miss an alert (on/off). The inbox can't be turned off.
- Test locally with `npm run dev:https` (push needs HTTPS).

## Screens
- **F-2 Posted:** adds the alerts prompt (see above).
- **B-6 Inbox:** adds the banner.
- **B-4 Settings:** adds the two toggles.
- Edge cases: permission denied → hide the prompt, show "Alerts are blocked in your browser settings" in Settings; push send fails → email path picks it up after 30 min; user signed in on two phones → both get the push; email bounces → nothing else (no retries loop).

## Rules
- N1 / D2: Every alert lands in the in-app inbox. If push is on → push now. If push is off, or the push is unread after ~30 min → email. Users can turn email off in Settings, but not the inbox.
- WhatsApp alerts are **Later** (not in V1). The share-to-WhatsApp link stays.
- Push and email bodies never contain the hidden answer, a lost-report description or message text.
- P1: emails are never shown to other users (alerts go to the user's own address only).
- Privacy: no third-party tracking or analytics scripts in the app.

## Data
| Table | Columns | Access |
|---|---|---|
| `push_subscriptions` | `id`, `user_id`, `endpoint` unique, `p256dh`, `auth`, `user_agent`, `created_at` | User selects/deletes own rows; inserted by server action. |
| `notifications` | uses `pushed_at`, `emailed_at` | |
| `profiles` | uses `push_on`, `email_on` | |

## Skills to use
- `supabase`: when writing the Supabase Cron + pg_net + Vault SQL for the tick.
- `frontend-design`: for the alerts prompt and the iPhone "Add to Home Screen" hint.

## Docs to follow
- Next.js PWA guide (manifest, service worker, web-push server actions, iOS 16.4+ home-screen requirement, security headers): https://nextjs.org/docs/app/guides/progressive-web-apps
- web-push: https://github.com/web-push-libs/web-push#readme
- Nodemailer SMTP: https://nodemailer.com/smtp/ (and Gmail App Passwords: https://support.google.com/accounts/answer/185833)
- Supabase Cron + pg_net + Vault: https://supabase.com/docs/guides/cron/quickstart and https://supabase.com/docs/guides/functions/schedule-functions
- Vercel cron limits (why not Vercel cron): https://vercel.com/docs/cron-jobs/usage-and-pricing

## Not in this phase
- Match alerts for lost reports (phase 09), reminders and lapses (phase 10), report emails (phase 11), WhatsApp alerts, native app.

## Done when
- [ ] `npm run check` passes, including unit tests for `runTick`: email is sent for an alert unread after 31 minutes with push on, not after 29; sent immediately-on-next-tick when push is off; never twice; one digest per user; nothing when `email_on` is false.
- [ ] `npm run e2e -- tests/phase-08-alerts.spec.ts` passes: `/manifest.webmanifest` is valid and linked; `POST /api/cron/tick` without the secret returns 401; with push off, a claim followed by a tick (test mode uses the `test` email driver) records `emailed_at` and the email links to `/me/found/[id]`.
- [ ] By hand on an Android phone over `npm run dev:https` (or a preview deploy): install Wapas, turn on alerts, close the app, claim the item from another account, and see the push within a minute; tapping it opens F-3. Turn push off and get the email instead after a tick.
