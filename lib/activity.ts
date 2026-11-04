import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/database.types";

export type ActivityAction = "sign_in" | "sign_up";

// Writes one activity_log row (server code only: the table has no grants for
// signed-in users). A failed log never blocks what the user was doing.
export async function logActivity(actorId: string, action: ActivityAction, meta: Record<string, Json> = {}) {
  const { error } = await createAdminClient().from("activity_log").insert({ actor_id: actorId, action, meta });
  if (error) console.error(`activity_log ${action} failed:`, error.message);
}
