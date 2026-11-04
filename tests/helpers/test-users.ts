// Test users for the dev project only (createSeedClient refuses any other
// project). Addresses are @example.test, so no real inbox is ever involved:
// the code comes from the admin API instead of an email.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../lib/database.types";

type Admin = SupabaseClient<Database>;

export function testEmail(label: string) {
  return `e2e-${label}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.test`;
}

/** A confirmed user. The sign-up trigger gives them a profiles row. */
export async function createTestUser(admin: Admin, email: string, metadata: Record<string, string> = {}) {
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: metadata });
  if (error) throw error;
  return data.user;
}

/** A fresh 6-digit email code for this user, as the sign-in email would carry. */
export async function emailCodeFor(admin: Admin, email: string): Promise<string> {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  return data.properties.email_otp;
}

export async function deleteTestUsers(admin: Admin, ids: string[]) {
  for (const id of ids) await admin.auth.admin.deleteUser(id);
}
