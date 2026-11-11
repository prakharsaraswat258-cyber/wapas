"use server";

import { refresh } from "next/cache";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { pushAfterResponse } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Alert settings (phase 08), from the Next.js PWA guide's subscribeUser /
// unsubscribeUser, stored per user and device in push_subscriptions.

export type AlertsResult = { ok: boolean; error: string | null };

const ok: AlertsResult = { ok: true, error: null };
const fail = (error: string): AlertsResult => ({ ok: false, error });

type SerializedSubscription = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };

const str = (value: unknown, max: number) =>
  typeof value === "string" && value.length > 0 && value.length <= max ? value : null;

async function signedIn() {
  const account = await getAccount();
  return account && isProfileComplete(account.profile) && account.profile?.status === "active" ? account : null;
}

async function syncPushOn(userId: string) {
  const supabase = await createClient();
  const { count } = await supabase
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  const { error } = await supabase.from("profiles").update({ push_on: (count ?? 0) > 0 }).eq("id", userId);
  if (error) console.error("push_on update failed:", error.message);
}

/** Saves this device's push subscription for the signed-in person. */
/** `quiet`: a background re-sync, so the page isn't redrawn (the inbox would lose its new-item dots). */
export async function subscribeUser(sub: SerializedSubscription, userAgent: string, quiet = false): Promise<AlertsResult> {
  const account = await signedIn();
  if (!account) return fail("You're signed out. Sign in again.");
  const endpoint = str(sub?.endpoint, 1000);
  const p256dh = str(sub?.keys?.p256dh, 200);
  const auth = str(sub?.keys?.auth, 100);
  if (!endpoint || !endpoint.startsWith("https://") || !p256dh || !auth) return fail("That didn't work. Try again.");

  // Server code inserts (the table has no insert grant): one row per device.
  // A phone that changes hands moves to whoever turned alerts on last.
  const { error } = await createAdminClient()
    .from("push_subscriptions")
    .upsert(
      {
        user_id: account.id,
        endpoint,
        p256dh,
        auth,
        user_agent: typeof userAgent === "string" ? userAgent.slice(0, 300) : null,
      },
      { onConflict: "endpoint" },
    );
  if (error) {
    console.error("push subscribe failed:", error.message);
    return fail("That didn't work. Try again.");
  }
  await syncPushOn(account.id);
  if (!quiet) refresh();
  return ok;
}

/** Turns alerts off on this device. Other devices keep theirs. */
export async function unsubscribeUser(endpoint: string): Promise<AlertsResult> {
  const account = await getAccount();
  if (!account) return fail("You're signed out. Sign in again.");
  const clean = str(endpoint, 1000);
  if (clean) {
    const supabase = await createClient();
    const { error } = await supabase.from("push_subscriptions").delete().eq("user_id", account.id).eq("endpoint", clean);
    if (error) {
      console.error("push unsubscribe failed:", error.message);
      return fail("That didn't work. Try again.");
    }
  }
  await syncPushOn(account.id);
  refresh();
  return ok;
}

/** "Email me if I miss an alert". The inbox itself can't be turned off. */
export async function setEmailOn(on: boolean): Promise<AlertsResult> {
  const account = await signedIn();
  if (!account) return fail("You're signed out. Sign in again.");
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ email_on: on === true }).eq("id", account.id);
  if (error) {
    console.error("email_on update failed:", error.message);
    return fail("That didn't save. Try again.");
  }
  refresh();
  return ok;
}

/**
 * Chat messages are sent from the browser straight to the database, which
 * writes the alert. This asks the server to push it now. Only alerts the
 * database already made go out, so calling it does nothing else.
 */
export async function pushNewAlerts(): Promise<void> {
  if (!(await getAccount())) return;
  pushAfterResponse();
}
