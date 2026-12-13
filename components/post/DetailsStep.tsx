"use client";

import { Camera, EyeOff, Hand, Info, LoaderCircle, MapPin, Search, ShieldCheck, Users, WifiOff } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BlockTag } from "@/components/found/BlockTag";
import type { Block, Desk, PostingCategory } from "@/lib/found/data";
import { guessCategorySlug, ITEM_NAME_MAX } from "@/lib/found/item-name";
import { isSomewhereElse, matchPlaces, startingPlaces } from "@/lib/found/places";
import {
  ANSWER_MAX,
  asksHiddenDetail,
  cleanInitial,
  isIdCard,
  QUESTION_MAX,
  ROOM_SPOT_MAX,
  type Handover,
  type Missing,
  missingHint,
} from "@/lib/found/post-rules";

export type DetailValues = {
  blockId: string | null;
  roomSpot: string;
  categoryId: string | null;
  /** True once the finder taps a category: typing no longer changes it. */
  categoryPicked: boolean;
  /** "What is it?" in the finder's words. */
  itemName: string;
  status: Handover | null;
  question: string;
  answer: string;
  idInitial: string;
};

export type PublishPhase = "idle" | "publishing" | "offline" | "error";

const inputClass =
  "mt-2 min-h-12 w-full rounded-card border-[1.5px] border-line bg-white px-3 text-ink outline-none placeholder:text-stone focus:border-teal";

function Chip({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={`relative inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-pill border px-4 text-small whitespace-nowrap has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal ${
        checked ? "border-teal bg-teal font-bold text-white" : "border-line bg-white text-ink"
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0" />
      {children}
    </label>
  );
}

function Choice({
  checked,
  onChange,
  icon: Icon,
  title,
  note,
}: {
  checked: boolean;
  onChange: () => void;
  icon: typeof Hand;
  title: string;
  note?: string;
}) {
  return (
    <label
      className={`relative flex min-h-14 cursor-pointer items-center gap-3 rounded-card border-[1.5px] bg-white px-3 py-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal ${
        checked ? "border-teal" : "border-line"
      }`}
    >
      <input type="radio" name="handover" checked={checked} onChange={onChange} className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0" />
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-pill ${checked ? "bg-teal text-white" : "bg-paper text-teal"}`}
      >
        <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span className="flex flex-col">
        <span className={checked ? "font-bold text-ink" : "text-ink"}>{title}</span>
        {note && <span className="text-small text-stone">{note}</span>}
      </span>
    </label>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-6 min-w-0">
      <legend className="font-display text-h3 font-bold text-ink">{title}</legend>
      {children}
    </fieldset>
  );
}

/**
 * One search field for the place: a block number ("34"), a named place
 * (Library, a hostel), or "Somewhere else" with the spot typed. Once picked,
 * it folds to one chip, with the room or spot under it.
 */
