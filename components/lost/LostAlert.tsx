"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { BellRing, ChevronDown, CircleCheck, LoaderCircle, Lock } from "lucide-react";
import { closeLostReport, saveLostReport, type OpenReportBrief } from "@/app/lost/actions";
import { useSignInSheet } from "@/components/auth/useSignInSheet";
import { formatDayRange } from "@/lib/format/time";
import { savedLine } from "@/lib/lost/present";
import { LOST_DESCRIPTION_MAX } from "@/lib/lost/rules";
import { lostRangeFor, type LostWhen } from "@/lib/rules/time";

type Named = { id: string; slug: string; name: string };
type Step = "idle" | "form" | "saving" | "saved" | "limit";
type Draft = { categoryId: string; blockId: string; when: LostWhen; description: string };

const WHEN: { id: LostWhen; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "This week" },
];

const mainButton =
  "flex min-h-13 w-full items-center justify-center gap-2 btn-lime rounded-pill bg-lime px-5 font-display text-h3 font-bold text-ink disabled:bg-line disabled:text-stone";
const field =
  "mt-1 min-h-12 w-full appearance-none rounded-card border-[1.5px] border-line bg-white pr-10 pl-3 text-ink outline-none focus:border-teal";
const label = "block text-small font-bold text-ink";

