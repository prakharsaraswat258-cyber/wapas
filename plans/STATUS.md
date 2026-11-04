# Build status

| Phase | Status | Finished | Changes from plan and notes for later phases |
|---|---|---|---|
| phase-01-setup | todo | | |
| phase-02-browse-found | todo | | |
| phase-03-sign-in | todo | | |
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
_(Phase 01 fills this in: which of `supabase`, `supabase-postgres-best-practices`, `frontend-design`, `design-shotgun`, `qa`, `cso`, `ship` are actually available. `design-shotgun`, `qa`, `cso` and `ship` are gstack skills and need gstack installed; each phase file names a fallback.)_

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
