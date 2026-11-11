import "server-only";
import { createClient } from "@/lib/supabase/server";
import { PRIVATE_PHOTO_BUCKET, photoUrl } from "@/lib/found/data";

// Server reads for claims and the inbox, all with the signed-in user's session.
// The database functions return first names only (rule P1) and never the
// hidden answer to a claimant.

/** One of my claims, with the public side of its post (get_my_claims). */
export type MyClaim = {
  id: string;
  found_post_id: string;
  short_id: string;
  category_id: string;
  block_id: string;
  room_spot: string | null;
  post_status: string;
  desk_id: string | null;
  closes_at: string;
  /** Null for an ID card until my claim is approved. */
  photo_path: string | null;
  thumb_path: string | null;
  photo_is_private: boolean;
  answer: string;
  note: string | null;
  follow_up_question: string | null;
  follow_up_answer: string | null;
  status: string;
  attempt: number;
  decision_note: string | null;
  created_at: string;
  decided_at: string | null;
  finder_first_name: string;
};

/** A claim on one of my posts, as the finder sees it (get_post_claims). */
export type ClaimOnMyPost = {
  id: string;
  claimant_first_name: string;
  answer: string;
  note: string | null;
  follow_up_question: string | null;
  follow_up_answer: string | null;
  status: string;
  attempt: number;
  created_at: string;
  decided_at: string | null;
  /**
   * The claimant's private lost-report description, only when the report and
   * its text were written before the post ("Written before they saw your photo").
   */
  written_before: string | null;
};

export type ClaimQuestion = {
  is_own: boolean;
  is_id_card: boolean;
  question: string | null;
  finder_first_name: string | null;
};

const SHORT_ID = /^[a-z0-9]{8}$/;

/** My claims, newest first; with a short id, only my claims on that item. */
export async function getMyClaims(shortId?: string): Promise<MyClaim[]> {
  if (shortId !== undefined && !SHORT_ID.test(shortId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_claims", shortId ? { p_short_id: shortId } : {});
  if (error) throw error;
  return (data ?? []) as MyClaim[];
}

/** The finder's question for a claim, or null when the item can't be claimed in the app. */
export async function getClaimQuestion(shortId: string): Promise<ClaimQuestion | null> {
  if (!SHORT_ID.test(shortId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_claim_question", { p_short_id: shortId });
  if (error) throw error;
  return ((data ?? [])[0] as ClaimQuestion | undefined) ?? null;
}

/** Every claim on one of my posts, oldest first. Empty for anyone but the finder. */
export async function getClaimsOnMyPost(postId: string): Promise<ClaimOnMyPost[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_post_claims", { p_post_id: postId });
  if (error) throw error;
  return (data ?? []) as ClaimOnMyPost[];
}

/** My claim limits: open and recent claims anywhere, and any pause (rule C2). */
export async function getMyClaimLimitState(userId: string) {
  const supabase = await createClient();
  const [claims, profile] = await Promise.all([
    supabase.from("claims").select("status, decided_at").eq("claimant_id", userId).limit(500),
    supabase.from("profiles").select("claims_paused_until").eq("id", userId).maybeSingle(),
  ]);
  if (claims.error) throw claims.error;
  if (profile.error) throw profile.error;
  return { claims: claims.data, pausedUntil: profile.data?.claims_paused_until ?? null };
}

/**
 * The item photo for a claimant. ID-card photos come from the private bucket
 * through a short-lived signed URL, which storage allows only once the claim
 * is approved (rule PO2).
 */
export async function claimPhotoUrl(claim: Pick<MyClaim, "photo_path" | "photo_is_private" | "status">) {
  if (!claim.photo_path) return null;
  if (!claim.photo_is_private) return photoUrl(claim.photo_path);
  if (claim.status !== "approved") return null;
  const supabase = await createClient();
  const { data } = await supabase.storage.from(PRIVATE_PHOTO_BUCKET).createSignedUrl(claim.photo_path, 60 * 10);
  return data?.signedUrl ?? null;
}

export type InboxItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  created_at: string;
  read_at: string | null;
};

/** My inbox, newest first (rule N1: every alert lands here). */
export async function getInbox(userId: string): Promise<InboxItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, type, title, body, link, created_at, read_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return data;
}