function Select({
  id,
  text,
  value,
  onChange,
  options,
  placeholder,
}: {
  id: string;
  text: string;
  value: string;
  onChange: (value: string) => void;
  options: Named[];
  placeholder: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={label}>
        {text}
      </label>
      <div className="relative">
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={field}>
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-stone"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

/**
 * "Not here? Tell me when it turns up" (rules L1, L2, S1). What and where come
 * filled in from the filters above, so most people only pick a day and tap
 * once. Sign-in comes last, and the choices survive the trip to Google.
 */
export function LostAlert({
  categories,
  places,
  categoryId,
  blockId,
  startOpen = false,
  children,
}: {
  /** Nothing matched, so skip the extra tap and show the choices at once. */
  startOpen?: boolean;
  categories: Named[];
  /** Places someone can name: blocks, Library, hostels (not "Somewhere else"). */
  places: Named[];
  categoryId: string | null;
  blockId: string | null;
  /** Desk hints, rendered on the server. */
  children?: React.ReactNode;
}) {
  const [step, setStep] = useState<Step>(startOpen ? "form" : "idle");
  const [draft, setDraft] = useState<Draft>({
    categoryId: categoryId ?? "",
    blockId: blockId ?? "",
    when: "today",
    description: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenReportBrief[]>([]);
  const [fits, setFits] = useState(0);
  const [closing, setClosing] = useState<string | null>(null);
  const inFlight = useRef(false);

  const { requireAccount, sheet } = useSignInSheet<Draft>({
    id: "lost-alert",
    onRestore: (saved) => {
      setDraft(saved);
      setStep("form");
    },
    onResume: (saved) => void save(saved),
  });

  const ready = draft.categoryId !== "" && draft.blockId !== "";
  const category = categories.find((c) => c.id === draft.categoryId);
  const place = places.find((p) => p.id === draft.blockId);

  async function save(input: Draft) {
    if (inFlight.current) return;
    inFlight.current = true;
    setStep("saving");
    setError(null);
    try {
      const range = lostRangeFor(input.when, new Date());
      const result = await saveLostReport({
        categoryId: input.categoryId,
        blockIds: [input.blockId],
        from: range.from,
        to: range.to,
        description: input.description,
      });
      if (result.ok) {
        setFits(result.matches);
        setStep("saved");
      } else if (result.reason === "limit") {
        setOpen(result.open);
        setStep("limit");
      } else if (result.reason === "signed_out") {
        setStep("form");
        void requireAccount({ reason: "to get an alert", draft: input });
      } else {
        setError(result.error);
        setStep("form");
      }
    } catch {
      setError("No connection. Try again.");
      setStep("form");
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
    setStep("form");
  }

  if (step === "saved" && category && place) {
    return (
      <div role="status" className="rounded-card bg-teal p-5 text-white">
        <CircleCheck className="size-7 text-lime" strokeWidth={1.75} aria-hidden="true" />
        <p className="mt-2 font-display text-h2 font-bold">{savedLine(category, [place.name])}</p>
        {fits > 0 && (
          <p data-testid="saved-fits" className="mt-2 font-bold text-lime">
            {fits === 1 ? "1 found item already fits it." : `${fits} found items already fit it.`} Take a look in your
            lost reports.
          </p>
        )}
        <p className="mt-2 text-small">
          Only you can see it. It stays on for 30 days, and you can turn it off any time.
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

  if (step === "idle") {
    return (
      <div id="alert" className="flex scroll-mt-20 items-center gap-3 rounded-card bg-teal p-4 text-white">
        <BellRing className="size-6 shrink-0 text-lime" strokeWidth={1.75} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">Report what you lost</h2>
          <p className="text-small text-white/85">We&apos;ll tell you the moment someone posts it.</p>
        </div>
        <button
          type="button"
          onClick={() => setStep("form")}
          className="inline-flex min-h-11 shrink-0 items-center btn-lime rounded-pill bg-lime px-4 font-bold text-ink"
        >
          Report
        </button>
      </div>
    );
  }

  return (
    <div id="alert" className="scroll-mt-20 rounded-card border-[1.5px] border-ink bg-white p-5">
      <h2 className="font-display text-h2 font-bold text-ink">Report what you lost</h2>
      <p className="mt-1 text-ink">We&apos;ll tell you the moment someone posts one like it near there.</p>
      {children && <div className="mt-3 text-small text-ink">{children}</div>}

      {(step === "form" || step === "saving") && (
        <form
          className="mt-5 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) void requireAccount({ reason: "to get an alert", draft });
          }}
        >
          <Select
            id="alert-what"
            text="What did you lose?"
            value={draft.categoryId}
            onChange={(categoryId) => setDraft((d) => ({ ...d, categoryId }))}
            options={categories}
            placeholder="Pick one"
          />
          <Select
            id="alert-where"
            text="Where were you?"
            value={draft.blockId}
            onChange={(blockId) => setDraft((d) => ({ ...d, blockId }))}
            options={places}
            placeholder="Pick a block or place"
          />
          <fieldset>
            <legend className={label}>When?</legend>
            <div role="radiogroup" aria-label="When?" className="mt-1 grid grid-cols-3 gap-2">
              {WHEN.map((w) => {
                const on = draft.when === w.id;
                return (
                  <label
                    key={w.id}
                    className={`relative flex min-h-11 cursor-pointer items-center justify-center rounded-pill border text-small has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal ${
                      on ? "border-teal bg-teal font-bold text-white" : "border-line bg-white text-ink"
                    }`}
                  >
                    <input
                      type="radio"
                      name="alert-when"
                      value={w.id}
                      checked={on}
                      onChange={() => setDraft((d) => ({ ...d, when: w.id }))}
                      className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
                    />
                    {w.label}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div>
            <label htmlFor="lost-description" className={label}>
              Anything only you&apos;d know? <span className="font-normal text-stone">(optional)</span>
            </label>
            <p id="lost-description-help" className="mt-0.5 flex gap-1.5 text-small text-stone">
              <Lock className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              Private. Only used to check claims.
            </p>
            <textarea
              id="lost-description"
              aria-describedby="lost-description-help"
              value={draft.description}
              onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
              maxLength={LOST_DESCRIPTION_MAX}
              rows={2}
              className="mt-1 w-full rounded-card border-[1.5px] border-line bg-white px-3 py-2.5 text-ink outline-none placeholder:text-stone focus:border-teal"
              placeholder="Green frog sticker under the lid"
            />
          </div>
          {error && (
            <p role="alert" className="text-small font-bold text-alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={!ready || step === "saving"} className={mainButton}>
            {step === "saving" ? (
              <LoaderCircle
                className="size-5 animate-spin motion-reduce:animate-none"
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : (
              <BellRing className="size-5" strokeWidth={2} aria-hidden="true" />
            )}
            {step === "saving" ? "Saving…" : "Turn on alert"}
          </button>
          {!ready && <p className="-mt-2 text-center text-small text-stone">Pick what and where first.</p>}
        </form>
      )}

      {step === "limit" && (
        <div className="mt-5" role="alert">
          <p className="font-bold text-ink">You have 3 lost reports open. Close one to add another.</p>
          <ul aria-label="Open lost reports" className="mt-3 flex flex-col gap-2">
            {open.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-3 rounded-card border border-line px-3 py-2"
              >
                <span className="text-small text-ink">
                  <strong>{categories.find((c) => c.id === r.categoryId)?.name ?? "Item"}</strong>
                  <br />
                  {r.blockIds
                    .map((id) => places.find((b) => b.id === id)?.name)
                    .filter(Boolean)
                    .join(", ")}{" "}
                  · {formatDayRange(r.from, r.to)}
                </span>
                <button
                  type="button"
                  disabled={closing !== null}
                  onClick={() => void closeOne(r.id)}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-pill border-[1.5px] border-teal px-4 text-small font-bold text-teal transition hover:bg-teal-soft disabled:opacity-60"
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
