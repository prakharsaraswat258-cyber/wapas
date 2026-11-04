# Wapas

A phone-first lost-and-found web app for students and staff at LPU, Phagwara, where returning something you found takes under a minute. Brand idea: **"Returning it takes a minute."** The finder is the hero.

Independent student project by Prakhar. Working name "Wapas" (not trademark-checked).

## Stack
Next.js 16 (App Router, TypeScript, Tailwind CSS 4) · Supabase (Postgres, Auth, Storage, Realtime, Cron) · email through `lib/email.ts` (V1 driver: Gmail SMTP with nodemailer) · web-push (VAPID) · Vitest + Playwright · hosted on Vercel (free). Installable web app, no native app.

**Keep it host-neutral** so it can also run on Cloudflare's free plan later: no `@vercel/*` packages or Vercel-only features (Vercel cron, Edge Config, Vercel image optimisation); scheduled work runs from Supabase Cron; images are pre-sized on the phone (`images.unoptimized`); anything host-specific sits behind a small module (`lib/email.ts`).

## Commands
- Run: `npm run dev` (http://localhost:3000; use `npm run dev:https` to test push and install)
- Check (must pass before a phase is done): `npm run check` (typecheck + lint + unit tests)
- End-to-end tests: `npm run e2e` (Playwright, phone viewport, against the dev Supabase project)
- Build: `npm run build`
- Database: `npx supabase migration new <name>` then `npx supabase db push` (to the linked dev project); types: `npm run db:types`

## How we work
- Build one phase at a time with `/build-phase`.
- Progress lives in `plans/STATUS.md`. Read it first.
- Build only what the current phase lists. Put new ideas in `plans/ideas.md` instead of building them.
- Every schema change is a migration file in `supabase/migrations/`. Never change the database by hand from code sessions.
- Every table has row-level security on, with policies that match `docs/blueprint/06-rules.md` (permissions table). Enforce rules in the database or server code, never only in the UI.
- Read the official docs a phase lists before using an API. Next.js 16 changed a lot: `proxy.ts` (not `middleware.ts`), async `cookies()`/`params`, `eslint` (not `next lint`). Never use `@supabase/auth-helpers-nextjs`.
- Time-based rules (expiry, reminders, lapses) live in one pure, unit-tested module that takes "now" as an argument, so tests can fast-forward.
- Design at phone width first (390 × 844), then check desktop (centred column).
- Show all dates and times in Asia/Kolkata (servers run in UTC), through one formatting helper.

## Brand rules
- Promises:
  1. Posting a found item takes 60 seconds or less, and the on-screen timer is real (never rounded down or faked).
  2. A checked list of real hand-in desks, block by block.
  3. Owner and finder talk without sharing phone numbers or emails.
  4. The owner answers a check before handover, so the finder is never the suspect. Claimants never see the hidden answer.
  5. Only real, owner-confirmed returns are ever counted or rewarded.
  6. Never implies LPU approval.
- Never: LPU logo, crest, colours (orange, yellow) or the word "official"; navy/indigo/violet; payments or paid boosts; theft reports (point to campus security or police); asking for registration numbers or phone numbers; public lost-item descriptions or photos; points for posting; inflated or estimated counters; fake urgency; shaming or guilt-tripping copy; sign-up walls before value.
- Every public page footer ends with: "Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University."
- Voice: quick, warm, practical. Short sentences, second person, praise never shame. Not bureaucratic, not cutesy.
- Follow `DESIGN.md` for colours, fonts and style.

## Privacy defaults
- Store the minimum: first name, email, age tick. No phone numbers, registration numbers, course, hostel room, or photos of people.
- Strip photo metadata (EXIF/GPS) before upload.
- Hidden answers and lost-report descriptions are only ever sent to the finder reviewing that claim.

## Reference, read when needed
- `docs/blueprint.md` (summary) and `docs/blueprint/` (full detail: `05-pages.md` screens, `06-rules.md` rules, `07-data.md` data)
- `docs/brand-dna.md`
- Next.js docs matching the installed version: `node_modules/next/dist/docs/` (see `AGENTS.md`)
- `docs/runbook.md` (founder's by-hand tasks, from phase 11)
- `plans/phase-NN-*.md` (the current phase is the source of truth for what to build)

## Secrets
Keys live in `.env.local` (app) and `.env.test` (tests). Never print or commit them. `.env.example` lists the names only.
