import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { ProfileState } from "@/lib/auth/profile";

export type Account = {
  id: string;
  email: string | null;
  profile: ProfileState | null;
};

// The signed-in user for a server page or action, or null. getClaims() checks
// the token's signature; never trust getSession() on the server.
// cache(): one read per request, however many helpers ask.
export const getAccount = cache(async (): Promise<Account | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("first_name, age_ok_at, status")
    .eq("id", claims.sub)
    .maybeSingle();
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null, profile };
});
