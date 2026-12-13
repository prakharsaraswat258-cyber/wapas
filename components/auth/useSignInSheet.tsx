"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isProfileComplete } from "@/lib/auth/profile";
import { clearPending, savePending, takePending } from "@/lib/auth/pending";
import { createClient } from "@/lib/supabase/client";
import { TEST_MODE } from "@/lib/test-mode";
import { SignInSheet, type SheetStep } from "./SignInSheet";
import { ensureTestSession } from "./test-session";

type Sheet<T> = { reason: string; draft: T; startStep: SheetStep; prefillName: string | null; key: number };

async function profileDone(supabase: ReturnType<typeof createClient>, userId: string) {
  const { data } = await supabase.from("profiles").select("first_name, age_ok_at").eq("id", userId).maybeSingle();
  return isProfileComplete(data);
}

function currentPath() {
  return `${window.location.pathname}${window.location.search}`;
}

/**
 * Guards an action that needs an account (rule S1: post, claim, save a lost
 * report, chat). Browsing never calls it.
 *
 *   const { requireAccount, sheet } = useSignInSheet({ id: "claim", onResume: (draft) => send(draft) });
 *   <button onClick={() => requireAccount({ reason: "to send your claim", draft })}>…</button>
 *   {sheet}
 *
 * Signed in with a finished profile: onResume runs straight away and the sheet
 * never opens. Otherwise the sheet opens over the page; when the person is
 * through, onResume runs with the same draft. For Google the page reloads, so
 * the draft is saved first and handed to onRestore (to refill the inputs) and
 * then onResume when they come back.
 */
export function useSignInSheet<T = null>({
  id,
  onResume,
  onRestore,
}: {
  id: string;
  onResume: (draft: T) => void;
  onRestore?: (draft: T) => void;
}) {
  const router = useRouter();
  const [sheet, setSheet] = useState<Sheet<T> | null>(null);
  // Always call the latest callbacks without re-running effects.
  const callbacks = useRef({ onResume, onRestore });
  useEffect(() => {
    callbacks.current = { onResume, onRestore };
  });

  const requireAccount = useCallback(async ({ reason, draft }: { reason: string; draft: T }) => {
    const supabase = createClient();
    let userId: string | undefined;
    try {
      const { data } = await supabase.auth.getClaims();
      userId = data?.claims?.sub;
    } catch {
      // Offline or a broken session: treat as signed out; the sheet explains any network problem.
    }
    // Test mode: no sign-in step at all. Falls through to the sheet if it can't.
    if (TEST_MODE && (!userId || !(await profileDone(supabase, userId))) && (await ensureTestSession())) {
      router.refresh();
      callbacks.current.onResume(draft);
      return;
    }
    if (userId) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("first_name, age_ok_at, status")
        .eq("id", userId)
        .maybeSingle();
      if (profile?.status === "banned") {
        await supabase.auth.signOut();
        router.push("/banned");
        return;
      }
      if (isProfileComplete(profile)) {
        callbacks.current.onResume(draft);
        return;
      }
      setSheet({ reason, draft, startStep: "profile", prefillName: profile?.first_name ?? null, key: Date.now() });
      return;
    }
    setSheet({ reason, draft, startStep: "choose", prefillName: null, key: Date.now() });
  }, [router]);

  // Back from Google (or from the "Try again" error page): restore the draft and carry on.
  useEffect(() => {
    const pending = takePending<T>(id, currentPath());
    if (!pending) return;
    callbacks.current.onRestore?.(pending.draft);
    // requireAccount sets state only after awaiting the session, never synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void requireAccount({ reason: pending.reason, draft: pending.draft });
  }, [id, requireAccount]);

  const element = sheet && (
    <SignInSheet
      key={sheet.key}
      reason={sheet.reason}
      startStep={sheet.startStep}
      prefillName={sheet.prefillName}
      nextPath={currentPath()}
      onClose={() => {
        // A draft saved for an abandoned Google attempt must not resume later on its own.
        clearPending();
        setSheet(null);
      }}
      onBeforeGoogle={() => savePending({ id, path: currentPath(), reason: sheet.reason, draft: sheet.draft })}
      onDone={() => {
        clearPending();
        setSheet(null);
        router.refresh();
        callbacks.current.onResume(sheet.draft);
      }}
    />
  );

  return { requireAccount, sheet: element };
}
