# Wapas performance report: lag, skeleton screens and what causes them

Date: 12 November 2026. Site tested: `https://wapas.prakharsaraswat258.workers.dev/` (Cloudflare Worker through OpenNext, Supabase database in AWS Mumbai `ap-south-1`).
Status: **findings only.** Apart from the one-line placement setting in `wrangler.jsonc`, no app code was changed. Nothing here has been built yet. Per `CLAUDE.md`, each fix below should become a phase or an entry in `plans/ideas.md` before it is built.

---

## 0. Fixes applied (12 November 2026, later the same day)

- **Problem 2 (skeletons):** `loading.tsx` with layout-matched grey shapes for `/`, `/item/[shortId]`, `/me`, `/me/inbox`, `/me/settings`, `/me/found/[shortId]`, `/chat/[claimId]`, `/found/new`, `/lost/new`, `/desks`, `/desks/[blockSlug]` and `/looking-for` (shared parts in `components/shell/Skeleton.tsx`, `aria-busy`, pulse off under reduced motion). The home feed also streams behind a `Suspense` boundary, so the count line, intro and chips show first.
- **Problem 3 (chained queries):** home, item, claim, chat, `/me/found/[shortId]` and still-have-it now start independent reads together, and `markAlertsSeen` runs alongside the reads instead of before them.
- **Problem 4 (caching):** blocks, categories and desks are read without cookies and kept for 5 minutes in memory (`lib/cache/ttl.ts`, host-neutral). Server actions that check desks use `getFreshReferenceData()`. `getAccount` is wrapped in React `cache()`.
- **Problem 5 (proxy):** a plain GET of `/about`, `/how-it-works`, `/privacy`, `/terms` or `/safety` skips the session refresh and ban check. Server actions from those pages still go through it, so rule A4 holds.
- **Side effects:** the chat's `logActivity` write now runs after the response (`after()`).
- **Still open:** the proxy and `getAccount` still read the `profiles` row separately for signed-in users; Marseille routing (problem 1); re-measuring per section 8.

---

## 1. Summary

Wapas feels laggy for five separate reasons. Only the first is about where it is hosted.

| # | Problem | Hosting-related? | Effort to fix | Effect on how it feels |
|---|---|---|---|---|
| 1 | Cloudflare serves the Worker from Marseille, France, and the Worker was far from the database | Yes | Small (done in part) | High |
| 2 | No skeleton or loading screens anywhere | No | Medium | **Highest** |
| 3 | Pages run their database queries in chained stages | No | Medium | High |
| 4 | Rarely changing data is re-fetched on every request, and nothing is cached | No | Small | Medium |
| 5 | The proxy runs on every page and repeats work that pages do again | No | Small to medium | Medium |

Moving to Azure would help with problem 1 only. Problems 2 to 5 would follow the app to any host, so they should be fixed either way.

---

## 2. What was measured

All times are from one laptop in India, three runs per page, using `curl`. "TTFB" is time to first byte, meaning how long the screen stays blank before anything arrives.

### Before the placement change

| Page | Connect | Secure handshake done | TTFB |
|---|---|---|---|
| `/` (home) | 0.15–0.22 s | 0.32–0.44 s | 1.09–2.11 s |
| `/safety` (almost no database work) | 0.16–0.18 s | 0.33–0.35 s | 0.52–0.70 s |
| `/looking-for` | not recorded | not recorded | about 1.0 s |
| `/found/new` | not recorded | not recorded | about 1.05 s |

### After setting Placement to AWS `ap-south-1`

| Page | Connect | Secure handshake done | TTFB |
|---|---|---|---|
| `/` (home) | 0.23–0.26 s | 0.41–0.45 s | 0.92–1.39 s |
| `/safety` | 0.17–0.33 s | 0.33–0.55 s | 0.71–1.18 s |
| `/looking-for` | 0.15–0.16 s | 0.30–0.34 s | 0.66–0.70 s |
| `/found/new` | 0.20–0.24 s | 0.37–0.45 s | 0.81–1.38 s |
| `/desks` | 0.27–0.33 s | 0.49–0.56 s | 0.84–1.68 s |

**How to read this honestly:**

