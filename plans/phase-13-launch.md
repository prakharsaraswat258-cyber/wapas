# Phase 13: Wapas is live on a public URL, the must-clear checks are cleared, and posters can go up

## Goal
Release V1 to campus safely: production database and hosting, real blocks and desks, the scheduled tick running, every "Done when" from phases 02–12 passing against production-like settings, and the legal and permission checks cleared **before** the first poster goes up.

## Before you start (the founder does these; the phase can't finish without them)
- Phases 01–12 are `done`.
- **Customer check** (blueprint section 11) has been run with 5 people, or the founder has explicitly chosen to launch without it. Record which in `plans/STATUS.md`.
- A second Supabase project `wapas-prod` (Mumbai), a Vercel account (free Hobby plan), and the domain/email setup recorded under "Decisions" in `plans/STATUS.md`.
- A GitHub repository for the code if releasing with `ship` (it pushes and opens a pull request; pushing always asks first).

## Must clear before launch (CHECK items, not legal advice; a professional should confirm)
Record each as cleared, with date and who confirmed, in `plans/STATUS.md`. Do not mark this phase done while any is open, unless the founder writes down that he accepts the risk.
- [ ] **C1. DPDP Act 2023 + DPDP Rules 2025:** notice and consent, security safeguards, breach reporting, user rights and verifiable parental consent for children's data apply from **14 May 2027**; keep personal data, traffic data and processing logs for at least one year. V1 has notice (Privacy page), deletion, minimum data and logs. Confirm the approach. **Deadline (D1):** before 14 May 2027, build verifiable parental consent or restrict to 18+.
- [ ] **C2. IT Rules 2021 (intermediary):** published terms and privacy policy, named grievance officer with contact, acknowledge complaints in 24 hours, resolve in 15 days, remove intimate/impersonation content within 24 hours of a complaint, act on government/court orders within 36 hours. Later amendments may have changed timelines; confirm.
- [ ] **C3. Finder's legal duty (Indian Contract Act s.71):** a finder who takes custody has a bailee's responsibility. Terms say finders must take reasonable care and return only to the owner or a desk, and Wapas never takes custody. Confirm what this means for a platform.
- [ ] **C4. Using "LPU" and putting up posters:** describing the campus ("for students at LPU") may be fine; the logo, colours and "official" are out. Ask a lawyer or the university whether the name in the product, domain or posters needs permission, and get block staff permission before taping posters to notice boards.
- [ ] **C5. Photos of people:** photos may capture faces or screens; moderation (PO4) and the same-day ID-card check are in the runbook. Confirm under C1.
- [ ] **Name:** "Wapas" availability (domain) and a basic trademark search done.
- [ ] **Desks:** each listed desk visited, permission noted (`permission_noted_on`), hours checked (`last_checked_on`); seeding permission asked.

