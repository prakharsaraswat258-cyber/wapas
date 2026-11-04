# Build status

| Phase | Status | Finished | Changes from plan and notes for later phases |
|---|---|---|---|
| phase-01-setup | done | 4 Nov 2026 | Scaffold folder was `scaffold-tmp` (npm rejects names starting with `_`). `@types/node` is 24.19.2 (vitest 5 rejects ^20). `typecheck` runs `next typegen && tsc --noEmit` (LayoutProps is generated). Tailwind loads through `@tailwindcss/turbopack` (create-next-app 16.4.5 default, no postcss config); `npm run build` confirmed. Icon library: **lucide-react 1.67.0**, strokeWidth 1.75 (use only this). `lib/supabase/proxy.ts` refreshes the session with `getClaims()` but does **not** redirect to /login: phase 03 must check `getClaims()` on /me, /me/inbox and other signed-in pages itself. Supabase stopped auto-exposing new tables (changelog 28 Apr 2026): every new table needs explicit `grant`s to anon/authenticated in its migration. `activity_log` grants nothing to anon/authenticated; a later retention job needs its own delete grant. `PLAYWRIGHT_BROWSERS_PATH=D:\ms-playwright` set for the user (setx). Supabase MCP plugin needs OAuth via /mcp before its tools work; the CLI is logged in and linked to wapas-dev (mzvhxicisuuljeszrhda). `.claude/launch.json` added for the browser preview. |
| phase-02-browse-found | done | 4 Nov 2026 | **Design:** gstack wasn't installed, so `frontend-design` + two screenshot directions; founder picked **A (photo cards)**, recorded in DESIGN.md. **Public reads:** `public.public_found_posts` is a `security_invoker` view over `private.public_found_posts()` (security definer, `search_path=''`, schema `private` not exposed). Advisors clean. Postgres can't push filters into that function, so every feed/item query scans all non-hidden posts: fine now, but before posts pile up (phase 10) move the open-status filter into the function or add a parameterised one. Writes to the view are refused with 55000, not 42501. `private` has `alter default privileges ... revoke execute on functions from public`: grant execute explicitly on new private functions. **found_posts:** `short_id` default `private.new_short_id()` (alphabet `abcdefghjkmnpqrstuvwxyz23456789`) plus a before-write trigger that retries clashes, sets `closes_at` (same rule as `lib/rules/time.ts`) and enforces the ID-card rule. A caller can still supply its own `short_id`: phase 04 must not pass one through from the client. `finder_id` is `on delete cascade` (second migration, rule P3). **Helpers:** dates only via `lib/format/time.ts` (fixed month list, so September is "Sep"); open/7-day rules in `lib/rules/time.ts`; desk fallback in `lib/desks.ts`; share text in `lib/found/present.ts`; `lib/site.ts` uses `NEXT_PUBLIC_SITE_URL`, falling back to the request host, so set it on the host (phase 13). **Tests:** the spec lives at `tests/e2e/phase-02-browse.spec.ts` (testDir is `tests/e2e`; the plan's `tests/phase-02-browse.spec.ts` matches 0 tests). Playwright `globalSetup` runs the same seed. The RLS test `tests/db/rls.test.ts` runs inside `npm run check` against the dev project and expects exact refusal codes; add every new table to its `PUBLIC_TABLES`. Seed, globalSetup and RLS test load `.env.local` first (the project the dev server reads); with `.env.test` first, the first RLS run hit `fetch failed`. **Network:** some requests from this laptop to Supabase fail TLS with `SELF_SIGNED_CERT_IN_CHAIN` (something on the machine or network presenting its own certificate). The seed/test client retries those network errors with certificate checks left on. **Sample data:** photos in `tests/fixtures` are drawn illustrations (`scripts/make-sample-photos.ts`), not real photos. Seeded posts have `seconds_to_post = null`. **Speed:** `next start`, Pixel 7, throttled slow 4G + 4x CPU: first card 1.1 s, LCP 1.4 s, load 2.6 s, 273 KB on a cold visit. A real Android phone on campus data is still to try by hand. Footer has no Returners link (phase 12). Return count line is absent until phase 07 creates `returns`. |
| phase-03-sign-in | done | 4 Nov 2026 | **Founder setup still to do (by hand):** Google provider (OAuth Web client + callback URL in Supabase → Providers → Google); Gmail SMTP in Supabase → Authentication → SMTP (host smtp.gmail.com, port 465, App Password, sender "Wapas"; set the email rate limit below Gmail's daily cap); Magic Link template → `{{ .Token }}` code, subject "Your Wapas code"; redirect allow list `http://localhost:3000/auth/callback`. Email OTP length was 8 on this project; the founder set it to **6** (4 Nov). Free-plan projects on default SMTP can't edit email templates (changelog 3 Jun 2026), so SMTP must come first. `g_auth.json` (Google OAuth client with secret) is in the repo root, now in `.gitignore`: move it out of the folder. **Schema:** `first_name` stays nullable (email users have none until the first-time step); a profile counts as finished only with `first_name` + `age_ok_at` (`lib/auth/profile.ts`). Second migration: names must be trimmed, 1–30 chars, no control characters. Users may update only `first_name, push_on, email_on, on_returners_list` (column grants); `age_ok_at`, `status`, `points` are server-only. Trigger `private.handle_new_user` pre-fills the name from Google `given_name`/`full_name`. **Sign-in:** reuse `useSignInSheet({ id, onResume, onRestore })` (`components/auth/`) on every guarded action in phases 04–09; it keeps the draft across the Google redirect (`lib/auth/pending.ts`, sessionStorage, 30 min) and clears it on done/close. The email code is checked in the browser; `recordSignIn(accessToken)` logs `sign_in` after checking the token (a server read straight after `verifyOtp` raced the cookie write). Google logs `sign_in` in `/auth/callback`; `sign_up` is logged when the first-time step is saved. `safeNextPath` re-checks after normalising (`/.//evil.com` hole found in review). **Bans:** the proxy reads `profiles.status` on every signed-in request and signs banned users out (also on `/banned`). Only the proxy enforces it so far: **before phase 04, add an active-status check to every write policy** (a banned user's token works for ~1 h against the API). `/banned` reads `GRIEVANCE_EMAIL` at request time. **Tests:** spec is `tests/e2e/phase-03-sign-in.spec.ts`; run it with `npm run e2e -- phase-03-sign-in` (the plan's `tests/phase-03-...` path matches nothing). Code emails are stubbed with `page.route` and codes come from `auth.admin.generateLink` (`properties.email_otp`), so nothing is sent to `@example.test`. Test page `/dev/sign-in` (404 in production) stands in for a guarded action with a draft until phase 04. Results: `npm run check` 59/59; phase 03 spec 6/6 then 7/7 twice; full suite 15/15 once. **Not settled:** after the review fixes the full suite failed intermittently (2 of 15 in one run, phase 02 alone 7/7). Supabase from this laptop was slow at the time (5–15 s, one timeout). In one failure `/me` rendered signed out right after a browser email sign-in: check whether that's network or a cookie race on `router.refresh()` before relying on it in phase 04. **By hand:** on an Android phone, sign in with Google and with an email code to a real inbox (needs the setup above). |
| phase-04-post-in-a-minute | todo | | |
| phase-05-claim-and-review | todo | | |
| phase-06-chat | todo | | |
| phase-07-return-and-rewards | todo | | |
| phase-08-alerts | todo | | |
| phase-09-lost-reports-matching | todo | | |
| phase-10-time-limits | todo | | |
| phase-11-safe-to-open | todo | | |
| phase-12-recognition-and-running | todo | | |
| phase-13-launch | todo | | |

Blueprint slices → phases: slice 1 → 02 · slice 2 → 03 (sign-in) + 04 (post) · slice 3 → 05 · slice 4 → 06 (chat) + 07 (return) · slice 5 → 08 · slice 6 → 09 · slice 7 → 10 · slice 8 → 11 · slice 9 → 12. Slices 2 and 4 were split so each phase fits one session.

## Decisions (3 Nov 2026)
- **Stack:** Next.js 16 + Supabase (free) + Vercel (free). Keep it host-neutral so Cloudflare's free plan can be tried in phase 13 (founder's request, "if possible").
- **Email:** free to start: a separate Wapas Gmail account via SMTP (App Password), for Supabase sign-in codes and alert emails. Students will see that address. Move to a domain + HTTP email API later (needed for Cloudflare, nicer for posters).
- **Check command:** `npm run check` (typecheck + lint + unit tests). End-to-end: `npm run e2e`.
- Blueprint decisions D1–D4 are already made (see `docs/blueprint/06-rules.md`).

## Pending installs
Approved by the founder on 3 Nov 2026. Not installed yet: this kit was written from a session that couldn't run commands on the laptop. Run these **on the laptop, before phase 01**, in a terminal opened in this folder:

0. Move the Claude Code settings into place: `move claude-setup .claude` (see `claude-setup/README.md`).
1. Keep plugin files off C: (then close and reopen the terminal and Claude Code):
   `setx CLAUDE_CODE_PLUGIN_CACHE_DIR "D:\claude-plugins"`
2. Install (project scope, from Anthropic's official marketplace `claude-plugins-official`; if Claude Code says the marketplace is unknown, first run `claude plugin marketplace add anthropics/claude-plugins-official`):
   - `claude plugin install supabase@claude-plugins-official --scope project`: Supabase's own skills (`supabase`, `supabase-postgres-best-practices`, Markdown only) plus Supabase's hosted MCP server (`https://mcp.supabase.com/mcp`, signs in with OAuth; give it access to `wapas-dev` only). Phases 01–13.
   - `claude plugin install frontend-design@claude-plugins-official --scope project`: one Markdown skill by Anthropic for distinctive UI. Phases 01–12.
   - `claude plugin install playwright@claude-plugins-official --scope project`: Microsoft's Playwright MCP (runs `npx @playwright/mcp@latest`, unpinned) so Claude can open the app and look at screens. Phases 02–13.
3. Restart Claude Code and confirm with `claude plugin list`.

Note: plugins installed on the laptop don't load in cloud sessions, so build on the laptop.

## Skills available
Checked 4 Nov 2026 (phase 01).
- `supabase`, `supabase-postgres-best-practices`: available (plugin `supabase@claude-plugins-official`). Its hosted MCP server is installed but not signed in yet (run `/mcp` in a terminal session to authorise, `wapas-dev` only).
- `frontend-design`: available (plugin `frontend-design@claude-plugins-official`).
- Playwright MCP: available (plugin `playwright@claude-plugins-official`).
- `design-shotgun`, `qa`, `cso`, `ship`: available in Claude desktop sessions as account skills (`anthropic-skills:design-shotgun` etc.), not from `~/.claude/skills/` or `.claude/skills/`. They may be missing in other environments; use each phase's fallback there.
- `claude plugin list` can't run from Claude's shell here (`claude` isn't on its PATH); availability was checked from the skills loaded in the session.

## Must clear before launch (from the blueprint's CHECK items; phase 13)
- [ ] C1 DPDP Act 2023 + Rules 2025 (consent duties from 14 May 2027; logs ≥ 1 year)
- [ ] C2 IT Rules 2021 (terms, privacy, grievance officer, 24 h / 15 day handling)
- [ ] C3 Finder's duty, Contract Act s.71 (Terms wording)
- [ ] C4 Using "LPU" in the product and permission for posters
- [ ] C5 Photos of people (moderation)
- [ ] "Wapas" name/domain and trademark check
- [ ] Desks visited, permission and hours noted

## Deadlines
- **Before 14 May 2027:** verifiable parental consent or 18+ only (decision D1). Not in V1.

## Open items
- **Customer check not done yet** (blueprint section 11: 5 people, clickable mock, timed post). The blueprint says to do it before building slice 2 (phase 03/04). Results may change the plan (e.g. posting without sign-in, "safe spots" instead of desks).
- Open questions from the blueprint: real block list and neighbours, which desks agree to be listed, poster permission, iPhone push in practice.
