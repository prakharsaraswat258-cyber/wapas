// Time-based rules in one pure module. Every function takes "now" so tests can
// fast-forward. The database trigger on found_posts uses the same closes_at rule.

export const OPEN_STATUSES = ["with_finder", "at_desk", "left_in_place"] as const;
export type OpenStatus = (typeof OPEN_STATUSES)[number];

export const FOUND_POST_STATUSES = [
  ...OPEN_STATUSES,
  "claimed",
  "returned",
  "returned_unconfirmed",
  "unclaimed_closed",
  "hidden",
] as const;
export type FoundPostStatus = (typeof FOUND_POST_STATUSES)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Found posts stay open this many days (left_in_place: fewer, the item may move). */
export const OPEN_DAYS = 60;
export const LEFT_IN_PLACE_OPEN_DAYS = 3;

/** The home feed shows posts created in the last 7 days. */
export const RECENT_FEED_DAYS = 7;

export function isOpenStatus(status: string): status is OpenStatus {
  return (OPEN_STATUSES as readonly string[]).includes(status);
}

/** Default closes_at: created_at + 60 days, or + 3 days when left where found. */
export function closesAtFor(createdAt: Date, status: string): Date {
  const days = status === "left_in_place" ? LEFT_IN_PLACE_OPEN_DAYS : OPEN_DAYS;
  return new Date(createdAt.getTime() + days * DAY_MS);
}

/** Open = an open status and now < closes_at. */
export function isOpen(post: { status: string; closes_at: string | Date }, now: Date): boolean {
  return isOpenStatus(post.status) && now.getTime() < new Date(post.closes_at).getTime();
}

/** The earliest created_at that still belongs in the recent feed. */
export function recentFeedSince(now: Date): Date {
  return new Date(now.getTime() - RECENT_FEED_DAYS * DAY_MS);
}

/** In the home feed = open and created in the last 7 days. */
export function isInRecentFeed(
  post: { status: string; closes_at: string | Date; created_at: string | Date },
  now: Date,
): boolean {
  return (
    isOpen(post, now) &&
    new Date(post.created_at).getTime() >= recentFeedSince(now).getTime()
  );
}

// Claim limits (rule C2). The database function submit_claim applies the same numbers.

/** Rejections in this many days count towards the limit. */
export const CLAIM_REJECTION_WINDOW_DAYS = 30;
/** A limit reached pauses claiming for this many days. */
export const CLAIM_PAUSE_DAYS = 7;

/** The earliest decided_at that still counts as a recent rejection. */
export function claimRejectionWindowStart(now: Date): Date {
  return new Date(now.getTime() - CLAIM_REJECTION_WINDOW_DAYS * DAY_MS);
}

/** When a pause that starts now ends. */
export function claimPauseEnds(now: Date): Date {
  return new Date(now.getTime() + CLAIM_PAUSE_DAYS * DAY_MS);
}

/** Paused = a pause end in the future. */
export function isClaimPaused(pausedUntil: string | Date | null, now: Date): boolean {
  return pausedUntil !== null && new Date(pausedUntil).getTime() > now.getTime();
}

// Return points (rules R1, R3). The database function confirm_return applies the same numbers.

/** An owner-confirmed return earns the finder this many points (R1). */
export const RETURN_POINTS = 10;
/** Between the same two people, only the first rewarded return in this many days earns points (R3). */
export const RETURN_PAIR_WINDOW_DAYS = 30;

/** An earlier return, as confirm_return sees it. */
export type EarlierReturn = {
  finderId: string | null;
  ownerId: string | null;
  confirmedAt: string | Date | null;
  pointsGiven: number;
};

/**
 * Points for a return the owner confirms now: 10, or 0 when the same two
 * people (either way round) already had a rewarded return in the last 30 days.
 * Posting, claiming and unconfirmed returns never reach this (they earn 0).
 */
export function pointsForReturn(
  pair: { finderId: string; ownerId: string },
  earlier: EarlierReturn[],
  now: Date,
): number {
  const since = now.getTime() - RETURN_PAIR_WINDOW_DAYS * DAY_MS;
  const samePair = (r: EarlierReturn) =>
    (r.finderId === pair.finderId && r.ownerId === pair.ownerId) ||
    (r.finderId === pair.ownerId && r.ownerId === pair.finderId);
  const rewardedRecently = earlier.some(
    (r) => samePair(r) && r.pointsGiven > 0 && r.confirmedAt !== null && new Date(r.confirmedAt).getTime() > since,
  );
  return rewardedRecently ? 0 : RETURN_POINTS;
}

// ---------------------------------------------------------------------------
// Alerts (N1 / D2)
// ---------------------------------------------------------------------------

const MINUTE_MS = 60 * 1000;
/** A pushed alert still unread after this long is emailed too. */
export const PUSH_GRACE_MINUTES = 30;
/** Pushes are sent for alerts this recent; older ones are left to email. */
export const PUSH_WINDOW_MINUTES = 30;
/** India has one time zone and no daylight saving: UTC+5:30. */
const KOLKATA_OFFSET_MS = 330 * MINUTE_MS;

export type AlertTimes = {
  created_at: string | Date;
  pushed_at: string | Date | null;
  emailed_at: string | Date | null;
  read_at: string | Date | null;
};

