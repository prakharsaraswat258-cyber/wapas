import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * Opening the page an alert points to counts as seeing it (N1): the alert is
 * marked read, so the bell clears and the email fallback doesn't send it later.
 * Covers someone who tapped a push and went straight there, never via the inbox.
 */
export async function markAlertsSeen(userId: string, link: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("link", link)
    .is("read_at", null);
  if (error) console.error("mark alerts seen failed:", error.message);
}
