// Demo data for the CP7 showcase: shared by seed-demo and clear-demo.
//
// How demo rows are marked: the schema has no is_demo column, so every demo row
// belongs to a demo account. A demo account has BOTH an address matching
// DEMO_EMAIL (demo-finder-N / demo-owner-N @example.test, a domain that never
// receives mail) AND app_metadata.wapas_demo = true (only the service role can set
// app_metadata). clear-demo deletes exactly those accounts' rows and nothing else.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../lib/database.types";
import { requireEnv } from "./env";
import { fetchWithRetry } from "./seed-sample";

export type Admin = SupabaseClient<Database>;

export const DEMO_EMAIL = /^demo-(finder|owner)-\d+@example\.test$/;
export const DEMO_FLAG = "wapas_demo";
export const BUCKETS = ["found-photos", "found-photos-private"] as const;

/** Prints which database a demo script is about to touch, and refuses without --yes. */
export function demoTarget(action: string): { url: string; host: string } {
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const host = new URL(url).host;
  console.log(`${action} on ${host} (the database behind the live app).`);
  if (!process.argv.includes("--yes")) {
    console.log("Nothing changed. Run again with --yes to go ahead.");
    process.exit(2);
  }
  return { url, host };
}

export function adminClient(url: string): Admin {
  return createClient<Database>(url, requireEnv("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  });
}

/** Every demo account: both markers must match. */
export async function listDemoUsers(admin: Admin) {
  const users: { id: string; email: string }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) {
      if (u.email && DEMO_EMAIL.test(u.email) && u.app_metadata?.[DEMO_FLAG] === true) {
        users.push({ id: u.id, email: u.email });
      }
    }
    if (data.users.length < 1000) break;
  }
  return users;
}

/**
 * Deletes every demo row: returns, founder alerts and activity rows that point at
 * demo accounts or demo posts, the demo photos, then the demo accounts (which
 * cascades to their profiles, posts, hidden answers, claims, messages, lost
 * reports, matches, notifications and badges). Real users' rows are never touched.
 */
export async function clearDemo(admin: Admin) {
  const users = await listDemoUsers(admin);
  const ids = users.map((u) => u.id);
  if (ids.length === 0) return { users: 0, posts: 0, returns: 0, photos: 0 };

  const { data: posts, error: postsError } = await admin.from("found_posts").select("id").in("finder_id", ids);
  if (postsError) throw postsError;
  const postIds = posts.map((p) => p.id);

  // Returns keep their row (set null) when an account goes, so they go first.
  let returns = 0;
  for (const column of ["finder_id", "owner_id"] as const) {
    const { data, error } = await admin.from("returns").delete().in(column, ids).select("id");
    if (error) throw error;
    returns += data.length;
  }
  if (postIds.length > 0) {
    const { data, error } = await admin.from("returns").delete().in("found_post_id", postIds).select("id");
    if (error) throw error;
    returns += data.length;
    const { error: alertError } = await admin.from("founder_alerts").delete().in("found_post_id", postIds);
    if (alertError) throw alertError;
  }
  // The activity log is server-only; if this key may not delete from it, say so and go on.
  const { error: logError } = await admin.from("activity_log").delete().in("actor_id", ids);
  if (logError) console.warn(`Activity log rows for demo accounts were left (${logError.message}).`);

  // Photos live in each finder's own folder: <user id>/<post id>.jpg.
  let photos = 0;
  for (const bucket of BUCKETS) {
    for (const id of ids) {
      const { data: files, error } = await admin.storage.from(bucket).list(id, { limit: 1000 });
      if (error) throw error;
      if (files.length > 0) {
        const { error: removeError } = await admin.storage.from(bucket).remove(files.map((f) => `${id}/${f.name}`));
        if (removeError) throw removeError;
        photos += files.length;
      }
    }
  }

  for (const id of ids) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw error;
  }
  return { users: ids.length, posts: postIds.length, returns, photos };
}
