// Test mode: anyone can post, claim and chat without signing in, so every
// feature can be tried quickly. It is ON unless the build sets
//
//   NEXT_PUBLIC_WAPAS_TEST_MODE=off
//
// (in .env.local, then rebuild and redeploy). Turn it off before real launch:
// test accounts skip the first-sign-in step, including the age tick.
//
// How it works: when an action needs an account and nobody is signed in, the
// browser signs in anonymously with Supabase and names the account "Tester NN".
// This needs "Allow anonymous sign-ins" on in the Supabase dashboard
// (Authentication > Sign In / Providers). If it is off, the normal sign-in
// sheet opens instead, so nothing breaks.
export const TEST_MODE = process.env.NEXT_PUBLIC_WAPAS_TEST_MODE !== "off";

/** A friendly name for a test account, like "Tester 42". */
export function testerName(random: () => number = Math.random): string {
  return `Tester ${10 + Math.floor(random() * 90)}`;
}