function PlacePicker({
  blocks,
  recentSlugs,
  chosen,
  roomSpot,
  onPick,
  onSpot,
}: {
  blocks: Block[];
  recentSlugs: string[];
  chosen: Block | null;
  roomSpot: string;
  /** spot: a new room or spot to set with the place (undefined keeps it). */
  onPick: (block: Block | null, spot?: string) => void;
  onSpot: (spot: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [focusSearch, setFocusSearch] = useState(false);
  const somewhere = blocks.find((b) => isSomewhereElse(b.slug)) ?? null;
  const typed = query.trim();
  const list = typed ? matchPlaces(blocks, typed) : startingPlaces(blocks, recentSlugs);

  if (chosen) {
    const elsewhere = isSomewhereElse(chosen.slug);
    return (
      <>
        <div className="mt-2 flex items-center gap-2">
          <div role="radiogroup" aria-label="Block" className="flex">
            <Chip name="block" checked onChange={() => {}}>
              <MapPin className="size-4" strokeWidth={1.75} aria-hidden="true" />
              {chosen.name}
            </Chip>
          </div>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setFocusSearch(true);
              onPick(null, elsewhere ? "" : undefined);
            }}
            className="min-h-10 px-2 text-small font-bold text-teal underline underline-offset-4"
          >
            Change
          </button>
        </div>
        <label htmlFor="room-spot" className="mt-3 block text-small font-bold text-ink">
          {elsewhere ? (
            "Where exactly?"
          ) : (
            <>
              Room or spot <span className="font-normal text-stone">(optional)</span>
            </>
          )}
        </label>
        <input
          id="room-spot"
          value={roomSpot}
          onChange={(e) => onSpot(e.target.value)}
          maxLength={ROOM_SPOT_MAX}
          placeholder={elsewhere ? "Road by Block 32, Uni Mall, the park…" : "Room 302, back row"}
          autoComplete="off"
          autoFocus={elsewhere && !roomSpot}
          className={inputClass}
        />
      </>
    );
  }

  const pick = (b: Block) => {
    // Typed a place that isn't a block: it becomes the spot for "Somewhere else".
    if (isSomewhereElse(b.slug)) onPick(b, typed && list.length === 0 ? typed : "");
    else onPick(b);
  };

  return (
    <>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 mt-1 size-5 -translate-y-1/2 text-stone"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <input
          id="place-search"
          type="search"
          aria-label="Block number or place"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const first = list[0] ?? (typed ? somewhere : null);
            if (first) pick(first);
          }}
          placeholder="Block number, Library, Hostel…"
          autoComplete="off"
          enterKeyHint="done"
          autoFocus={focusSearch}
          className={`${inputClass} pl-10`}
        />
      </div>
      <div role="radiogroup" aria-label="Block" className="mt-2 flex flex-wrap gap-2">
        {list.map((b) => (
          <Chip key={b.id} name="block" checked={false} onChange={() => pick(b)}>
            {b.name}
          </Chip>
        ))}
        {somewhere && (
          <Chip name="block" checked={false} onChange={() => pick(somewhere)}>
            {somewhere.name}
          </Chip>
        )}
      </div>
      {typed && list.length === 0 && (
        <p className="mt-1 text-small text-stone">No block by that name. Pick &ldquo;Somewhere else&rdquo; to keep what you typed.</p>
      )}
    </>
  );
}

