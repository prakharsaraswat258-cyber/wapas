"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { logActivity } from "@/lib/activity";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { nearestDesk } from "@/lib/desks";
import { getFreshReferenceData, PHOTO_BUCKET, PRIVATE_PHOTO_BUCKET } from "@/lib/found/data";
import { isHandover } from "@/lib/found/post-rules";
import { pushAfterResponse } from "@/lib/notify";
import { createClient } from "@/lib/supabase/server";
import { formatShortDate } from "@/lib/format/time";

// Finder actions on their own posts (F31: edit, close, delete). All go through
// RLS with the user's session; the policies allow only the finder, and only
// open statuses or a close.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const noUuid = null as unknown as string;

export type EditState = { message: string | null; error: string | null };

async function finder() {
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile)) return null;
  if (account.profile?.status === "banned") redirect("/banned");
  return account;
}

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");

export async function editFoundPost(_prev: EditState, formData: FormData): Promise<EditState> {
  const account = await finder();
  if (!account) return { message: null, error: "You're signed out. Sign in again." };
  const id = text(formData.get("id"));
  const status = text(formData.get("status"));
  if (!UUID.test(id) || !isHandover(status)) return { message: null, error: "Pick where it is now." };

  const supabase = await createClient();
  const { data: post } = await supabase
    .from("found_posts")
    .select("block_id")
    .eq("id", id)
    .eq("finder_id", account.id)
    .maybeSingle();
  if (!post) return { message: null, error: "That post isn't yours or is gone." };

  // "Left at a desk" always means the block's nearest listed desk (same as posting).
  const { blocks, desks } = await getFreshReferenceData();
  const block = blocks.find((b) => b.id === post.block_id);
  const desk = block ? nearestDesk(block, blocks, desks) : null;
  if (status === "at_desk" && !desk) return { message: null, error: "That block has no listed desk." };

  const { error } = await supabase.rpc("update_found_post", {
    p_id: id,
    p_room_spot: text(formData.get("room_spot")),
    p_status: status,
    p_desk_id: status === "at_desk" && desk ? desk.id : noUuid,
    p_hidden_question: text(formData.get("question")),
    p_answer: text(formData.get("answer")),
  });
  if (error) {
    if (error.code === "23514") return { message: null, error: error.message };
    console.error("update_found_post failed:", error.code, error.message);
    return { message: null, error: "That didn't save. Try again." };
  }
  await logActivity(account.id, "post_edited", { status }, { type: "found_post", id });
  pushAfterResponse();
  refresh();
  return { message: "Saved.", error: null };
}

export type CloseReason = "returned_another_way" | "no_longer_have";

/** Close: the post leaves the feed. Never counted as a return (brand promise 5). */
export async function closeFoundPost(id: string, reason: CloseReason): Promise<EditState> {
  const account = await finder();
  if (!account) return { message: null, error: "You're signed out. Sign in again." };
  if (!UUID.test(id) || (reason !== "returned_another_way" && reason !== "no_longer_have")) {
    return { message: null, error: "Something went wrong. Try again." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("found_posts")
    .update({ status: "unclaimed_closed" })
    .eq("id", id)
    .eq("finder_id", account.id)
    .select("id");
  if (error || !data?.length) return { message: null, error: "That didn't close. Try again." };
  await logActivity(account.id, "post_closed", { reason }, { type: "found_post", id });
  pushAfterResponse();
  refresh();
  return { message: "Closed. Thanks for letting us know.", error: null };
}

/** Delete for good (F31), photos included. */
export async function deleteFoundPost(id: string): Promise<EditState> {
  const account = await finder();
  if (!account) return { message: null, error: "You're signed out. Sign in again." };
  if (!UUID.test(id)) return { message: null, error: "Something went wrong. Try again." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("found_posts")
    .delete()
    .eq("id", id)
    .eq("finder_id", account.id)
    .select("short_id, photo_path, thumb_path, photo_is_private");
  if (error || !data?.length) return { message: null, error: "That didn't delete. Try again." };

  const removed = data[0];
  const paths = [removed.photo_path, removed.thumb_path].filter((p): p is string => Boolean(p));
  // Both buckets: a photo may have been uploaded to the other one on an earlier try.
  for (const bucket of paths.length ? [PHOTO_BUCKET, PRIVATE_PHOTO_BUCKET] : []) {
    const { error: storageError } = await supabase.storage.from(bucket).remove(paths);
    if (storageError) console.error(`Photo delete from ${bucket} failed:`, storageError.message);
  }
  pushAfterResponse();
  await logActivity(account.id, "post_deleted", { short_id: removed.short_id }, { type: "found_post", id });
  redirect("/me");
}

// ---------------------------------------------------------------------------
// "Still have it?" (phase 10, rule E1; also after claims time out, C4b)
// ---------------------------------------------------------------------------

/** "Keep it 7 more days": back in the recent feed, and the "not responding" tag goes. */
export async function keepFoundPost(id: string): Promise<EditState> {
  const account = await finder();
  if (!account) return { message: null, error: "You're signed out. Sign in again." };
  if (!UUID.test(id)) return { message: null, error: "Something went wrong. Try again." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("keep_found_post", { p_post_id: id });
  if (error) {
    if (error.code === "23514") return { message: null, error: error.message };
    console.error("keep_found_post failed:", error.code, error.message);
    return { message: null, error: "That didn't save. Try again." };
  }
  refresh();
  return { message: `Thanks. It's back in the feed until ${formatShortDate(data)}.`, error: null };
}

/** "I dropped it at [desk]": the block's nearest listed desk, as when posting. Open claims end with the desk named. */
export async function dropAtDesk(id: string): Promise<EditState> {
  const account = await finder();
  if (!account) return { message: null, error: "You're signed out. Sign in again." };
  if (!UUID.test(id)) return { message: null, error: "Something went wrong. Try again." };
  const supabase = await createClient();
  const { data: post } = await supabase
    .from("found_posts")
    .select("block_id, room_spot")
    .eq("id", id)
    .eq("finder_id", account.id)
    .maybeSingle();
  if (!post) return { message: null, error: "That post isn't yours or is gone." };
  const { blocks, desks } = await getFreshReferenceData();
  const block = blocks.find((b) => b.id === post.block_id);
  const desk = block ? nearestDesk(block, blocks, desks) : null;
  if (!desk) return { message: null, error: "That block has no listed desk." };

  const { error } = await supabase.rpc("update_found_post", {
    p_id: id,
    p_room_spot: post.room_spot ?? "",
    p_status: "at_desk",
    p_desk_id: desk.id,
    p_hidden_question: "",
    p_answer: "",
  });
  if (error) {
    if (error.code === "23514") return { message: null, error: error.message };
    console.error("update_found_post failed:", error.code, error.message);
    return { message: null, error: "That didn't save. Try again." };
  }
  await logActivity(account.id, "post_edited", { status: "at_desk", from: "still_have_it" }, { type: "found_post", id });
  pushAfterResponse();
  refresh();
  return { message: `Thanks for taking it to ${desk.name}.`, error: null };
}
