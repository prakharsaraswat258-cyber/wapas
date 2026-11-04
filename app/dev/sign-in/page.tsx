import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SignInHarness } from "./SignInHarness";

export const metadata: Metadata = { title: "Sign-in test · Wapas", robots: { index: false } };

// Dev-only page for the phase 03 end-to-end test: a typed draft behind an
// action that needs an account. Phases 04+ use the same hook on real pages.
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <SignInHarness />;
}
