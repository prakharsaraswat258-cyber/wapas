"use client";

import { completeProfile } from "@/app/auth/actions";
import { isProfileComplete } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/client";
import { TEST_MODE, testerName } from "@/lib/test-mode";

/**
 * Test mode only (see lib/test-mode.ts): makes sure there is a signed-in
 * account with a finished profile, without asking the person anything.
 * Returns false when test mode is off or anonymous sign-in isn't allowed, so
 * the caller can fall back to the normal sign-in sheet.
 */
export async function ensureTestSession(): Promise<boolean> {
  if (!TEST_MODE) return false;
  const supabase = createClient();
  try {
    const { data } = await supabase.auth.getClaims();
    let userId = data?.claims?.sub;
    let name = testerName();
    if (!userId) {
      const { data: signedIn, error } = await supabase.auth.signInAnonymously({
        options: { data: { given_name: name } },
      });
      if (error || !signedIn.user) return false;
      userId = signedIn.user.id;
    } else {
      const { data: profile } = await supabase
        .from("profiles")
        .select("first_name, age_ok_at, status")
        .eq("id", userId)
        .maybeSingle();
      if (profile?.status === "banned") return false;
      if (isProfileComplete(profile)) return true;
      name = profile?.first_name || name;
    }
    const result = await completeProfile({ firstName: name, ageOk: true });
    return result.ok;
  } catch {
    return false;
  }
}
