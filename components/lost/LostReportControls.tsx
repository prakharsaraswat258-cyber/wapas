"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { closeLostReport, dismissMatch, extendLostReport, updateLostReport, type LostActionResult } from "@/app/lost/actions";
import { MAX_LOST_BLOCKS, LOST_DESCRIPTION_MAX, toggleBlock } from "@/lib/lost/rules";

const quiet = "inline-flex min-h-11 items-center text-small font-bold link";
const secondary =
  "inline-flex min-h-11 items-center justify-center rounded-pill border-[1.5px] border-teal bg-white px-4 transition hover:bg-teal-soft active:scale-[0.98] text-small font-bold text-teal disabled:opacity-60";
const primary =
  "inline-flex min-h-11 items-center justify-center rounded-pill bg-teal px-5 text-small font-bold text-white disabled:opacity-60";
const field =
  "mt-1 min-h-12 w-full rounded-card border-[1.5px] border-line bg-white px-3 text-ink outline-none focus:border-teal";

type Named = { id: string; name: string };

/** L7: "Keep looking for 30 more days" once the report is about to close. */
export function KeepLookingButton({ reportId }: { reportId: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await extendLostReport(reportId).catch(() => ({ ok: false, error: "No connection. Try again." }));
            setError(r.ok ? null : r.error);
            if (r.ok) router.refresh();
          })
        }
        className={primary}
      >
        {pending ? "Saving…" : "Keep looking for 30 more days"}
      </button>
      {error && <p className="w-full text-small font-bold text-alert">{error}</p>}
    </>
  );
}

/** "Not mine" on a match: it never shows or alerts again. */
export function NotMineButton({ reportId, shortId }: { reportId: string; shortId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await dismissMatch(reportId, shortId);
            setError(r.ok ? null : r.error);
          })
        }
        className={secondary}
      >
        {pending ? "Saving…" : "Not mine"}
      </button>
      {error && <p className="w-full text-small font-bold text-alert">{error}</p>}
    </>
  );
}

/** Edit (blocks, days, private description) and close an open report. */
export function LostReportControls({
  report,
  blocks,
  bounds,
}: {
  report: { id: string; blockIds: string[]; from: string; to: string; description: string | null };
  blocks: Named[];
  /** 14 days before the report was made, up to today (rule L1). */
  bounds: { min: string; max: string };
}) {
  const [mode, setMode] = useState<"view" | "edit" | "close">("view");
  const [picked, setPicked] = useState(report.blockIds);
  const [from, setFrom] = useState(report.from);
  const [to, setTo] = useState(report.to);
  const [description, setDescription] = useState(report.description ?? "");
  const [result, setResult] = useState<LostActionResult | null>(null);
  const [pending, start] = useTransition();

  function run(action: () => Promise<LostActionResult>) {
    setResult(null);
    start(async () => {
      const r = await action().catch(() => ({ ok: false, error: "No connection. Try again." }));
      setResult(r);
      if (r.ok) setMode("view");
    });
  }

  if (mode === "close") {
    return (
      <div className="mt-3 flex flex-col gap-2">
        <p className="text-small text-ink">Close this report? We&apos;ll stop telling you about new posts.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending} onClick={() => run(() => closeLostReport(report.id, true))} className={primary}>
            I got it back
          </button>
          <button type="button" disabled={pending} onClick={() => run(() => closeLostReport(report.id, false))} className={secondary}>
            Stop looking
          </button>
          <button type="button" onClick={() => setMode("view")} className={quiet}>
            Cancel
          </button>
        </div>
        {result?.error && <p className="text-small font-bold text-alert">{result.error}</p>}
      </div>
    );
  }

  if (mode === "edit") {
    return (
      <form
        className="mt-3 flex flex-col gap-4 rounded-card bg-paper p-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updateLostReport(report.id, { blockIds: picked, from, to, description }));
        }}
      >
        <fieldset className="min-w-0">
          <legend className="text-small font-bold text-ink">Where? Up to {MAX_LOST_BLOCKS}</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {blocks.map((b) => {
              const on = picked.includes(b.id);
              return (
                <label
                  key={b.id}
                  className={`relative inline-flex min-h-10 cursor-pointer items-center rounded-pill border px-3 text-small has-focus-visible:outline-2 has-focus-visible:outline-teal ${
                    on ? "border-teal bg-teal font-bold text-white" : "border-line bg-white text-ink"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => setPicked((p) => toggleBlock(p, b.id))}
                    className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
                  />
                  {b.name}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-small font-bold text-ink">
            From
            <input type="date" value={from} min={bounds.min} max={to || bounds.max} onChange={(e) => setFrom(e.target.value)} required className={field} />
          </label>
          <label className="text-small font-bold text-ink">
            To
            <input type="date" value={to} min={from || bounds.min} max={bounds.max} onChange={(e) => setTo(e.target.value)} required className={field} />
          </label>
        </div>
        <label className="text-small font-bold text-ink">
          Anything only you&apos;d know <span className="font-normal text-stone">(private)</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={LOST_DESCRIPTION_MAX}
            rows={3}
            className={`${field} py-2.5 font-normal`}
          />
        </label>
        <p className="text-small text-stone">
          Changing this text after an item is posted means it won&apos;t be shown as written before that item.
        </p>
        <div className="flex gap-2">
          <button type="submit" disabled={pending || picked.length === 0} className={primary}>
            {pending ? "Saving…" : "Save changes"}
          </button>
          <button type="button" onClick={() => setMode("view")} className={quiet}>
            Cancel
          </button>
        </div>
        {result?.error && <p className="text-small font-bold text-alert">{result.error}</p>}
      </form>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-4">
      <button type="button" onClick={() => setMode("edit")} className={quiet}>
        Edit
      </button>
      <button type="button" onClick={() => setMode("close")} className={quiet}>
        Close report
      </button>
      {result?.ok && <span className="text-small text-teal">Saved.</span>}
    </div>
  );
}
