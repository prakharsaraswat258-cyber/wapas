"use server";

import { refresh } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import { logActivity } from "@/lib/activity";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { claimLimitLine, sentLine } from "@/lib/claims/present";
import { nearestDesk } from "@/lib/desks";
import { formatDate } from "@/lib/format/time";
import { getFreshReferenceData } from "@/lib/found/data";
import { pushAfterResponse } from "@/lib/notify";
import { createClient } from "@/lib/supabase/server";

// Claim state changes (rules C1-C3). Every one goes through a database
// function with the user's session; the functions check who may do what, so
// these actions only pass the request on and turn the answer into words.

export type ActionResult = { ok: boolean; message: string | null; error: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHORT_ID = /^[a-z0-9]{8}$/;

const ok = (message: string | null = null): ActionResult => ({ ok: true, message, error: null });
const fail = (error: string): ActionResult => ({ ok: false, message: null, error });

async function member() {
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile) || account.profile?.status !== "active") return null;
  return account;
}

/** Messages raised by the claim functions are written for people; anything else isn't. */
function explain(error: PostgrestError, fallback: string): ActionResult {
  if (error.code === "23514" || error.code === "P0002") return fail(error.message);
  if (error.code === "42501") return fail("You're signed out. Sign in again.");
  console.error("claim action failed:", error.code, error.message);
  return fail(fallback);
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

export async function sendClaim(shortId: string, answer: string, note: string): Promise<ActionResult> {
  if (!(await member())) return fail("You're signed out. Sign in again.");
  if (!SHORT_ID.test(shortId)) return fail("That item isn't here any more.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_claim", {
    p_short_id: shortId,
    p_answer: text(answer),
    p_note: text(note),
  });
  if (error) return explain(error, "That didn't send. Try again.");
  const result = data?.[0];
  if (!result) return fail("That didn't send. Try again.");
  if (result.outcome === "limit" || result.outcome === "paused") {
    pushAfterResponse();
    refresh();
    return fail(claimLimitLine(formatDate(result.paused_until)));
  }
  const { data: question } = await supabase.rpc("get_claim_question", { p_short_id: shortId });
  pushAfterResponse();
  refresh();
  return ok(sentLine(question?.[0]?.finder_first_name ?? "the finder"));
}

export async function withdrawClaim(claimId: string): Promise<ActionResult> {
  if (!(await getAccount())) return fail("You're signed out. Sign in again.");
  if (!UUID.test(claimId)) return fail("Something went wrong. Try again.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_claim", { p_claim_id: claimId });
  if (error) return explain(error, "That didn't withdraw. Try again.");
  pushAfterResponse();
  refresh();
  return ok("Withdrawn.");
}

export async function answerFollowUp(claimId: string, answer: string): Promise<ActionResult> {
  if (!(await member())) return fail("You're signed out. Sign in again.");
  if (!UUID.test(claimId)) return fail("Something went wrong. Try again.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_follow_up", { p_claim_id: claimId, p_answer: text(answer) });
  if (error) return explain(error, "That didn't send. Try again.");
  pushAfterResponse();
  refresh();
  return ok("Sent.");
}

export async function approveClaim(claimId: string): Promise<ActionResult> {
  if (!(await member())) return fail("You're signed out. Sign in again.");
  if (!UUID.test(claimId)) return fail("Something went wrong. Try again.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_claim", { p_claim_id: claimId });
  if (error) return explain(error, "That didn't save. Try again.");
  pushAfterResponse();
  refresh();
  return ok("Done. We've told them.");
}

export async function rejectClaim(claimId: string): Promise<ActionResult> {
  if (!(await member())) return fail("You're signed out. Sign in again.");
  if (!UUID.test(claimId)) return fail("Something went wrong. Try again.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_claim", { p_claim_id: claimId });
  if (error) return explain(error, "That didn't save. Try again.");
  pushAfterResponse();
  refresh();
  return ok("Done. We've let them know kindly.");
}

export async function askFollowUp(claimId: string, question: string): Promise<ActionResult> {
  if (!(await member())) return fail("You're signed out. Sign in again.");
  if (!UUID.test(claimId)) return fail("Something went wrong. Try again.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("ask_follow_up", { p_claim_id: claimId, p_question: text(question) });
  if (error) return explain(error, "That didn't send. Try again.");
  pushAfterResponse();
  refresh();
  return ok("Asked. We'll tell you when they answer.");
}

/**
 * "Can't tell?" (rule C3): the finder drops it at the block's nearest desk.
 * The status change declines open claims with a note naming the desk.
 */
export async function dropAtNearestDesk(postId: string): Promise<ActionResult> {
  const account = await member();
  if (!account) return fail("You're signed out. Sign in again.");
  if (!UUID.test(postId)) return fail("Something went wrong. Try again.");
  const supabase = await createClient();
  const { data: post } = await supabase
    .from("found_posts")
    .select("block_id, room_spot")
    .eq("id", postId)
    .eq("finder_id", account.id)
    .maybeSingle();
  if (!post) return fail("That post isn't yours or is gone.");
  const { blocks, desks } = await getFreshReferenceData();
  const block = blocks.find((b) => b.id === post.block_id);
  const desk = block ? nearestDesk(block, blocks, desks) : null;
  if (!desk) return fail("That block has no listed desk.");
  const { error } = await supabase.rpc("update_found_post", {
    p_id: postId,
    p_room_spot: post.room_spot ?? "",
    p_status: "at_desk",
    p_desk_id: desk.id,
    p_hidden_question: "",
    p_answer: "",
  });
  if (error) return explain(error, "That didn't save. Try again.");
  await logActivity(account.id, "post_edited", { status: "at_desk", via: "cant_tell" }, { type: "found_post", id: postId });
  pushAfterResponse();
  refresh();
  return ok(`Thanks. It's now at ${desk.name}.`);
}

/**
 * Opening the inbox marks what it showed as read (rule N1). Only alerts up to
 * the newest one on screen: one that arrives while the page loads stays unread.
 */
export async function markInboxRead(newestShown: string): Promise<void> {
  const account = await getAccount();
  if (!account || Number.isNaN(Date.parse(newestShown))) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", account.id)
    .is("read_at", null)
    .lte("created_at", newestShown);
  if (error) console.error("mark inbox read failed:", error.message);
}
