# Phase 03: A person can sign in with one tap (Google) or an email code, only at the moment it's needed

## Goal
Claims and chat need accountable accounts, but a sign-up wall before value would break "returning it takes a minute". This phase builds a reusable sign-in **sheet** that appears only when someone posts, claims, saves a lost report or chats, keeps whatever they were doing, and never asks for more than a first name and an age tick.

## Before you start (the founder does these; ask if any is missing)
- Phase 02 is `done`.
- **Google sign-in:** a Google Cloud OAuth client (Web) with the Supabase callback URL as an authorised redirect URI, and the client ID/secret entered in Supabase → Authentication → Providers → Google.
- **Email codes:** custom SMTP set in Supabase → Authentication → SMTP (Supabase's built-in email only sends to project team members, 2 per hour, so real students can't receive codes without it). Decision (3 Nov 2026): **free Gmail SMTP from a separate Wapas Gmail account**: turn on 2-Step Verification on that account, create an App Password, then in Supabase set host `smtp.gmail.com`, port `465`, username = the Gmail address, password = the App Password, sender name "Wapas". Gmail has a daily sending cap; check Google's current limit and set Supabase's email rate limit below it. Edit the **Magic Link** email template so it sends the 6-digit code `{{ .Token }}` instead of a link. Subject: "Your Wapas code". Body: "Your code is {{ .Token }}. It works for 1 hour. If you didn't ask for this, ignore this email."
- Redirect allow list in Supabase → Authentication → URL configuration includes `http://localhost:3000/auth/callback` (and the production URL later, in phase 13).

## Build
- Migration `profiles_sign_in`: add to `profiles`: `first_name` (required, 1–30 chars), `age_ok_at` timestamptz null, `status` (active / banned) default active, `push_on` bool default false, `email_on` bool default true, `on_returners_list` bool default false, `points` int default 0. A trigger creates the `profiles` row on new `auth.users` insert, taking the first name from Google's `given_name` (or the first word of `full_name`) when present. RLS: a user selects and updates only their own row, and can't change `status` or `points` (use column grants or a check in the update policy).
- **Sign-in sheet** component (bottom sheet on phone, modal on desktop), opened by any action that needs an account. Props: why it opened ("to post this", "to send your claim"), and a callback that resumes the action after sign-in. The page underneath (and its draft) is not navigated away from, except for the Google redirect, where the draft is saved first (sessionStorage/IndexedDB with try/catch) and restored on return using a `next` param.
  - **Continue with Google:** `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: origin + '/auth/callback?next=' + encodeURIComponent(currentPath) } })`.
  - **Email code:** enter email → `signInWithOtp({ email })` → 6 boxes for the code → `verifyOtp({ email, token, type: 'email' })`. "Resend code" is disabled for 60 seconds (Supabase allows one request per 60 s). Wrong code → "That code didn't work. Check the email or resend."
  - **First sign-in only**, in the same sheet: "What should we call you?" (pre-filled from Google if available) and the tick box: "I'm 18 or older, or my parent/guardian is okay with me using Wapas." Both required. No other profile fields.
- **`app/auth/callback/route.ts`**: copied from the Supabase Google guide: reads `code` and `next`, rejects a non-relative `next`, calls `exchangeCodeForSession(code)`, redirects (respecting `x-forwarded-host` in production), errors go to `/auth/auth-code-error` (a friendly page with a "Try again" button).
- **Banned users** (`status = banned`) are signed out on their next request with a short page: "This account can't use Wapas. If you think this is a mistake, email [grievance email]." (Grievance email is an env var `GRIEVANCE_EMAIL`; full grievance details arrive in phase 11.)
- **Me** `/me`: signed out → "Sign in to see your posts and claims" with the sheet; signed in → greeting with first name and an empty "Nothing here yet. Found something? Post it in a minute." **Settings** `/me/settings` (first version): display name, sign out.
- **Test helper** for e2e: create a confirmed test user with the admin API and sign in without a real inbox (for example `auth.admin.generateLink({ type: 'magiclink', email })` returns an email OTP in `properties` you can type into the sheet; verify the exact property name in the supabase-js reference before using it). Test users are created only in the dev project and use `@example.test` addresses.
- Log `sign_in` and `sign_up` events to `activity_log` from server code.

## Screens
**Sign-in sheet**
- Who / job: someone in the middle of posting or claiming; get them through in one tap and back to what they were doing.
- Main action: Continue with Google (top), or "Use email instead".
- Edge cases: Google popup blocked or cancelled → back to the sheet, draft intact; email typo → "Change email" link on the code step; code expired → resend; offline → "No connection" and keep the sheet open; already signed in → the sheet never opens; banned → banned page.

**Me** `/me` and **Settings** `/me/settings`: as in Build.

## Rules
- S1: Sign-in = Google or email code. Needed only to post, claim, save a lost report or chat. **Browsing never needs it.**
- S2 / D1: Age tick at first sign-in: "I'm 18 or older, or my parent/guardian is okay with me using Wapas." Under-18 accounts get exactly the same features in V1. **Deadline:** before 14 May 2027, build verifiable parental consent or restrict to 18+ (recorded in `plans/STATUS.md`; do not build it now).
- Collect the minimum from everyone: first name, email, age tick. No phone, registration number, course, hostel or photo.
- P1: Emails are never shown to other users. Chat and cards show first names only.
- A4: One account per person; a banned email can't sign up again (the ban list arrives in phase 11; the `status` column is enough now).
- Onboarding: no splash, no tour, no sign-up wall. No profile form beyond first name + age tick.

## Data
| Table | Change |
|---|---|
| `profiles` | adds `first_name` (required), `age_ok_at`, `status`, `push_on`, `email_on`, `on_returners_list`, `points`; trigger on `auth.users` insert. |
| `activity_log` | `sign_in`, `sign_up` rows. |

Never put authorization data in `user_metadata` (users can edit it); `status` lives in `profiles` and is checked server-side.

## Skills to use
- `supabase`: before writing the auth trigger, profile RLS and the callback route (it lists Supabase auth security traps).
- `frontend-design`: for the sign-in sheet, so it feels like a quick step, not a form.

## Docs to follow
- Supabase Next.js server-side auth: https://supabase.com/docs/guides/auth/server-side/nextjs
- Google sign-in: https://supabase.com/docs/guides/auth/social-login/auth-google (section "Application code" for the callback route)
- Email OTP: https://supabase.com/docs/guides/auth/passwordless-login/auth-email-otp
- Custom SMTP: https://supabase.com/docs/guides/auth/auth-smtp
- Managing user data (profiles trigger): https://supabase.com/docs/guides/auth/managing-user-data
- supabase-js admin `generateLink`: https://supabase.com/docs/reference/javascript/auth-admin-generatelink

## Not in this phase
- Posting (phase 04), claims (phase 05), notification settings UI (phase 08), account deletion and Returners opt-in UI (phase 11/12), Google One Tap (later, only if the redirect feels slow).

## Done when
- [ ] `npm run check` passes, including a unit test that the `next` param rejects absolute URLs.
- [ ] `npm run e2e -- tests/phase-03-sign-in.spec.ts` passes: a signed-out visitor browses `/`, an item and `/desks` without ever seeing the sheet; opening a protected action shows the sheet; email-code sign-in with a test user works; the first-time step requires a first name and the age tick; after sign-in the user is back on the same page with their input intact.
- [ ] An RLS test proves a user can't read another user's profile row or change their own `points` or `status`.
- [ ] By hand on an Android phone: sign in with Google and with an email code to a real inbox; both land back on the page they started from.
