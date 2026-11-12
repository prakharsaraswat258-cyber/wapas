import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/database.types";

export type ActivityAction =
  | "sign_in"
  | "sign_up"
  | "post_found"
  | "post_edited"
  | "post_closed"
  | "post_deleted"
  | "chat_opened"
  | "account_deleted";

// Writes one activity_log row (server code only: the table has no grants for
// signed-in users). A failed log never blocks what the user was doing.
export async function logActivity(
  actorId: string | null,
  action: ActivityAction,
  meta: Record<string, Json> = {},
  target?: { type: "found_post"; id: string },
) {
  const { error } = await createAdminClient()
    .from("activity_log")
    .insert({ actor_id: actorId, action, meta, target_type: target?.type ?? null, target_id: target?.id ?? null });
  if (error) console.error(`activity_log ${action} failed:`, error.message);
}
