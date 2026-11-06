"use client";

import { useRouter } from "next/navigation";
import { useSignInSheet } from "@/components/auth/useSignInSheet";
import { mainButton } from "./styles";

/**
 * "This is mine" on an item that's with the finder. Signed out, the sign-in
 * sheet opens first (rule S1); then the claim page opens.
 */
export function ClaimStartButton({ shortId }: { shortId: string }) {
  const router = useRouter();
  const href = `/item/${shortId}/claim`;
  const { requireAccount, sheet } = useSignInSheet({ id: `claim-start-${shortId}`, onResume: () => router.push(href) });
  return (
    <>
      <button type="button" onClick={() => void requireAccount({ reason: "to claim it", draft: null })} className={mainButton}>
        This is mine
      </button>
      {sheet}
    </>
  );
}