- On the founder's own phone and browsing, the site feels faster after the change. On this one laptop, the improvement is small and the numbers are noisy.
- Three runs per page on one network is not a benchmark. Some of the difference could be the setting still taking effect, or other traffic on the network.
- `/cdn-cgi/trace` still reports `colo=MRS` (Marseille) as the place the connection enters Cloudflare. Placement moves where the Worker's code runs, not where the visitor first connects. So the first 0.3–0.5 s (connect plus handshake) is unchanged.
- To judge the change fairly, repeat the test from a phone on mobile data and on LPU Wi-Fi, and use Cloudflare's Observability page for Worker wall time. See section 8.

---

## 3. Problem 1: where the code runs (hosting)

### What happens today
1. A student's phone connects to Cloudflare. From the test laptop, the Wapas Worker answered from **Marseille (`MRS`)**. The same laptop reaches `cloudflare.com` through **Delhi (`DEL`)**. The `workers.dev` address was being routed differently, and I could not confirm why. It may be the free plan, the `workers.dev` hostname, or this ISP.
2. The Worker then talks to Supabase in Mumbai. When the Worker ran in Marseille, every query crossed from France to India and back.
3. Each page makes several queries one after another (problem 3), so the extra distance was paid several times per page.

### What has been done
- Placement was set to **AWS, `ap-south-1`** in the Cloudflare dashboard (Workers, `wapas`, Settings, Runtime). This runs the Worker close to the database.
- The same setting was added to [wrangler.jsonc](../wrangler.jsonc) (`"placement": { "region": "aws:ap-south-1" }`) so a later `wrangler deploy` does not undo it. This edit is not deployed yet.

### What is still open
- The first hop from the student's phone to Cloudflare is not controlled by this setting.
- Free-plan routing cannot be forced to Delhi. Checking `/cdn-cgi/trace` from several real student networks would show how common the Marseille routing is.
- The Azure move (section 9) puts the whole app in India, which removes this leg.

---

## 4. Problem 2: there are no skeleton or loading screens

This is the biggest reason the app feels slow, even when the server is not.

### What I found
- No `loading.tsx` file exists anywhere under `app/`. The only special files are `app/not-found.tsx` and the layout.
- No `Suspense`, no skeleton component and no `animate-pulse` styling exists anywhere in `app/`, `components/` or `lib/`.
- Every page is rendered fresh on the server for each request. The responses are sent with `Cache-Control: private, no-cache, no-store`.

### What the user experiences
1. A student taps a link, for example a card in the feed.
2. Nothing changes on screen. The old page just sits there.
3. 1–2 seconds later the new page appears all at once.

A frozen screen reads as "the app is broken or my tap didn't register". Students tap again, which makes it worse. The page is not necessarily slow. It is **silent** while it works.

### Why it happens in this code
- Pages such as [app/page.tsx](../app/page.tsx) wait for all of their data before sending any HTML. With no `loading.tsx` and no `Suspense` boundary, Next.js has nothing to show while it waits.
- The header, bottom bar and page frame are the same on every page and need no data, but they are held back along with the data-heavy parts.

### What a fix would look like (for planning, not built)
1. **A `loading.tsx` per slow route.** It shows the page frame at once and a skeleton in place of the content. This fixes the "frozen tap" feeling immediately, with little risk.
2. **`Suspense` around the slow parts of a page.** For example, on the home page the intro text, filter chips and header can show first while the feed streams in.
3. **Skeletons that match the real layout** (same card height, same chip row) so the page does not jump when data arrives. Use a calm shimmer or static grey blocks. Respect `prefers-reduced-motion`.
4. **Brand rules still apply.** No fake urgency, no cutesy copy. The skeleton should be silent grey shapes, with no jokes or spinners that blame the user.

### Suggested skeletons, in priority order
| Route | What to show immediately | What streams in |
|---|---|---|
| `/` (home) | Intro line, filter chip rows | Return count, "Looking for" strip, feed cards |
| `/item/[shortId]` | Back link, photo placeholder | Photo, details, claim button state |
| `/me` and `/me/inbox` | Tab bar, title | Posts, claims, chats |
| `/chat/[claimId]` | Header, input bar | Message list, photos, handover state |
| `/found/new`, `/lost/new` | The form shell | Block and category pickers |
| `/desks`, `/desks/[blockSlug]` | Title | Desk cards |

