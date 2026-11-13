import "server-only";
import { getAccount, type Account } from "./account";
import { isProfileComplete } from "./profile";

/**
 * Returns the verified account if signed in, profile completed, and status is 'active'.
 * Returns null if signed out, profile incomplete (name/age missing), or banned.
 */
export async function getActiveMember(): Promise<Account | null> {
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile) || account.profile?.status !== "active") {
    return null;
  }
  return account;
}
