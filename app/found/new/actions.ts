"use server";

import { logActivity } from "@/lib/activity";
import { getAccount } from "@/lib/auth/account";
import { getActiveMember } from "@/lib/auth/guard";
import { isProfileComplete } from "@/lib/auth/profile";
import { isHandover, type Handover } from "@/lib/found/post-rules";
import { PHOTO_BUCKET } from "@/lib/found/data";
import { pushAfterResponse } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// The user always comes from the verified session, never from the arguments.
// The photos are already uploaded by the phone (to the user's own folder,
// under the post id); create_found_post checks they're there and creates the
// post and its hidden answer in one transaction, under RLS.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// A posting time update is accepted only shortly after the post was made.
const TIMER_WINDOW_MS = 15 * 60 * 1000;
// Upper bound on what the timer can claim (a day): anything above is a broken clock.
const MAX_SECONDS = 24 * 60 * 60;

export type PublishInput = {
  postId: string;
  categoryId: string;
  blockId: string;
  roomSpot: string;
  itemName: string;
  status: Handover;
  deskId: string | null;
  question: string;
  answer: string;
  idInitial: string;
  secondsToPost: number;
};

export type PublishResult =
  | { ok: true; shortId: string; firstName: string; toldPeople: number }
  | { ok: false; reason: "signed_out" | "banned" | "invalid" | "failed"; error: string };

const asText = (value: unknown) => (typeof value === "string" ? value : "");
// The generated RPC types mark every argument as required text; null is how
// "no desk" reaches the function.
const noUuid = null as unknown as string;

export async function publishFoundPost(input: PublishInput): Promise<PublishResult> {
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile)) {
    return { ok: false, reason: "signed_out", error: "Sign in to post." };
  }
  if (account.profile?.status === "banned") {
    return { ok: false, reason: "banned", error: "This account can't post." };
  }
  if (
    !UUID.test(asText(input?.postId)) ||
    !UUID.test(asText(input.categoryId)) ||
    !UUID.test(asText(input.blockId)) ||
    !isHandover(input.status) ||
    (input.deskId !== null && !UUID.test(asText(input.deskId))) ||
    !Number.isInteger(input.secondsToPost) ||
    input.secondsToPost < 0 ||
    input.secondsToPost > MAX_SECONDS
  ) {
    return { ok: false, reason: "invalid", error: "Something in the form didn't come through. Try again." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_found_post", {
    p_id: input.postId,
    p_category_id: input.categoryId,
    p_block_id: input.blockId,
    p_room_spot: asText(input.roomSpot),
    p_status: input.status,
    p_desk_id: input.status === "at_desk" && input.deskId ? input.deskId : noUuid,
    p_hidden_question: asText(input.question),
    p_answer: asText(input.answer),
    p_id_initial: asText(input.idInitial),
    p_seconds_to_post: input.secondsToPost,
    p_item_name: asText(input.itemName),
  });

  let shortId = data?.[0]?.post_short_id ?? null;
  if (error) {
    // 23505: a retry after a lost response. The post is already there.
    if (error.code === "23505") {
      const { data: existing } = await supabase
        .from("found_posts")
        .select("short_id")
        .eq("id", input.postId)
        .maybeSingle();
      shortId = existing?.short_id ?? null;
    }
    if (!shortId) {
      // 23514: a rule in create_found_post; its message is written for the finder.
      if (error.code === "23514") return { ok: false, reason: "invalid", error: error.message };
      console.error("create_found_post failed:", error.code, error.message);
      return { ok: false, reason: "failed", error: "That didn't post. Try again." };
    }
  } else if (shortId) {
    await removePublicCopyOfPrivatePhoto(supabase, account.id, input.postId);
    await logActivity(
      account.id,
      "post_found",
      { short_id: shortId, status: input.status, seconds_to_post: input.secondsToPost },
      { type: "found_post", id: input.postId },
    );
  }
  if (!shortId) return { ok: false, reason: "failed", error: "That didn't post. Try again." };

  // Rule L4: the database matched the post to open lost reports as it went in
  // and wrote an alert for each owner. Push those now, and tell the finder how many.
  pushAfterResponse();
  const { data: told, error: toldError } = await supabase.rpc("count_post_matches", { p_post_id: input.postId });
  if (toldError) console.error("count_post_matches failed:", toldError.code, toldError.message);

  return { ok: true, shortId, firstName: account.profile!.first_name!, toldPeople: told ?? 0 };
}

/** Backstop for rule PO2: once posted, a private (ID-card) photo has no copy in the public bucket. */
async function removePublicCopyOfPrivatePhoto(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  postId: string,
) {
  const { data } = await supabase.from("found_posts").select("photo_is_private").eq("id", postId).maybeSingle();
  if (!data?.photo_is_private) return;
  const { error } = await createAdminClient()
    .storage.from(PHOTO_BUCKET)
    .remove([`${userId}/${postId}.jpg`, `${userId}/${postId}-thumb.jpg`]);
  if (error) console.error("Public copy cleanup failed:", error.message);
}

/**
 * The timer stops when the server confirms the post, which is after the post
 * was sent with its time so far. This stores the final, slightly larger number.
 * It can only raise the stored time, only on the finder's own post, and only
 * just after posting.
 */
export async function finishPostTimer(postId: string, seconds: number): Promise<boolean> {
  const account = await getActiveMember();
  if (!account) return false;
  if (!UUID.test(asText(postId)) || !Number.isInteger(seconds) || seconds < 0 || seconds > MAX_SECONDS) return false;
  const { data, error } = await createAdminClient()
    .from("found_posts")
    .update({ seconds_to_post: seconds })
    .eq("id", postId)
    .eq("finder_id", account.id)
    .lt("seconds_to_post", seconds)
    .gte("created_at", new Date(Date.now() - TIMER_WINDOW_MS).toISOString())
    .select("id");
  if (error) {
    console.error("finishPostTimer failed:", error.message);
    return false;
  }
  return (data?.length ?? 0) > 0;
}
