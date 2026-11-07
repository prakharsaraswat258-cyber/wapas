// Pure rules for returns, points and badges (rules RT1-RT4, R1-R3). The
// database functions confirm_return / mark_returned / dispute_return hold the
// same rules; these decide what each screen shows. Points per return live in
// lib/rules/time.ts (the 30-day pair rule takes "now").

/**
 * Badges at 1, 5, 10 and 25 confirmed returns (R2) that earned points: a
 * 0-point return under R3 doesn't move you towards a badge.
 */
export const BADGE_LEVELS = [1, 5, 10, 25] as const;
export type BadgeLevel = (typeof BADGE_LEVELS)[number];

export const THANK_YOU_MAX = 140;
export const THANK_YOU_SUGGESTIONS = ["Thank you so much!", "You saved my day."] as const;

/** The badge earned on reaching this many confirmed returns, if any. */
export function badgeFor(confirmedReturns: number): BadgeLevel | null {
  return (BADGE_LEVELS as readonly number[]).includes(confirmedReturns) ? (confirmedReturns as BadgeLevel) : null;
}

/** Every badge earned by this many confirmed returns. */
export function badgesFor(confirmedReturns: number): BadgeLevel[] {
  return BADGE_LEVELS.filter((level) => confirmedReturns >= level);
}

/** The next badge to aim for, or null after the last one. */
export function nextBadge(confirmedReturns: number): BadgeLevel | null {
  return BADGE_LEVELS.find((level) => level > confirmedReturns) ?? null;
}

export function badgeName(level: number): string {
  return level === 1 ? "First return" : `${level} returns`;
}

export const RETURN_COLUMNS = "marked_by, owner_confirmed_at, disputed, thank_you, points_given, badge_level";

/** A return row as the finder or the owner reads it (RLS). */
export type ReturnRow = {
  marked_by: string;
  owner_confirmed_at: string | null;
  disputed: boolean;
  thank_you: string | null;
  points_given: number;
  badge_level: number | null;
};

/** Where the handover is, for B-1 / B-2, F-3 and the claim page. */
export type Handover =
  /** Nobody has tapped "returned" yet. */
  | { kind: "none" }
  /** The finder said it's back; the owner is asked to confirm (RT1). */
  | { kind: "asked" }
  /** The owner said "not yet": the founder is sorting it out (RT4). */
  | { kind: "disputed" }
  /** The owner confirmed: it counts (RT2). */
  | { kind: "returned"; thankYou: string | null; points: number; badge: number | null };

export function handoverState(row: ReturnRow | null): Handover {
  if (!row) return { kind: "none" };
  if (row.owner_confirmed_at) {
    return { kind: "returned", thankYou: row.thank_you, points: row.points_given, badge: row.badge_level };
  }
  if (row.disputed) return { kind: "disputed" };
  return { kind: "asked" };
}

/** Clean a thank-you the way the database checks it: one trimmed line, 1-140 characters. */
export function cleanThankYou(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function canSendThankYou(text: string): boolean {
  const clean = cleanThankYou(text);
  return clean.length > 0 && clean.length <= THANK_YOU_MAX;
}

/** "1 item returned through Wapas" / "12 items ...". Nothing at all for 0 (promise 5). */
export function returnCountLine(count: number): string | null {
  if (!Number.isInteger(count) || count <= 0) return null;
  return `${count} ${count === 1 ? "item" : "items"} returned through Wapas`;
}

export const POINTS_LIMITED_LINE = "Thanks! (Points are limited to one return per person each month.)";

/** The owner's word for their item, as in the database alerts: "your bottle", "your item". */
export function ownerItemNoun(categorySlug: string | null | undefined): string {
  switch (categorySlug) {
    case "water-bottle":
      return "bottle";
    case "earphones":
      return "earphones";
    case "phone":
      return "phone";
    case "id-card":
      return "ID card";
    case "bag":
      return "bag";
    default:
      return "item";
  }
}

/** A short string that changes whenever the handover does (the chat re-reads on change). */
export function handoverKey(row: ReturnRow | null): string {
  if (!row) return "none";
  return [row.marked_by, row.owner_confirmed_at ?? "", row.disputed ? "d" : "", row.thank_you ?? ""].join("|");
}
