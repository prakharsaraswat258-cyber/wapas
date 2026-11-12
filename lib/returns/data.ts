import "server-only";
import { createClient } from "@/lib/supabase/server";
import { RETURN_COLUMNS, type ReturnRow } from "./rules";

// Server reads for returns, points and badges. The finder and the owner read
// their own returns (RLS); points and badges are written only by
// confirm_return; the public count is owner-confirmed returns only.

/** The handover for one approved claim, or null when nobody has marked it yet. */
export async function getReturnForClaim(claimId: string): Promise<ReturnRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("returns").select(RETURN_COLUMNS).eq("claim_id", claimId).maybeSingle();
  if (error) throw error;
  return data;
}

/** The public number on the feed (promise 5). Null when it can't be read, so nothing is shown. */
export async function getReturnCount(): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_return_count");
  if (error) {
    console.error("return count failed:", error.message);
    return null;
  }
  return data;
}

export type MyReturn = {
  id: string;
  owner_confirmed_at: string;
  points_given: number;
  badge_level: number | null;
  /** Null once the post has been deleted (the return still counts). */
  category_id: string | null;
  block_id: string | null;
};

export type MyPoints = {
  points: number;
  /** B-4's "Show me on the Returners list", repeated on the Points tab. */
  onReturnersList: boolean;
  badges: { level: number; earned_at: string }[];
  returns: MyReturn[];
};

/** Me → Points & badges: my points, badges and confirmed returns as the finder. */
export async function getMyPoints(userId: string): Promise<MyPoints> {
  const supabase = await createClient();
  const [profile, badges, returns] = await Promise.all([
    supabase.from("profiles").select("points, on_returners_list").eq("id", userId).single(),
    supabase.from("badges").select("level, earned_at").eq("person_id", userId).order("level"),
    supabase
      .from("returns")
      .select("id, owner_confirmed_at, points_given, badge_level, found_posts(category_id, block_id)")
      .eq("finder_id", userId)
      .not("owner_confirmed_at", "is", null)
      .is("removed_at", null)
      .order("owner_confirmed_at", { ascending: false })
      .limit(100),
  ]);
  if (profile.error) throw profile.error;
  if (badges.error) throw badges.error;
  if (returns.error) throw returns.error;
  return {
    points: profile.data.points,
    onReturnersList: profile.data.on_returners_list,
    badges: badges.data,
    returns: returns.data.map((r) => ({
      id: r.id,
      owner_confirmed_at: r.owner_confirmed_at!,
      points_given: r.points_given,
      badge_level: r.badge_level,
      category_id: r.found_posts?.category_id ?? null,
      block_id: r.found_posts?.block_id ?? null,
    })),
  };
}

export type Returner = { firstName: string; badge: number | null; returns: number };

/**
 * R4: this month's and last month's Returners (months in Asia/Kolkata). Only
 * people who opted in, with owner-confirmed returns that earned points, weren't
 * removed and weren't on sample posts;
 * first name, highest badge and count only. Sorted by count, then earliest
 * return (the database orders them).
 */
export async function getReturners(): Promise<{ thisMonth: Returner[]; lastMonth: Returner[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_returners");
  if (error) throw error;
  const rows = data.map((r) => ({ month: r.month, firstName: r.first_name, badge: r.badge_level, returns: r.return_count }));
  const pick = (month: string) => rows.filter((r) => r.month === month).map(({ month: _month, ...rest }) => rest);
  return { thisMonth: pick("this"), lastMonth: pick("last") };
}
