"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { logActivity } from "@/lib/activity";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { PHOTO_BUCKET, PRIVATE_PHOTO_BUCKET } from "@/lib/found/data";
import { pushAfterResponse } from "@/lib/notify";
import { DELETE_WORD, deleteConfirmed } from "@/lib/safety/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type SettingsResult = { ok: boolean; error: string | null };

/** B-4: "Show me on the Returners list" (off by default; the page comes in phase 12). */
export async function setReturnersList(on: boolean): Promise<SettingsResult> {
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile)) return { ok: false, error: "You're signed out. Sign in again." };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ on_returners_list: on === true }).eq("id", account.id);
  if (error) {
    console.error("returners list setting failed:", error.message);
    return { ok: false, error: "That didn't save. Try again." };
  }
  refresh();
  return { ok: true, error: null };
}

/** Every file in the person's folder of a photo bucket (the upload policy keeps them there). */
async function removeFolder(bucket: string, userId: string) {
  const storage = createAdminClient().storage.from(bucket);
  for (let round = 0; round < 50; round += 1) {
    const { data, error } = await storage.list(userId, { limit: 1000 });
    if (error) throw new Error(`listing ${bucket} failed: ${error.message}`);
    if (!data?.length) return;
    const { error: removeError } = await storage.remove(data.map((f) => `${userId}/${f.name}`));
    if (removeError) throw new Error(`removing from ${bucket} failed: ${removeError.message}`);
  }
}

/**
 * P3: delete my account. Chats where I'm the owner close and the item reopens
 * (the finder is told); I'm signed out on every device; the auth user is
 * deleted; then my photos are removed from storage. Deleting the auth user
 * cascades to my profile, posts, answers, lost reports, claims, messages, alerts, devices, badges,
 * blocks and reports. Confirmed returns stay only as anonymous counts. The
 * activity log gets "account_deleted" with counts and nothing personal.
 */
export async function deleteAccount(typed: string): Promise<SettingsResult> {
  const account = await getAccount();
  if (!account) return { ok: false, error: "You're signed out. Sign in again." };
  if (!deleteConfirmed(typed)) return { ok: false, error: `Type "${DELETE_WORD}" to confirm.` };

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("prepare_account_deletion", { p_user_id: account.id });
  if (error) {
    console.error("account deletion: prepare failed:", error.message);
    return { ok: false, error: "That didn't work. Try again." };
  }
  const counts = data?.[0];

  // Signed out everywhere first: every refresh token is revoked, and this
  // browser's session cookies are cleared.
  const supabase = await createClient();
  const { error: signOutError } = await supabase.auth.signOut({ scope: "global" });
  if (signOutError) console.error("account deletion: sign-out failed:", signOutError.message);

  // Then the account itself (cascades to everything personal). Before the
  // photos, so a failure here never leaves live posts with missing photos.
  const { error: deleteError } = await admin.auth.admin.deleteUser(account.id);
  if (deleteError) {
    console.error("account deletion: delete failed:", deleteError.message);
    return { ok: false, error: "That didn't finish. Sign in again and try once more." };
  }

  // Last, the photo files (their posts are already gone). Tried twice; if
  // they still won't go, the founder removes them by hand (docs/runbook.md).
  let photosLeft = false;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await removeFolder(PHOTO_BUCKET, account.id);
      await removeFolder(PRIVATE_PHOTO_BUCKET, account.id);
      photosLeft = false;
      break;
    } catch (e) {
      photosLeft = true;
      console.error("account deletion: removing photos failed:", e instanceof Error ? e.message : e);
    }
  }
  if (photosLeft) console.error(`ACCOUNT DELETION: photos left in storage for ${account.id}. Remove them by hand.`);

  await logActivity(null, "account_deleted", {
    posts: counts?.posts ?? 0,
    lost_reports: counts?.lost_reports ?? 0,
    claims: counts?.claims ?? 0,
    open_chats: counts?.open_chats ?? 0,
    photos_left: photosLeft,
  });
  // Finders whose chat closed hear about it now.
  pushAfterResponse();
  redirect("/account-deleted");
}
