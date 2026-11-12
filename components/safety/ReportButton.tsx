"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Flag } from "lucide-react";
import { useSignInSheet } from "@/components/auth/useSignInSheet";
import type { ReportReason, ReportTarget } from "@/lib/safety/rules";
import { ReportSheet } from "./ReportSheet";

/**
 * Opens the report sheet. Signed out: the sign-in sheet first (rule S1), then
 * the report sheet. Never shown on your own post or message (the pages leave
 * it out; the database refuses it too).
 */
export function ReportButton({
  target,
  refId,
  label,
  className,
  onSent,
}: {
  target: ReportTarget;
  refId: string;
  label: string;
  className?: string;
  onSent?: (reason: ReportReason) => void;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<ReportReason | null>(null);
  const router = useRouter();
  const { requireAccount, sheet } = useSignInSheet({
    id: `report-${target}-${refId}`,
    onResume: () => setOpen(true),
  });

  return (
    <>
      <button
        type="button"
        onClick={() => void requireAccount({ reason: "to report this", draft: null })}
        className={
          className ?? "inline-flex min-h-11 items-center gap-1.5 text-small font-bold text-alert underline-offset-4 hover:underline"
        }
      >
        <Flag className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        {label}
      </button>
      {open && (
        <ReportSheet
          target={target}
          refId={refId}
          onClose={() => {
            setOpen(false);
            // Told after the sheet closes, so a reported message can vanish
            // without taking the "Thanks" sheet with it.
            if (sent) {
              onSent?.(sent);
              // A post with its third report is hidden now: show the page as it is.
              router.refresh();
            }
          }}
          onSent={setSent}
          onSignedOut={() => {
            setOpen(false);
            void requireAccount({ reason: "to report this", draft: null });
          }}
        />
      )}
      {sheet}
    </>
  );
}
