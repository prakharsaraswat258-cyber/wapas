import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { PublicPost } from "@/lib/found/data";

// Server reads for lost reports. Public reads (search, "Looking for") return
// found posts' public columns and counts only; a lost-report description comes
// back only to its owner (RLS on lost_reports).

export type LookingFor = { category_id: string; block_id: string; lost_from: string; lost_to: string; people: number };

export type MyLostReport = {
  id: string;
  category_id: string;
  lost_from: string;
  lost_to: string;
  description: string | null;
  status: "open" | "found" | "closed" | "expired";
  created_at: string;
  expires_at: string;
  closed_at: string | null;
  block_ids: string[];
};

export type LostMatch = PublicPost & { lost_report_id: string };

/** O-1 search (L3 + D4): open posts near the chosen blocks, newest first. Works signed out. */
export async function searchFoundPosts(input: {
  categoryId: string;
  blockIds: string[];
  from: string;
  to: string;
}): Promise<PublicPost[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_found_posts", {
    p_category_id: input.categoryId,
    p_block_ids: input.blockIds,
    p_lost_from: input.from,
    p_lost_to: input.to,
  });
  if (error) throw error;
  return (data ?? []) as PublicPost[];
}

/** "Looking for" (L6): category, block, days and a count. Nothing else. */
export async function getLookingFor(): Promise<LookingFor[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_looking_for");
  if (error) throw error;
  return (data ?? []) as LookingFor[];
}

/** My lost reports, newest first, with their blocks. */
export async function getMyLostReports(userId: string): Promise<MyLostReport[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lost_reports")
    .select(
      "id, category_id, lost_from, lost_to, description, status, created_at, expires_at, closed_at, lost_report_blocks(block_id)",
    )
    .eq("owner_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return data.map(({ lost_report_blocks, ...report }) => ({
    ...report,
    status: report.status as MyLostReport["status"],
    block_ids: lost_report_blocks.map((b) => b.block_id),
  }));
}

/** Open posts that fit my open reports right now, minus ones I said aren't mine. */
export async function getMyLostMatches(): Promise<LostMatch[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_lost_matches");
  if (error) throw error;
  return (data ?? []) as LostMatch[];
}
