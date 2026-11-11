"use server";

import { refresh } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { pushAfterResponse } from "@/lib/notify";
import { cleanThankYou } from "@/lib/returns/rules";
import { createClient } from "@/lib/supabase/server";

// The handover (rules RT1-RT4, R1-R3). Every change goes through a database
// function with the user's session; the functions decide who may do what and
// award points, so these actions only pass the request on.

export type ReturnActionResult = { ok: boolean; error: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const ok: ReturnActionResult = { ok: true, error: null };
const fail = (error: string): ReturnActionResult => ({ ok: false, error });

async function member() {
  const account = await getAccount();
  return account && isProfileComplete(account.profile) && account.profile?.status === "active" ? account : null;
}

/** Messages raised by the return functions are written for people; anything else isn't. */
function explain(error: PostgrestError, fallback: string): ReturnActionResult {
  if (error.code === "23514" || error.code === "P0002") return fail(error.message);
  if (error.code === "42501") return fail("You're signed out. Sign in again.");
  console.error("return action failed:", error.code, error.message);
  return fail(fallback);
}

async function run(claimId: string, call: () => PromiseLike<{ error: PostgrestError | null }>, fallback: string) {
  if (!(await member())) return fail("You're signed out. Sign in again.");
  if (!UUID.test(claimId)) return fail("Something went wrong. Try again.");
  const { error } = await call();
  if (error) return explain(error, fallback);
  pushAfterResponse();
  refresh();
  return ok;
}

/** Either side taps "returned" (RT1). From the owner this is the confirmation. */
export async function markReturned(claimId: string): Promise<ReturnActionResult> {
  const supabase = await createClient();
  return run(claimId, () => supabase.rpc("mark_returned", { p_claim_id: claimId }), "That didn't save. Try again.");
}

/** The owner: "Got it back" (RT2). A second tap changes nothing. */
export async function confirmReturn(claimId: string): Promise<ReturnActionResult> {
  const supabase = await createClient();
  return run(claimId, () => supabase.rpc("confirm_return", { p_claim_id: claimId }), "That didn't save. Try again.");
}

/** The owner: "Not yet" after the finder said it's back (RT4). */
export async function disputeReturn(claimId: string): Promise<ReturnActionResult> {
  const supabase = await createClient();
  return run(claimId, () => supabase.rpc("dispute_return", { p_claim_id: claimId }), "That didn't send. Try again.");
}

export async function sendThankYou(claimId: string, text: string): Promise<ReturnActionResult> {
  const supabase = await createClient();
  const clean = cleanThankYou(typeof text === "string" ? text : "");
  return run(
    claimId,
    () => supabase.rpc("send_thank_you", { p_claim_id: claimId, p_text: clean }),
    "That didn't send. Try again.",
  );
}
