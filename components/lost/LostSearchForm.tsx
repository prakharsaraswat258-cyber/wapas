"use client";

import Form from "next/form";
import { useState } from "react";
import { Search } from "lucide-react";
import { CategoryIcon } from "@/components/found/CategoryIcon";
import type { Block, Category } from "@/lib/found/data";
import { matchPlaces, startingPlaces } from "@/lib/found/places";
import { MAX_LOST_BLOCKS, toggleBlock } from "@/lib/lost/rules";

export type WhenChoice = "today" | "yesterday" | "week" | "dates";

const WHEN: { id: WhenChoice; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "This week" },
  { id: "dates", label: "Pick dates" },
];

const chipBase =
  "relative inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-pill border px-4 text-small whitespace-nowrap has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal";
const chipOn = "border-teal bg-teal font-bold text-white";
const chipOff = "border-line bg-white text-ink";
const hiddenInput = "absolute inset-0 size-full cursor-pointer appearance-none opacity-0";
const dateInput =
  "mt-1 min-h-12 w-full rounded-card border-[1.5px] border-line bg-white px-3 text-ink outline-none focus:border-teal";

function Legend({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <legend className="font-display text-h3 font-bold text-ink">
      {children}
      {hint && <span className="ml-2 font-sans text-small font-normal text-stone">{hint}</span>}
    </legend>
  );
}

/**
 * O-1 step 1: what, where (1-3 blocks), roughly when. A plain GET form, so the
 * search lives in the URL (shareable, works before scripts load).
 */
export function LostSearchForm({
  categories,
  blocks,
  initial,
  bounds,
}: {
  categories: Category[];
  blocks: Block[];
  initial: { category: string | null; blocks: string[]; when: WhenChoice | null; from: string; to: string };
  /** The days a report may name: 14 days back up to today (rule L1). */
  bounds: { min: string; max: string };
}) {
  const [category, setCategory] = useState(initial.category);
  const [picked, setPicked] = useState(initial.blocks);
  const [when, setWhen] = useState<WhenChoice | null>(initial.when);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [query, setQuery] = useState("");
  const full = picked.length >= MAX_LOST_BLOCKS;
  // 60 blocks don't fit in a row: the picked ones, then what fits the search
  // (or Library and the hostels before anything is typed).
  const matches = (query.trim() ? matchPlaces(blocks, query, 8) : startingPlaces(blocks, [], 4)).concat(
    blocks.filter((b) => b.slug === "somewhere-else"),
  );
  const shown = [
    ...blocks.filter((b) => picked.includes(b.slug)),
    ...matches.filter((b) => !picked.includes(b.slug)),
  ];
  const datesReady = when !== "dates" || (from !== "" && to !== "" && from <= to);
  const ready = Boolean(category) && picked.length > 0 && when !== null && datesReady;

  return (
    <Form action="/lost/new" scroll={false} className="flex flex-col gap-6">
      <fieldset className="min-w-0">
        <Legend>What is it?</Legend>
        <div role="radiogroup" aria-label="What is it?" className="mt-2 flex flex-wrap gap-2">
          {categories.map((c) => (
            <label key={c.id} className={`${chipBase} ${category === c.slug ? chipOn : chipOff}`}>
              <input
                type="radio"
                name="category"
                value={c.slug}
                checked={category === c.slug}
                onChange={() => setCategory(c.slug)}
                className={hiddenInput}
              />
              <CategoryIcon icon={c.icon} className="size-4" />
              {c.name}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="min-w-0">
        <Legend hint="Up to 3">Where?</Legend>
        <input
          type="search"
          aria-label="Find a block or place"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Enter here picks nothing and never sends the form half done.
            if (e.key === "Enter") e.preventDefault();
          }}
          placeholder="Block number, Library, Hostel…"
          autoComplete="off"
          enterKeyHint="done"
          className={dateInput}
        />
        <div role="group" aria-label="Blocks" className="mt-2 flex flex-wrap gap-2">
          {shown.map((b) => {
            const on = picked.includes(b.slug);
            const blocked = !on && full;
            return (
              <label key={b.id} className={`${chipBase} ${on ? chipOn : chipOff} ${blocked ? "opacity-50" : ""}`}>
                <input
                  type="checkbox"
                  name="blocks"
                  value={b.slug}
                  checked={on}
                  disabled={blocked}
                  onChange={() => setPicked((p) => toggleBlock(p, b.slug))}
                  className={hiddenInput}
                />
                {b.name}
              </label>
            );
          })}
        </div>
        {query.trim() && matches.length <= 1 && (
          <p className="mt-1 text-small text-stone">No block by that name. Try a number, or pick &ldquo;Somewhere else&rdquo;.</p>
        )}
        {full && <p className="mt-1 text-small text-stone">That&apos;s 3. Tap one to swap it.</p>}
      </fieldset>

      <fieldset className="min-w-0">
        <Legend>Roughly when?</Legend>
        <div role="radiogroup" aria-label="Roughly when?" className="mt-2 flex flex-wrap gap-2">
          {WHEN.map((w) => (
            <label key={w.id} className={`${chipBase} ${when === w.id ? chipOn : chipOff}`}>
              <input
                type="radio"
                name="when"
                value={w.id}
                checked={when === w.id}
                onChange={() => setWhen(w.id)}
                className={hiddenInput}
              />
              {w.label}
            </label>
          ))}
        </div>
        {when === "dates" && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="text-small font-bold text-ink">
              From
              <input
                type="date"
                name="from"
                value={from}
                min={bounds.min}
                max={to || bounds.max}
                onChange={(e) => setFrom(e.target.value)}
                required
                className={dateInput}
              />
            </label>
            <label className="text-small font-bold text-ink">
              To
              <input
                type="date"
                name="to"
                value={to}
                min={from || bounds.min}
                max={bounds.max}
                onChange={(e) => setTo(e.target.value)}
                required
                className={dateInput}
              />
            </label>
            <p className="col-span-2 text-small text-stone">Up to 14 days back.</p>
          </div>
        )}
      </fieldset>

      <button
        type="submit"
        disabled={!ready}
        className="flex min-h-13 w-full items-center justify-center gap-2 btn-lime rounded-pill bg-lime px-5 font-display text-h3 font-bold text-ink disabled:bg-line disabled:text-stone"
      >
        <Search className="size-5" strokeWidth={2} aria-hidden="true" />
        See what&apos;s been found
      </button>
    </Form>
  );
}