/**
 * Whether the email fallback should send this alert now. Never for one that's
 * read or already emailed. With push off it goes on the next tick; with push
 * on, only once it has been unread for more than 30 minutes since the push
 * (or since it was made, if no push got through).
 */
export function isEmailDue(alert: AlertTimes, pushOn: boolean, now: Date): boolean {
  if (alert.read_at !== null || alert.emailed_at !== null) return false;
  if (!pushOn) return true;
  const since = new Date(alert.pushed_at ?? alert.created_at).getTime();
  return now.getTime() - since > PUSH_GRACE_MINUTES * MINUTE_MS;
}

/** Alerts made after this are still worth a push; older ones wait for email. */
export function pushWindowStart(now: Date): Date {
  return new Date(now.getTime() - PUSH_WINDOW_MINUTES * MINUTE_MS);
}

/** Midnight at the start of the next day in Kolkata, as a UTC instant. */
export function nextKolkataMidnight(now: Date): Date {
  const local = now.getTime() + KOLKATA_OFFSET_MS;
  const nextLocalDay = Math.floor(local / DAY_MS) * DAY_MS + DAY_MS;
  return new Date(nextLocalDay - KOLKATA_OFFSET_MS);
}

/** Whether email sending is paused (the provider's daily cap was hit). */
export function isEmailPaused(pausedUntil: string | Date | null, now: Date): boolean {
  return pausedUntil !== null && new Date(pausedUntil).getTime() > now.getTime();
}

// ---------------------------------------------------------------------------
// Lost reports (rules L1, L3, L7, D4). Days are Kolkata calendar days written
// "YYYY-MM-DD". The database uses the same rules (private.lost_window_fits,
// private.check_lost_input, private.search_found_posts).
// ---------------------------------------------------------------------------

/** A lost report reaches back at most this many days (L1). */
export const LOST_DAYS_BACK = 14;
/** An item found up to this many days after the last lost day still matches (L3). */
export const LOST_WINDOW_GRACE_DAYS = 2;
/** Lost reports expire after this many days (L7). */
export const LOST_REPORT_DAYS = 30;
/** Search results posted this many days ago or more are "older, may have moved" (D4). */
export const OLDER_RESULT_DAYS = 8;
/** Older results go back this far (D4). */
export const OLDER_RESULT_MAX_DAYS = 60;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Whether a string is a real calendar day "YYYY-MM-DD". */
export function isDayKey(value: unknown): value is string {
  if (typeof value !== "string" || !DAY_KEY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** The Kolkata calendar day of an instant, "YYYY-MM-DD". */
export function kolkataDayKey(at: string | Date): string {
  const local = new Date(new Date(at).getTime() + KOLKATA_OFFSET_MS);
  return local.toISOString().slice(0, 10);
}

/** A day key moved by whole days. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from one day key to another (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** L3, time part: found on a Kolkata day from lostFrom to lostTo + 2 days. */
export function isWithinLostWindow(foundAt: string | Date, lostFrom: string, lostTo: string): boolean {
  const day = kolkataDayKey(foundAt);
  return day >= lostFrom && day <= addDays(lostTo, LOST_WINDOW_GRACE_DAYS);
}

/** The days a lost report may name (L1): from 14 days before the anchor day up to today. */
export function lostDayBounds(now: Date, anchor: Date = now): { min: string; max: string } {
  return { min: addDays(kolkataDayKey(anchor), -LOST_DAYS_BACK), max: kolkataDayKey(now) };
}

export type LostWhen = "today" | "yesterday" | "week";

/** The quick "roughly when" choices as day ranges. "This week" is the last 7 days. */
export function lostRangeFor(when: LostWhen, now: Date): { from: string; to: string } {
  const today = kolkataDayKey(now);
  if (when === "today") return { from: today, to: today };
  if (when === "yesterday") {
    const y = addDays(today, -1);
    return { from: y, to: y };
  }
  return { from: addDays(today, -6), to: today };
}

/** Problems with a day range, or null when it's fine (L1). Same checks as the database. */
export function lostRangeProblem(
  from: string,
  to: string,
  now: Date,
  anchor: Date = now,
): string | null {
  if (!isDayKey(from) || !isDayKey(to)) return "Say roughly when you lost it.";
  if (from > to) return "The first day should come before the last.";
  const { min, max } = lostDayBounds(now, anchor);
  if (to > max) return "Pick days that have already happened.";
  if (from < min) return `Pick days in the last ${LOST_DAYS_BACK} days.`;
  if (daysBetween(from, to) > LOST_DAYS_BACK) return `Pick ${LOST_DAYS_BACK + 1} days or fewer.`;
  return null;
}

/** When a lost report made at createdAt expires (L7). */
export function lostReportExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + LOST_REPORT_DAYS * DAY_MS);
}

/** D4: a search result posted 8 or more days ago is shown below, tagged "may have moved". */
export function isOlderResult(createdAt: string | Date, now: Date): boolean {
  return now.getTime() - new Date(createdAt).getTime() >= OLDER_RESULT_DAYS * DAY_MS;
}

/** Whole days since a post was made, for "Posted N days ago". */
export function daysSince(createdAt: string | Date, now: Date): number {
  return Math.floor((now.getTime() - new Date(createdAt).getTime()) / DAY_MS);
}