### Accessibility note
Mark skeleton regions with `aria-busy="true"` and give them no meaningful text, so screen readers do not read out grey boxes.

---

## 4a. Navigation can also feel slow because links wait for the server

Next.js can prefetch pages as links scroll into view, but for pages that read the user's session it can only prefetch the loading shell. That makes problem 2 worse: with no `loading.tsx`, there is no shell to show, so the tap waits for the whole server response. Adding `loading.tsx` files fixes this at the same time.

---

## 5. Problem 3: pages wait for their queries one stage at a time

Every query is a network trip to Mumbai. Running them one after another adds the trips together. Queries that do not depend on each other should run at the same moment.

### Examples found
- **Home page** ([app/page.tsx:33-43](../app/page.tsx)): it first awaits `getReferenceData()`, then awaits `Promise.all` of four more queries. Those four do not need the reference data, so they could start together with it. That is at least two sequential stages where one would do.
- **Item page** ([app/item/[shortId]/page.tsx:29-39](../app/item/%5BshortId%5D/page.tsx)): `loadItem` awaits `getPost`, then awaits `getReferenceData`. These are independent. Then, for a signed-in viewer, the page awaits `isPostHidden`, `getAccount`, `markAlertsSeen` and `viewerOf` (which itself runs two queries together). That is roughly five or six stages in a row for a signed-in user.
- **Chat page** ([app/chat/[claimId]/page.tsx:33-65](../app/chat/%5BclaimId%5D/page.tsx)): `getAccount`, then `getChat`, then `markAlertsSeen`, then `getReferenceData`, then a `Promise.all` for messages, photos and handover, and then `logActivity`. Several of these can run together, and the "mark seen" and "log activity" writes do not need to block the page.
- **`/me`** ([app/me/page.tsx:46](../app/me/page.tsx)) already runs seven queries together in one `Promise.all`. This is the pattern to copy.

### Side effects that block the page
`markAlertsSeen` and `logActivity` are writes that the page does not need the result of. They currently sit in the path to the first byte. They could run after the response is sent, or at least in parallel with the reads.

---

## 6. Problem 4: nothing is cached, and rarely changing data is re-fetched every time

- `getReferenceData()` ([lib/found/data.ts:50](../lib/found/data.ts)) reads **blocks, categories and desks** from the database on every request. Those tables change only when the founder edits them.
- The whole app uses React's per-request `cache()` in only two places (`loadItem` and `loadBlock`). That only avoids duplicate work inside one request. Nothing is remembered between requests.
- `getAccount()` ([lib/auth/account.ts:13](../lib/auth/account.ts)) is not wrapped in `cache()`, so a page that calls it twice (directly and through a helper) pays twice.
- Responses are `no-store`, so Cloudflare cannot keep a copy of even public pages.

### Possible fixes (to plan, not built)
- Keep blocks, categories and desks in a short-lived cache (for example a few minutes), because they change rarely. This removes one database stage from almost every page.
- Wrap `getAccount` in `cache()` so it runs once per request.
- For the public static-content pages (`/about`, `/how-it-works`, `/privacy`, `/terms`, `/safety`), allow caching so they are served without running the app at all. This needs problem 5 fixed first.
- Keep it host-neutral, as `CLAUDE.md` requires: use Next.js's own caching, not a Vercel-only or Cloudflare-only feature.

---

## 7. Problem 5: the proxy runs on every page

[proxy.ts](../proxy.ts) and [lib/supabase/proxy.ts](../lib/supabase/proxy.ts) run for almost every route. The matcher skips only static assets, the service worker, the manifest and the cron route.

### What it does on each request
1. Builds a Supabase client.
2. Calls `supabase.auth.getClaims()` to check the session.
3. For a signed-in user, reads the `profiles` row to check whether the account is banned.

### Why this adds lag
- **It runs on public pages that need no session**, such as `/about`, `/privacy`, `/terms`, `/safety` and `/how-it-works`. A visitor to `/safety` still goes through the proxy.
- **The ban check is a database read on every signed-in request.** Then `getAccount()` reads the same `profiles` row again for the page itself. The same row is fetched twice per request.
- **It stops the pages from being cached**, because the response depends on the session cookie.