## Build
- **Production database:** link `wapas-prod`, `npx supabase db push` all migrations; categories seeded by migration; **no** `seed:dev` (the script refuses non-dev refs). Founder enters real blocks (with neighbour lists) and desks via the dashboard or SQL from `docs/runbook.md`.
- **Production auth:** Google OAuth client with the production callback URL; Supabase Site URL and redirect allow list set to the production domain; custom SMTP and the code email template copied from dev; rate limits reviewed.
- **Realtime:** "Allow public access" off; private channel policies applied (from phase 06 migration).
- **Hosting:** Vercel project for this repo, framework Next.js, env vars from `.env.example` set for Production (new production VAPID keys, `CRON_SECRET`, `ALLOW_TICK_NOW` unset). Custom domain if chosen.
- **Scheduled tick:** apply `supabase/cron/schedule-tick.sql` on `wapas-prod` with the production URL and `CRON_SECRET` in Vault; confirm a run every 5 minutes in `cron.job_run_details`.
- **Security headers** from the Next.js PWA guide (service worker, `X-Content-Type-Options`, `Referrer-Policy`, a Content Security Policy that allows only Supabase and the app's own origin).
- **Run every earlier "Done when" e2e test** against a Vercel preview deployment pointed at `wapas-dev`, and the phone-by-hand checks on the production URL.
- **Release** with `ship` (pushes and opens a PR; the founder approves every push). Tag `v1.0.0` locally.
- **Cloudflare free plan trial (optional, founder asked for it if possible):** after Vercel is live, try a second deploy with the OpenNext adapter (`@opennextjs/cloudflare`, read https://opennext.js.org/cloudflare first). Known risks to check, not assume: the Workers Free plan limits the compressed worker to **3 MiB**; Next.js 16 `proxy.ts` (Node middleware) support in OpenNext was still experimental in late 2026; OpenNext doesn't guarantee Windows builds (build on WSL or a CI runner); SMTP (nodemailer) doesn't run on Workers, so email needs an HTTP-API driver in `lib/email.ts` (which needs a domain). Record the result in `plans/STATUS.md`. If any blocker holds, stay on Vercel; nothing else changes.
- Add to `plans/ideas.md` the "Later" list with triggers from `docs/blueprint/04-scope.md`, so nothing is lost.

## Screens
- No new screens. Check every screen at 390 × 844 on a real Android phone and in iPhone Safari (installed to home screen for push).

## Rules
- Slices 1–8 (phases 02–11) must be done before posters go up.
- Promise 6: final grep of the codebase and built pages for "official", "LPU logo", orange/yellow hex values (`#FECD46`, `#F58220`-like oranges), navy/indigo; the independence line is on every public page.
- Promise 5: production has no sample rows (`select count(*) from found_posts where is_sample` = 0) and the return count starts at 0.
- Secrets: production keys only in Vercel and Supabase Vault; none in the repo; `.env*` not tracked.

## Data
- Production data only. Back up: enable the free plan's daily backups awareness (free plan has limited backups; note in the runbook how to export with `npx supabase db dump` if Docker-free dumping is supported, otherwise via the dashboard).
- Note: free Supabase projects pause after 1 week with no activity; the 5-minute tick keeps the production project active.

## Skills to use
- `qa`: on the production-like preview, to test every flow systematically and fix bugs (needs gstack; if unavailable, run the full e2e suite plus a by-hand pass through every screen in `docs/blueprint/05-pages.md`).
- `cso`: final security audit (auth, RLS, storage, secrets, headers) before posters go up. Fallback: the `reviewer` subagent with a security brief.
- `ship`: to release (pushes and opens a PR; needs a GitHub remote). Fallback: `npx vercel --prod` after the founder approves.

## Docs to follow
- Vercel + Next.js deployment: https://vercel.com/docs/frameworks/full-stack/nextjs and environment variables: https://vercel.com/docs/environment-variables
- Supabase going to production checklist: https://supabase.com/docs/guides/deployment/going-into-prod
- Supabase Cron: https://supabase.com/docs/guides/cron/quickstart
- Next.js PWA security headers: https://nextjs.org/docs/app/guides/progressive-web-apps (section "Securing your application")
- Research for the CHECK items: `docs/blueprint/06-rules.md` (sources listed there)

## Not in this phase
- Anything from "Later" in `docs/blueprint/04-scope.md` (AI matching, WhatsApp alerts, admin screens, Hindi/Punjabi, native app, desk accounts). Those wait for their trigger.

## Done when
- [ ] `npm run check` passes and `npm run build` succeeds.
- [ ] `npm run e2e` (all phases) passes against the preview deployment.
- [ ] Every CHECK item above is marked cleared (or risk-accepted in writing by the founder) in `plans/STATUS.md`.
- [ ] `cron.job_run_details` on `wapas-prod` shows successful tick runs every 5 minutes for at least an hour.
- [ ] On the production URL, from a real Android phone: scan a Block 34 poster QR, post a bottle in under 60 seconds, claim it from a second phone, chat, mark returned, and see the public count read "1 item returned through Wapas". A test return isn't a real return (promise 5), so then delete that `returns` row by hand (runbook), delete both test accounts, and confirm the production count is back to nothing shown and the posts are gone.
