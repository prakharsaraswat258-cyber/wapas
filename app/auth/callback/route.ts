// From the Supabase Google sign-in guide ("Application code", Next.js).
// Changes: `next` goes through safeNextPath, the sign-in is logged, and errors
// keep `next` so "Try again" returns to the same page.
import { NextResponse } from "next/server";
import { logActivity } from "@/lib/activity";
import { safeNextPath } from "@/lib/auth/next-path";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // if "next" is in param, use it as the redirect URL (relative paths only)
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (data.user) await logActivity(data.user.id, "sign_in", { method: "google" });
      const configuredSite = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
      const baseOrigin = configuredSite || origin;
      return NextResponse.redirect(`${baseOrigin}${next}`);
    }
  }

  // return the user to an error page with instructions
  return NextResponse.redirect(`${origin}/auth/auth-code-error?next=${encodeURIComponent(next)}`);
}