### Possible fixes (to plan, not built)
- Narrow the matcher so the proxy runs only where a session is needed (pages under `/me`, `/chat`, `/item/*/claim`, `/found/new`, `/lost/new`) and skip purely public content pages.
- Share the profile read between the proxy and the page, or move the ban check to where the profile is already read.
- The ban rule (A4) must still hold: a banned user must not stay signed in. Whatever changes, the check must stay enforced on the server and in the database, never only in the UI, as `CLAUDE.md` requires.

---

## 8. How to measure properly before and after each fix

Use the same method every time so the numbers can be compared.

1. **From a real phone** (Chrome, mobile data, then LPU Wi-Fi), open `/cdn-cgi/trace` and note `colo=`. Do this on at least two networks.
2. **`curl` timing** from a laptop: 5 runs per page, record connect, handshake, TTFB and total. Pages: `/`, `/item/<a real id>`, `/me`, `/found/new`, `/safety`.
3. **Cloudflare dashboard**: Workers, `wapas`, Observability. Look at Worker wall time and CPU time for the slowest requests. Check for any CPU-limit errors (Cloudflare error 1102), which the free plan can cause on heavy server-rendered pages. I did not see any in this test, but I did not have access to the logs.
4. **Chrome DevTools Network tab** with throttling set to "Fast 4G". Record the time from tapping a link to something appearing on screen. This is the number that skeleton screens improve.
5. **Lighthouse** on `/` in mobile mode, for the standard metrics (LCP, INP, CLS). Skeletons that match the real layout should keep CLS low.

---

## 9. Moving to Azure (planned for later)

The founder wants to move Wapas to Microsoft Azure later, using student credit.

### What Azure would fix
- The long first hop to Marseille (problem 1), by running the app in **Central India (Pune)**, close to students and to the Mumbai database.
- Any Cloudflare free-plan limits on CPU time per request, because a normal Node server has no 10 ms cap.
- Cold starts, if the server is kept always on (for example App Service, or Container Apps with a minimum of one replica).

### What Azure would not fix
Problems 2 to 5. They are in the app code. They must be fixed on any host.

### Things to plan for
- **Build output:** use Next.js `output: "standalone"` and a Docker image, or an App Service Node deployment. The current OpenNext Cloudflare build is not used on Azure.
- **Static assets and photos:** a CDN in front (Azure Front Door or the free Cloudflare proxy in front of Azure) helps. Photos are already sized on the phone, so the load is small.
- **Scheduled work:** `CLAUDE.md` says scheduled work runs from Supabase Cron, which calls `/api/cron/tick`. That keeps working if the new site's URL and `CRON_SECRET` are updated.
- **Keep the app host-neutral:** no Azure-only SDKs in app code. Anything host-specific goes behind a small module, like `lib/email.ts`.
- **Cost:** check the credit's terms and expiry, and set a budget alert so a forgotten resource cannot use it up.
- **Email:** Gmail SMTP works from Azure, but note that some Azure plans block outbound port 25. Wapas uses port 465, which is normally open. Confirm during setup.

---

## 10. Suggested order of work

| Order | Work | Why first |
|---|---|---|
| 1 | Add `loading.tsx` skeletons to the six routes in section 4 | Biggest change to how the app feels, small risk |
| 2 | Run independent queries together (home, item, chat) | Removes whole round trips |
| 3 | Cache blocks, categories and desks; wrap `getAccount` in `cache()` | Removes one stage from most pages |
| 4 | Narrow the proxy matcher and stop reading `profiles` twice | Speeds up public pages and signed-in pages |
| 5 | Move writes that nobody waits for (`markAlertsSeen`, `logActivity`) off the page's critical path | Shortens the time to first byte |
| 6 | Re-measure using section 8 | Confirms each step helped |
| 7 | Azure migration (Central India) | Fixes the remaining network distance |

Each of steps 1 to 5 should be its own small change with `npm run check` passing, and the e2e tests re-run, since several touch auth and the ban rule.

---

## 11. Items that are not verified

- Why exactly Cloudflare routed the Worker through Marseille. It could be the free plan, the `workers.dev` hostname or the ISP used for testing.
- Whether Cloudflare's free-plan CPU limit is being hit on any page. This needs the Observability logs.
- How the numbers look from students' phones. Only one laptop was used for timings.
- Whether the Supabase project's own latency (database load, connection pooling) adds anything. Supabase's logs and advisors were not checked.
