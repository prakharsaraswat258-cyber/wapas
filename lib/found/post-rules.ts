// What a found post needs before it can be posted (rules PO1, PO2). Pure, so
// the form, the server action and the tests share one answer. The database
// function create_found_post checks the same things again.

import { ITEM_NAME_MAX } from "./item-name";
import { isSomewhereElse } from "./places";
import { ID_CARD_SLUG } from "./present";

export const HANDOVER_STATUSES = ["with_finder", "at_desk", "left_in_place"] as const;
export type Handover = (typeof HANDOVER_STATUSES)[number];

export const ROOM_SPOT_MAX = 80;
export const QUESTION_MAX = 120;
export const ANSWER_MAX = 80;

export type PostFields = {
  hasPhoto: boolean;
  blockId: string | null;
  categorySlug: string | null;
  status: Handover | null;
  deskId: string | null;
  question: string;
  answer: string;
  idInitial: string;
  roomSpot: string;
  /** The chosen place's slug: "Somewhere else" needs the spot typed. */
  blockSlug?: string | null;
  /** "What is it?" in the finder's words (optional when a category is tapped). */
  itemName?: string;
};

export type Missing =
  | "photo"
  | "block"
  | "spot"
  | "category"
  | "status"
  | "desk"
  | "question"
  | "answer"
  | "id_initial"
  | "too_long";

export function isHandover(value: unknown): value is Handover {
  return typeof value === "string" && (HANDOVER_STATUSES as readonly string[]).includes(value);
}

export function isIdCard(categorySlug: string | null): boolean {
  return categorySlug === ID_CARD_SLUG;
}

/**
 * The hidden question is asked only when the finder keeps the item and it isn't
 * an ID card. At a desk or left where found, the desk or the spot does the check.
 */
export function asksHiddenDetail(fields: Pick<PostFields, "status" | "categorySlug">): boolean {
  return fields.status === "with_finder" && !isIdCard(fields.categorySlug);
}

/** A single capital letter A-Z, from whatever was typed. */
export function cleanInitial(raw: string): string {
  const letter = raw.trim().slice(0, 1).toUpperCase();
  return /^[A-Z]$/.test(letter) ? letter : "";
}

/** Everything still needed, in the order the form asks for it. Empty = ready to post. */
export function missingForPost(fields: PostFields): Missing[] {
  const missing: Missing[] = [];
  if (!fields.hasPhoto) missing.push("photo");
  if (!fields.blockId) missing.push("block");
  else if (isSomewhereElse(fields.blockSlug) && !fields.roomSpot.trim()) missing.push("spot");
  if (!fields.categorySlug) missing.push("category");
  if (!fields.status) missing.push("status");
  if (fields.status === "at_desk" && !fields.deskId) missing.push("desk");
  if (isIdCard(fields.categorySlug)) {
    if (!cleanInitial(fields.idInitial)) missing.push("id_initial");
  } else if (asksHiddenDetail(fields)) {
    if (!fields.question.trim()) missing.push("question");
    if (!fields.answer.trim()) missing.push("answer");
  }
  if (
    fields.roomSpot.trim().length > ROOM_SPOT_MAX ||
    (fields.itemName ?? "").trim().length > ITEM_NAME_MAX ||
    fields.question.trim().length > QUESTION_MAX ||
    fields.answer.trim().length > ANSWER_MAX
  ) {
    missing.push("too_long");
  }
  return missing;
}

export function canPost(fields: PostFields): boolean {
  return missingForPost(fields).length === 0;
}

const missingWords: Record<Missing, string> = {
  photo: "a photo",
  block: "where you found it",
  spot: "where exactly",
  category: "what it is",
  status: "what you did with it",
  desk: "the desk",
  question: "a question for the owner",
  answer: "its answer",
  id_initial: "the first letter of the name",
  too_long: "shorter text",
};

/** "Still needed: where you found it and what it is." */
export function missingHint(missing: Missing[]): string {
  if (missing.length === 0) return "";
  const words = missing.map((m) => missingWords[m]);
  const list = words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
  return `Still needed: ${list}.`;
}
