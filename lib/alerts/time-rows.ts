import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  CLAIM_REMIND_FIRST_HOURS,
  COLLECT_REMIND_HOURS,
  LOST_REMIND_DAYS_BEFORE,
  NUDGE_FIRST_DAYS,
  NUDGE_SECOND_DAYS,
  OPEN_STATUSES,
  RETURN_CONFIRM_DAYS,
  type TimeRows,
} from "@/lib/rules/time";

// The tick's reads for the time limits (phase 10). Each query is a cheap,
// indexed superset of what may be due; lib/rules/time.ts decides exactly.
// Rows come from the service-role client (server only).

type Admin = SupabaseClient<Database>;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const LIMIT = 500;

/** Test-only scope: just these posts (and their claims and returns) and reports. */
export type TimeScope = { foundPostIds?: string[]; lostReportIds?: string[] } | null;

function before(now: Date, span: number): string {
  return new Date(now.getTime() - span).toISOString();
}

function fail(what: string, message: string): never {
  throw new Error(`tick: reading ${what} failed: ${message}`);
}

export async function loadTimeRows(admin: Admin, now: Date, scope: TimeScope = null): Promise<TimeRows> {
  const postIds = scope ? (scope.foundPostIds ?? []) : null;
  const reportIds = scope ? (scope.lostReportIds ?? []) : null;
  const none = (ids: string[] | null) => ids !== null && ids.length === 0;
  const nowIso = now.toISOString();

  const postColumns = "id, status, finder_id, created_at, closes_at, nudged_day7_at, nudged_day30_at";

  async function closingPosts() {
    if (none(postIds)) return [];
    let q = admin.from("found_posts").select(postColumns).in("status", [...OPEN_STATUSES]).lte("closes_at", nowIso).limit(LIMIT);
    if (postIds) q = q.in("id", postIds);
    const { data, error } = await q;
    if (error) fail("closing posts", error.message);
    return data ?? [];
  }

  async function nudgePosts() {
    if (none(postIds)) return [];
    let q = admin
      .from("found_posts")
      .select(postColumns)
      .eq("status", "with_finder")
      .not("finder_id", "is", null)
      .lte("created_at", before(now, NUDGE_FIRST_DAYS * DAY))
      .or(`nudged_day7_at.is.null,and(nudged_day30_at.is.null,created_at.lte.${before(now, NUDGE_SECOND_DAYS * DAY)})`)
      .limit(LIMIT);
    if (postIds) q = q.in("id", postIds);
    const { data, error } = await q;
    if (error) fail("posts to nudge", error.message);
    return data ?? [];
  }

  async function pendingClaims() {
    if (none(postIds)) return [];
    // The clock starts at created_at or later (a follow-up answer), so this is a superset.
    let q = admin
      .from("claims")
      .select(
        "id, found_post_id, status, created_at, follow_up_answered_at, reminded_24h_at, reminded_72h_at, found_posts!inner(status, finder_id)",
      )
      .eq("status", "pending")
      .eq("found_posts.status", "with_finder")
      .lte("created_at", before(now, CLAIM_REMIND_FIRST_HOURS * HOUR))
      .limit(LIMIT * 2);
    if (postIds) q = q.in("found_post_id", postIds);
    const { data, error } = await q;
    if (error) fail("pending claims", error.message);
    return (data ?? []).map(({ found_posts: post, ...claim }) => ({
      ...claim,
      post_status: post.status,
      post_has_finder: post.finder_id !== null,
    }));
  }

  async function approvals() {
    if (none(postIds)) return [];
    let q = admin
      .from("claims")
      .select("id, approved_at, collect_reminded_at, found_posts!inner(status), returns(id)")
      .eq("status", "approved")
      .eq("found_posts.status", "claimed")
      .lte("approved_at", before(now, COLLECT_REMIND_HOURS * HOUR))
      .limit(LIMIT);
    if (postIds) q = q.in("found_post_id", postIds);
    const { data, error } = await q;
    if (error) fail("approved claims", error.message);
    return (data ?? [])
      .filter((c) => c.approved_at !== null)
      .map((c) => {
        const ret = c.returns as unknown;
        return {
          id: c.id,
          approved_at: c.approved_at as string,
          collect_reminded_at: c.collect_reminded_at,
          post_status: c.found_posts.status,
          has_return: Array.isArray(ret) ? ret.length > 0 : ret !== null,
        };
      });
  }

  async function unconfirmedReturns() {
    if (none(postIds)) return [];
    let q = admin
      .from("returns")
      .select("id, marked_at, owner_confirmed_at, disputed, removed_at, found_posts!inner(status)")
      .is("owner_confirmed_at", null)
      .eq("disputed", false)
      .is("removed_at", null)
      .eq("found_posts.status", "claimed")
      .lte("marked_at", before(now, RETURN_CONFIRM_DAYS * DAY))
      .limit(LIMIT);
    if (postIds) q = q.in("found_post_id", postIds);
    const { data, error } = await q;
    if (error) fail("unconfirmed returns", error.message);
    return (data ?? []).map(({ found_posts: post, ...ret }) => ({ ...ret, post_status: post.status }));
  }

  async function lostReports() {
    if (none(reportIds)) return [];
    let q = admin
      .from("lost_reports")
      .select("id, status, expires_at, reminded_at")
      .eq("status", "open")
      .lte("expires_at", new Date(now.getTime() + LOST_REMIND_DAYS_BEFORE * DAY).toISOString())
      .limit(LIMIT);
    if (reportIds) q = q.in("id", reportIds);
    const { data, error } = await q;
    if (error) fail("lost reports", error.message);
    return data ?? [];
  }

  const [closing, nudging, claims, approved, returns, reports] = await Promise.all([
    closingPosts(),
    nudgePosts(),
    pendingClaims(),
    approvals(),
    unconfirmedReturns(),
    lostReports(),
  ]);
  // A post can be in both lists (closing and nudge-due); the rules close it.
  const posts = new Map([...nudging, ...closing].map((p) => [p.id, p]));
  return { posts: [...posts.values()], claims, approvals: approved, returns, lostReports: reports };
}
