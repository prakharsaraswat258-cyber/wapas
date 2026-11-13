"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { logActivity } from "@/lib/activity";
import { getAccount } from "@/lib/auth/account";
import { checkFirstName, isProfileComplete } from "@/lib/auth/profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Every action takes the user from a verified session or token, never from its
// other arguments.

// A sign-in is logged only for a token issued in the last few minutes.
const FRESH_TOKEN_SECONDS = 5 * 60;

/**
 * Logs an email-code sign-in (Google logs in the callback route). The code is
 * checked in the browser, so Supabase rate-limits each person's own IP. The
 * browser passes its new access token because its session cookie may not be
 * written yet; the token's signature is checked here before anything is logged.
 */
export async function recordSignIn(accessToken: string): Promise<void> {
  if (typeof accessToken !== "string" || !accessToken) return;
  const { data } = await createAdminClient().auth.getClaims(accessToken);
  const claims = data?.claims;
  if (!claims?.sub) return;
  if (Date.now() / 1000 - claims.iat > FRESH_TOKEN_SECONDS) return;
  await logActivity(claims.sub, "sign_in", { method: "email", session_id: String(claims.session_id ?? "") });
}

export type CompleteProfileResult = { ok: true; firstName: string } | { ok: false; error: string };

/** The first-sign-in step: first name and the age tick (rule S2). */
export async function completeProfile(input: { firstName: string; ageOk: boolean }): Promise<CompleteProfileResult> {
  const account = await getAccount();
  if (!account) return { ok: false, error: "You're signed out. Sign in again." };
  if (account.profile?.status === "banned") redirect("/banned");
  const name = checkFirstName(input.firstName);
  if (!name.ok) return name;
  if (input.ageOk !== true) return { ok: false, error: "Tick the box to carry on." };

  const firstTime = !isProfileComplete(account.profile);
  // Upsert in case the sign-up trigger ever missed the row. age_ok_at keeps the first tick.
  const { error } = await createAdminClient()
    .from("profiles")
    .upsert({ id: account.id, first_name: name.value, age_ok_at: account.profile?.age_ok_at ?? new Date().toISOString() });
  if (error) return { ok: false, error: "That didn't save. Try again." };
  if (firstTime) await logActivity(account.id, "sign_up");
  return { ok: true, firstName: name.value };
}

export type SettingsState = { message: string | null; error: string | null };

/** Settings: change the display name. Goes through RLS and the column grant. */
export async function updateFirstName(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const account = await getAccount();
  if (!account) return { message: null, error: "You're signed out. Sign in again." };
  if (account.profile?.status === "banned") return { message: null, error: "This account can't be edited." };
  const name = checkFirstName(formData.get("first_name"));
  if (!name.ok) return { message: null, error: name.error };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ first_name: name.value }).eq("id", account.id);
  if (error) return { message: null, error: "That didn't save. Try again." };
  refresh();
  return { message: `Saved. We'll call you ${name.value}.`, error: null };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