export function DetailsStep({
  values,
  onChange,
  blocks,
  recentSlugs,
  categories,
  handoverDesk,
  securityDesk,
  thumbUrl,
  missing,
  lookingHint,
  phase,
  error,
  onRetake,
  onPost,
}: {
  values: DetailValues;
  onChange: (patch: Partial<DetailValues>) => void;
  /** Every place, in number order. */
  blocks: Block[];
  /** Recently used places on this phone (the pre-picked one first). */
  recentSlugs: string[];
  categories: PostingCategory[];
  /** The nearest listed desk for the chosen block; null hides "Left at a desk". */
  handoverDesk: Desk | null;
  /** The nearest security desk, named in the valuable nudge (rule PO3). */
  securityDesk: Desk | null;
  thumbUrl: string | null;
  missing: Missing[];
  /** "1 person lost a bottle near Block 33 this week…" (rule L4); null hides it. */
  lookingHint: string | null;
  phase: PublishPhase;
  error: string | null;
  onRetake: () => void;
  onPost: () => void;
}) {
  const block = blocks.find((b) => b.id === values.blockId) ?? null;
  const category = categories.find((c) => c.id === values.categoryId) ?? null;
  const idCard = isIdCard(category?.slug ?? null);
  const asks = asksHiddenDetail({ status: values.status, categorySlug: category?.slug ?? null });
  const busy = phase === "publishing";

  return (
    <div className="pb-4">
      <div className="mt-3 flex items-center gap-3">
        <div className="relative aspect-[4/3] w-32 shrink-0 overflow-hidden rounded-card bg-line">
          {thumbUrl && (
            // A local blob URL of the processed thumbnail; next/image can't optimise it.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl} alt="Your photo" className="size-full object-cover" />
          )}
          {block && <BlockTag name={block.name} size="sm" className="absolute bottom-2 left-0" />}
        </div>
        <button
          type="button"
          onClick={onRetake}
          className="inline-flex min-h-11 items-center gap-2 rounded-pill border-[1.5px] border-teal bg-white px-4 transition hover:bg-teal-soft active:scale-[0.98] font-bold text-teal"
        >
          <Camera className="size-5" strokeWidth={1.75} aria-hidden="true" />
          Retake
        </button>
      </div>

      {idCard && (
        <div className="mt-4 flex gap-2 rounded-card border-[1.5px] border-teal bg-white p-3 text-small text-ink">
          <EyeOff className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
          <p>
            <strong>Cover the name, photo and number first.</strong> Only the owner will see this photo. If they show,{" "}
            <button type="button" onClick={onRetake} className="font-bold link">
              retake it
            </button>
            .
          </p>
        </div>
      )}

      <Section title="Where did you find it?">
        <PlacePicker
          blocks={blocks}
          recentSlugs={recentSlugs}
          chosen={block}
          roomSpot={values.roomSpot}
          onPick={(b, spot) => onChange({ blockId: b?.id ?? null, ...(spot !== undefined ? { roomSpot: spot } : {}) })}
          onSpot={(roomSpot) => onChange({ roomSpot })}
        />
      </Section>

      <div className="mt-6">
        <label htmlFor="item-name" className="block font-display text-h3 font-bold text-ink">
          What is it?
        </label>
        <input
          id="item-name"
          value={values.itemName}
          onChange={(e) => {
            const itemName = e.target.value;
            if (values.categoryPicked) return onChange({ itemName });
            const slug = itemName.trim() ? (guessCategorySlug(itemName) ?? "other") : null;
            onChange({ itemName, categoryId: categories.find((c) => c.slug === slug)?.id ?? null });
          }}
          maxLength={ITEM_NAME_MAX}
          placeholder="Water bottle, charger, jacket…"
          autoComplete="off"
          className={inputClass}
        />
        <div className="-mx-side mt-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div role="radiogroup" aria-label="Category" className="flex w-max gap-2 px-side py-1">
            {categories
              .filter((c) => c.slug !== "other" || c.id === values.categoryId)
              .map((c) => (
                <Chip
                  key={c.id}
                  name="category"
                  checked={c.id === values.categoryId}
                  onChange={() => onChange({ categoryId: c.id, categoryPicked: true })}
                >
                  {c.name}
                </Chip>
              ))}
          </div>
        </div>
        {!idCard && <p className="mt-1 text-small text-stone">Keep it short. Leave out details only the owner would know.</p>}
        {category?.is_valuable && (
          <div className="mt-3 flex gap-2 rounded-card bg-teal p-3 text-small text-white" role="note">
            <Info className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <p>
              {securityDesk ? (
                <>
                  Best handed to <strong>{securityDesk.name}</strong>, {securityDesk.hours}.
                </>
              ) : (
                <>
                  Best handed to a security desk.{" "}
                  <Link href="/desks" className="font-bold underline underline-offset-4">
                    See the desks
                  </Link>
                </>
              )}{" "}
              You can still post it with &ldquo;I have it&rdquo;.
            </p>
          </div>
        )}
        {lookingHint && (
          <p
            data-testid="looking-hint"
            aria-live="polite"
            className="mt-3 flex gap-2 rounded-card border-[1.5px] border-teal bg-white p-3 text-small text-ink"
          >
            <Users className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
            <span>{lookingHint}</span>
          </p>
        )}
      </div>

      <Section title="What did you do with it?">
        <div role="radiogroup" aria-label="What did you do with it?" className="mt-2 flex flex-col gap-2">
          <Choice
            icon={Hand}
            title="I have it"
            checked={values.status === "with_finder"}
            onChange={() => onChange({ status: "with_finder" })}
          />
          {handoverDesk && (
            <Choice
              icon={ShieldCheck}
              title={`Left at ${handoverDesk.name}`}
              note={handoverDesk.where_in_block}
              checked={values.status === "at_desk"}
              onChange={() => onChange({ status: "at_desk" })}
            />
          )}
          <Choice
            icon={MapPin}
            title="Left it where I found it"
            checked={values.status === "left_in_place"}
            onChange={() => onChange({ status: "left_in_place" })}
          />
        </div>
      </Section>

      {idCard && (
        <div className="mt-6">
          <label htmlFor="id-initial" className="block font-display text-h3 font-bold text-ink">
            First letter of the name on the card
          </label>
          <input
            id="id-initial"
            value={values.idInitial}
            onChange={(e) => onChange({ idInitial: cleanInitial(e.target.value) })}
            maxLength={1}
            autoCapitalize="characters"
            autoComplete="off"
            className={`${inputClass} w-16 text-center font-display text-h2 font-bold uppercase`}
          />
          <p className="mt-2 text-small text-stone">
            People see &ldquo;name starts with {values.idInitial || "P"}&rdquo;. Whoever claims it types the full name.
          </p>
        </div>
      )}

      {asks && (
        <div className="mt-6 rounded-card border border-line bg-white p-4">
          <label htmlFor="hidden-question" className="block font-display text-h3 font-bold text-ink">
            Ask the owner something only they&apos;d know
          </label>
          <input
            id="hidden-question"
            value={values.question}
            onChange={(e) => onChange({ question: e.target.value })}
            maxLength={QUESTION_MAX}
            autoComplete="off"
            className={inputClass}
          />
          {category && category.question_suggestions.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2" aria-label="Suggested questions">
              {category.question_suggestions.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onChange({ question: q })}
                  className="min-h-10 rounded-pill border border-dashed border-teal bg-paper px-3 text-left text-small text-teal"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          <label htmlFor="hidden-answer" className="mt-4 block text-small font-bold text-ink">
            Their answer should be
          </label>
          <input
            id="hidden-answer"
            value={values.answer}
            onChange={(e) => onChange({ answer: e.target.value })}
            maxLength={ANSWER_MAX}
            autoComplete="off"
            className={inputClass}
          />
          <p className="mt-2 text-small text-stone">Only you see the answer. You check it before handing anything over.</p>
        </div>
      )}

      <p className="mt-6 text-small text-alert">
        Wapas is for lost items. If something was stolen, report it to campus security or the police.
      </p>

      <div className="sticky bottom-[calc(var(--spacing-bar)+env(safe-area-inset-bottom))] -mx-side mt-6 border-t border-line bg-paper px-side pt-3 pb-3">
        {phase === "offline" && (
          <p role="alert" className="mb-2 flex gap-2 text-small text-alert">
            <WifiOff className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            No connection. We&apos;ll keep your post here. Try again.
          </p>
        )}
        {phase === "error" && error && (
          <p role="alert" className="mb-2 text-small text-alert">
            {error}
          </p>
        )}
        {missing.length > 0 && phase === "idle" && <p className="mb-2 text-small text-stone">{missingHint(missing)}</p>}
        <button
          type="button"
          onClick={onPost}
          disabled={missing.length > 0 || busy}
          className="flex min-h-13 w-full items-center justify-center gap-2 btn-lime rounded-pill bg-lime px-5 font-display text-h3 font-bold text-ink disabled:bg-line disabled:text-stone"
        >
          {busy && <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" strokeWidth={2} aria-hidden="true" />}
          {busy ? "Posting…" : phase === "offline" || phase === "error" ? "Try again" : "Post"}
        </button>
      </div>
    </div>
  );
}
