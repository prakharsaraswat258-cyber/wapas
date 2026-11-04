# Phase 01: The project runs on the laptop, shows the Wapas shell, and the check passes

## Goal
A working, empty Wapas app in this folder: brand fonts and colours, the bottom bar and the independence footer, Supabase connected, and the check (`npm run check`) plus end-to-end tests running. Every later phase depends on this.

## Before you start (the founder does these; ask if any is missing)
- `.claude/` exists with `settings.json`, `hooks/check.sh`, `agents/reviewer.md` and `skills/build-phase/SKILL.md` (moved from `claude-setup/`). If `claude-setup/` is still there, stop and ask the founder to run `move claude-setup .claude`.
- **Node.js LTS** (22 or newer, Next.js 16 needs ≥ 20.9) and **Git for Windows** (gives Git Bash, which the stop hook needs) installed on D:. Check with `node -v`, `git --version`, `bash --version`.
- A free **Supabase** account and a project called `wapas-dev` (region: Mumbai). Its URL, publishable key and secret key go in `.env.local` and `.env.test` (names in `.env.example`). Never paste keys into chat.
- Claude never reads `.env*` files (they are denied in `.claude/settings.json`). Ask the founder to confirm the values are filled in.
- **Plugins installed** (approved 3 Nov 2026, listed under "Pending installs" in `plans/STATUS.md`): `supabase`, `frontend-design` and `playwright` from `claude-plugins-official`, at project scope, with `CLAUDE_CODE_PLUGIN_CACHE_DIR` set to `D:\claude-plugins` first so plugin files don't land on C:. If they aren't installed yet, stop and give the founder the commands from `plans/STATUS.md`; plugins load only after Claude Code restarts.

## Build
- **Git:** if the folder isn't a repository, `git init` and commit the kit as it is first (the `/build-phase` skill does this).
- **npm cache on D:** add a project `.npmrc` with `cache=D:\npm-cache` (the founder keeps dev tools off C:). Use exact versions (`save-exact=true` in `.npmrc`) and commit `package-lock.json`.
- **Scaffold Next.js 16** without touching the kit files. `create-next-app` refuses a folder that already has files, so scaffold into a temporary subfolder and move the files up:
  `npx create-next-app@16.4.5 _scaffold --ts --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm --no-cache-components`
  then move everything from `_scaffold/` to the project root **except** any `CLAUDE.md`, `.gitignore` or `README.md` it made (merge useful `.gitignore` lines into ours instead; keep its `AGENTS.md`, which points to the Next.js docs bundled in `node_modules/next/dist/docs/`), and delete `_scaffold/`. Confirm the flags with `npx create-next-app@16.4.5 --help` first; if `--no-cache-components` doesn't exist, leave Cache Components off in `next.config.ts`.
- **Install (exact versions, check each is still the latest stable on npm before installing):**
  - `@supabase/supabase-js@2.118.0 @supabase/ssr@0.12.7`
  - dev: `supabase@2.122.1` (the CLI; **stay on 2.x**: CLI 3.0 shipped on 2 Nov 2026 and changes `db push`/`gen types` to target a local Docker stack by default), `vitest@5.1.0 @vitejs/plugin-react jsdom @testing-library/react @testing-library/dom vite-tsconfig-paths`, `@playwright/test@1.64.1`, `tsx`, `exifr`.
  - Run `npx playwright install chromium`. Set `PLAYWRIGHT_BROWSERS_PATH=D:\ms-playwright` first so browsers don't land on C:.
