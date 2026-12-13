"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { BellRing, CircleCheck, LoaderCircle, Lock } from "lucide-react";
import { closeLostReport, saveLostReport, type OpenReportBrief } from "@/app/lost/actions";
import { useSignInSheet } from "@/components/auth/useSignInSheet";
import { formatDayRange } from "@/lib/format/time";
import { savedLine } from "@/lib/lost/present";
import { LOST_DESCRIPTION_MAX } from "@/lib/lost/rules";

type Named = { id: string; name: string };
type Step = "idle" | "describe" | "saving" | "saved" | "limit";

const mainButton =
  "flex min-h-13 w-full items-center justify-center gap-2 btn-lime rounded-pill bg-lime px-5 font-display text-h3 font-bold text-ink disabled:bg-line disabled:text-stone";

/**
 * O-1 step 3: nothing fits (or nothing yet) → "Tell me when it turns up".
 * Sign-in only here (rule S1), then an optional private description, then save.
 */
export function SaveLostReport({
  input,
  category,
  blockNames,
  categories,
  blocks,
  hasResults,
  children,
}: {
  input: { categoryId: string; blockIds: string[]; from: string; to: string };
  category: { slug: string; name: string };
  blockNames: string[];
  /** For naming open reports when the limit is reached. */
  categories: Named[];
  blocks: Named[];
  hasResults: boolean;
  /** The desks for the chosen blocks, rendered on the server. */
  children: React.ReactNode;
}) {
  const [step, setStep] = useState<Step>("idle");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenReportBrief[]>([]);
  const [fits, setFits] = useState(0);
  const [closing, setClosing] = useState<string | null>(null);
  const inFlight = useRef(false);

  // The search is in the URL, so after Google the page comes back with it: just carry on.
  const { requireAccount, sheet } = useSignInSheet<null>({
    id: "lost-report",
    onResume: () => setStep("describe"),
  });

  async function save() {
    if (inFlight.current) return;
    inFlight.current = true;
    setStep("saving");
    setError(null);
    try {
      const result = await saveLostReport({ ...input, description });
      if (result.ok) {
        setFits(result.matches);
        setStep("saved");
      } else if (result.reason === "limit") {
        setOpen(result.open);
        setStep("limit");
      } else if (result.reason === "signed_out") {
        setStep("idle");
        void requireAccount({ reason: "to save a lost report", draft: null });
      } else {
        setError(result.error);
        setStep("describe");
      }
    } catch {
      setError("No connection. Try again.");
      setStep("describe");
    } finally {
      inFlight.current = false;
    }
  }

  async function closeOne(id: string) {
    setClosing(id);
    setError(null);
    const result = await closeLostReport(id, false).catch(() => ({ ok: false, error: "No connection. Try again." }));
    setClosing(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpen((reports) => reports.filter((r) => r.id !== id));
    setStep("describe");
  }

  if (step === "saved") {
    return (
      <div role="status" className="rounded-card bg-teal p-5 text-white">
        <CircleCheck className="size-7 text-lime" strokeWidth={1.75} aria-hidden="true" />
        <p className="mt-2 font-display text-h2 font-bold">{savedLine(category, blockNames)}</p>
        {fits > 0 && (
          <p data-testid="saved-fits" className="mt-2 font-bold text-lime">
            {fits === 1 ? "1 found item already fits it." : `${fits} found items already fit it.`} Take a look in your
            lost reports.
          </p>
        )}
        <p className="mt-2 text-small">
          Your report is private. It stays open for 30 days, and you can edit or close it any time.
        </p>
        <Link
          href="/me?tab=lost"
          className="mt-4 inline-flex min-h-11 items-center rounded-pill bg-white px-5 font-bold text-teal"
        >
          See my lost reports
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-card border-[1.5px] border-ink bg-white p-5">
      <h2 className="font-display text-h2 font-bold text-ink">
        {hasResults ? "Not one of these?" : "Not here yet."}
      </h2>
      <div className="mt-2 text-ink">{children}</div>

      {step === "idle" && (
        <button
          type="button"
          onClick={() => void requireAccount({ reason: "to save a lost report", draft: null })}
          className={`${mainButton} mt-5`}
        >
          <BellRing className="size-5" strokeWidth={2} aria-hidden="true" />
          Tell me when it turns up
        </button>
      )}

      {(step === "describe" || step === "saving") && (
        <form
          className="mt-5"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label htmlFor="lost-description" className="block font-display text-h3 font-bold text-ink">
            Anything only you&apos;d know?{" "}
            <span className="font-sans text-small font-normal text-stone">(optional)</span>
          </label>
          <p id="lost-description-help" className="mt-1 flex gap-1.5 text-small text-stone">
            <Lock className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            A sticker, a scratch, what&apos;s inside. Only used to check claims. Nobody else sees it.
          </p>
          <textarea
            id="lost-description"
            aria-describedby="lost-description-help"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={LOST_DESCRIPTION_MAX}
            rows={3}
            className="mt-2 w-full rounded-card border-[1.5px] border-line bg-white px-3 py-2.5 text-ink outline-none placeholder:text-stone focus:border-teal"
            placeholder="Green frog sticker under the lid"
          />
          {error && (
            <p role="alert" className="mt-2 text-small font-bold text-alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={step === "saving"} className={`${mainButton} mt-3`}>
            {step === "saving" && (
              <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" strokeWidth={2} aria-hidden="true" />
            )}
            {step === "saving" ? "Saving…" : "Save"}
          </button>
        </form>
      )}

      {step === "limit" && (
        <div className="mt-5" role="alert">
          <p className="font-bold text-ink">You have 3 open reports. Close one to add another.</p>
          <ul aria-label="Open lost reports" className="mt-3 flex flex-col gap-2">
            {open.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 rounded-card border border-line px-3 py-2">
                <span className="text-small text-ink">
                  <strong>{categories.find((c) => c.id === r.categoryId)?.name ?? "Item"}</strong>
                  <br />
                  {r.blockIds.map((id) => blocks.find((b) => b.id === id)?.name).filter(Boolean).join(", ")} ·{" "}
                  {formatDayRange(r.from, r.to)}
                </span>
                <button
                  type="button"
                  disabled={closing !== null}
                  onClick={() => void closeOne(r.id)}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-pill border-[1.5px] border-teal px-4 text-small transition hover:bg-teal-soft font-bold text-teal disabled:opacity-60"
                >
                  {closing === r.id ? "Closing…" : "Close it"}
                </button>
              </li>
            ))}
          </ul>
          {error && <p className="mt-2 text-small font-bold text-alert">{error}</p>}
        </div>
      )}
      {sheet}
    </div>
  );
}