- **package.json scripts:**
  - `dev`: `next dev` · `dev:https`: `next dev --experimental-https` · `build`: `next build` · `start`: `next start`
  - `typecheck`: `tsc --noEmit` · `lint`: `eslint` · `test`: `vitest run`
  - **`check`: `npm run typecheck && npm run lint && npm run test`** (must exit non-zero on any failure)
  - `e2e`: `playwright test`
  - `db:types`: `supabase gen types typescript --project-id $SUPABASE_PROJECT_REF > lib/database.types.ts` (on Windows, have the script read the ref from `.env.local` with a small `tsx` script, since `$VAR` doesn't expand in npm scripts on cmd)
  - `seed:dev`: `tsx scripts/seed-dev.ts` (script written in phase 02; add a stub that prints "Nothing to seed yet")
- **Vitest:** `vitest.config.mts` with `vite-tsconfig-paths`, `@vitejs/plugin-react`, `environment: 'jsdom'`; tests in `tests/unit/`. One smoke test (e.g. the footer component renders the independence line).
- **Playwright:** `playwright.config.ts` with `testDir: 'tests/e2e'`, `baseURL: 'http://localhost:3000'`, one project using `devices['Pixel 7']`, `webServer: { command: 'npm run dev', url: 'http://localhost:3000', reuseExistingServer: true }`. One smoke test: home page shows the wordmark, the bottom bar's 4 items, and the footer line.
- **Supabase CLI, hosted project only (no Docker needed):** `npx supabase login` (the founder does this; it opens a browser), `npx supabase init`, `npx supabase link --project-ref <ref>`. First migration `npx supabase migration new init` creating `activity_log` (`id`, `actor_id` uuid null, `action` text, `target_type` text, `target_id` text, `meta` jsonb, `created_at`), RLS on with **no** policies (only server code with the secret key writes it). Apply with `npx supabase db push`. If any command says it needs Docker, stop and tell the founder; don't install Docker without asking.
- **Supabase clients**, copied from the official Next.js server-side auth guide (not written from memory):
  - `lib/supabase/client.ts` (`createBrowserClient`), `lib/supabase/server.ts` (async `createClient()` with `await cookies()` and `getAll`/`setAll`), `lib/supabase/proxy.ts` (`updateSession`), and root **`proxy.ts`** (Next.js 16 name; not `middleware.ts`).
  - `lib/supabase/admin.ts` for server-only code that needs the secret key (`import 'server-only'`).
  - Env names: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_PROJECT_REF`. Protect pages with `supabase.auth.getClaims()`, never `getSession()` on the server.
- **Design tokens and fonts** from `DESIGN.md`:
  - `app/globals.css`: `@import "tailwindcss";` and a `@theme` block with the colour tokens (`--color-teal`, `--color-lime`, `--color-ink`, `--color-paper`, `--color-stone`, `--color-white`, `--color-alert`, `--color-line`), radius and spacing; reset the default palette with `--color-*: initial;` so only brand colours exist.
  - `next/font/google`: `Bricolage_Grotesque` (display) and `Atkinson_Hyperlegible_Next` (body), exposed as CSS variables and mapped with `@theme inline`.
- **App shell** (`app/layout.tsx` + components): paper background, header with the lowercase "wapas" wordmark (teal, Bricolage 700) and a simple SVG tag icon, bell placeholder; bottom bar with Found · ＋ I found something (centre, lime) · Lost something? · Me (links can go to placeholder pages that say "Coming soon"); footer with How it works · Desks · Safety · About · Privacy · Terms and the line "Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University." `<html lang="en">`, viewport meta for phones, title "Wapas: campus lost and found".
- **`.env.example`** already lists every key name; keep it in sync when adding keys.
- **Host-neutral from day one:** `next.config.ts` sets `images.unoptimized: true`; no `@vercel/*` packages. (Cloudflare's free plan is a possible second host; phase 13 tests it.)
- **Skills check:** list which skills named in the phase files are actually available here (look in `.claude/skills/`, `~/.claude/skills/`, and `claude plugin list`). Write the result under "Skills available" in `plans/STATUS.md`, so later phases know which to fall back from.

## Screens
- **Shell only.** Home `/` shows a placeholder "Found items will show here" inside the real layout. At 390 × 844 the bottom bar is fixed, the centre button is the only lime element, and nothing scrolls sideways. Desktop shows the same layout in a centred column (max ~480 px).

## Rules
- Promise 6: never imply LPU approval. No LPU logo, crest, orange or yellow, no "official". The footer line appears on every public page.
- Brand colours only (the `@theme` reset makes other colours unavailable). Lime is never used for text on paper.
- Secrets: keys only in `.env.local` / `.env.test`; `.env.example` has names only; the secret key never goes in a `NEXT_PUBLIC_` variable or a client component.

## Data
- `activity_log` table only (see Build). Every later table follows the same pattern: migration file, RLS on, explicit grants.

## Skills to use
- `supabase`: when linking the project, writing the first migration and copying the SSR client files (it insists on checking current docs and the changelog).
- `frontend-design`: when building the shell (header, bottom bar, footer) so it reads as Wapas, not a template.

## Docs to follow
- Next.js installation: https://nextjs.org/docs/app/getting-started/installation and version 16 upgrade notes (proxy, async APIs, no `next lint`): https://nextjs.org/docs/app/guides/upgrading/version-16
- Next.js fonts: https://nextjs.org/docs/app/getting-started/fonts
- Tailwind CSS 4 with Next.js: https://tailwindcss.com/docs/installation/framework-guides/nextjs and theme variables: https://tailwindcss.com/docs/theme
- Next.js + Vitest: https://nextjs.org/docs/app/guides/testing/vitest · Next.js + Playwright: https://nextjs.org/docs/app/guides/testing/playwright
- Supabase SSR for Next.js: https://supabase.com/docs/guides/auth/server-side/nextjs (example files: https://github.com/supabase/supabase/tree/master/examples/auth/nextjs/lib/supabase)
- Supabase CLI: https://supabase.com/docs/guides/local-development/cli/getting-started and migrations: https://supabase.com/docs/guides/deployment/database-migrations

## Not in this phase
- Any real page content, tables other than `activity_log`, sign-in, posting, PWA manifest and push (phase 08), deployment (phase 13).

## Done when
- [ ] `npm run check` passes (typecheck, lint, the smoke unit test).
- [ ] `npm run e2e` passes (the Pixel 7 smoke test sees the wordmark, 4 bottom-bar items and the footer line).
- [ ] `npx supabase db push` reports the `init` migration applied to `wapas-dev`.
- [ ] Hook works: with `plans/.building` present and a deliberately failing unit test, `bash .claude/hooks/check.sh` exits 2; after removing the failing test it exits 0; with no `plans/.building` it exits 0 without running anything.
- [ ] `git status` shows `.env.local` and `.env.test` are not tracked.
- [ ] By hand: `npm run dev`, open http://localhost:3000 on the laptop and (via the laptop's local IP) on an Android phone on the same Wi-Fi; see the Wapas shell in teal, lime and paper with the footer line.
