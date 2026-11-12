// The one place dates and times become text. Everything renders in Asia/Kolkata,
// because servers run in UTC. Functions take "now" so tests can pin it.

export const TIME_ZONE = "Asia/Kolkata";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

const dayKeyFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// Day, month and year as numbers in Kolkata; month names come from a fixed list
// because en-GB writes September as "Sept" and the format is d MMM yyyy.
const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function kolkataParts(date: Date) {
  const parts = Object.fromEntries(partsFormat.formatToParts(date).map((p) => [p.type, p.value]));
  return { day: Number(parts.day), month: MONTHS[Number(parts.month) - 1], year: parts.year };
}

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

/** Calendar day in Kolkata as YYYY-MM-DD. */
function kolkataDay(date: Date): string {
  return dayKeyFormat.format(date);
}

/** Whole calendar days between two instants, counted in Kolkata. */
function kolkataDaysBetween(earlier: Date, later: Date): number {
  const a = Date.parse(`${kolkataDay(earlier)}T00:00:00Z`);
  const b = Date.parse(`${kolkataDay(later)}T00:00:00Z`);
  return Math.round((b - a) / (24 * HOUR_MS));
}

/** "2 Nov 2026". Date-only strings ("2026-11-02") are read as that calendar day. */
export function formatDate(value: string | Date): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    // Noon UTC is the same calendar day in Kolkata (UTC+5:30).
    return formatDate(new Date(`${value}T12:00:00Z`));
  }
  const { day, month, year } = kolkataParts(toDate(value));
  return `${day} ${month} ${year}`;
}

const LONG_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** The month in Kolkata ("November 2026"), or the month before it with `back = 1`. */
export function monthLabel(now: Date, back = 0): string {
  const parts = Object.fromEntries(partsFormat.formatToParts(now).map((p) => [p.type, p.value]));
  const index = Number(parts.year) * 12 + Number(parts.month) - 1 - back;
  return `${LONG_MONTHS[index % 12]} ${Math.floor(index / 12)}`;
}

/** "3 Nov" in Kolkata. */
export function formatShortDate(value: string | Date): string {
  const { day, month } = kolkataParts(toDate(value));
  return `${day} ${month}`;
}

/** "just now", "5 minutes ago", "2 hours ago", "yesterday", "3 days ago", then "on 3 Nov". */
export function timeAgo(value: string | Date, now: Date): string {
  const date = toDate(value);
  const diff = Math.max(0, now.getTime() - date.getTime());
  if (diff < MINUTE_MS) return "just now";
  if (diff < HOUR_MS) {
    const minutes = Math.floor(diff / MINUTE_MS);
    return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
  }
  if (diff < 24 * HOUR_MS) {
    const hours = Math.floor(diff / HOUR_MS);
    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  }
  const days = kolkataDaysBetween(date, now);
  if (days <= 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return `on ${formatShortDate(date)}`;
}

/** Compact form for cards: "now", "35 min ago", "2 h ago", "3 d ago", then "3 Nov". */
export function shortTimeAgo(value: string | Date, now: Date): string {
  const date = toDate(value);
  const diff = Math.max(0, now.getTime() - date.getTime());
  if (diff < MINUTE_MS) return "now";
  if (diff < HOUR_MS) return `${Math.floor(diff / MINUTE_MS)} min ago`;
  if (diff < 24 * HOUR_MS) return `${Math.floor(diff / HOUR_MS)} h ago`;
  const days = kolkataDaysBetween(date, now);
  if (days < 7) return `${Math.max(1, days)} d ago`;
  return formatShortDate(date);
}

/** "today", "yesterday" or "3 Nov", by Kolkata calendar day. */
export function dayLabel(value: string | Date, now: Date): string {
  const days = kolkataDaysBetween(toDate(value), now);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return formatShortDate(toDate(value));
}

const clockFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "2:05 pm" in Kolkata. */
export function formatClock(value: string | Date): string {
  const parts = Object.fromEntries(clockFormat.formatToParts(toDate(value)).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour);
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${parts.minute} ${hour < 12 ? "am" : "pm"}`;
}

/** Under a chat message: "2:05 pm" today, else "3 Nov, 2:05 pm" (Kolkata days). */
export function messageTime(value: string | Date, now: Date): string {
  const date = toDate(value);
  return kolkataDay(date) === kolkataDay(now) ? formatClock(date) : `${formatShortDate(date)}, ${formatClock(date)}`;
}

// Day-only values ("YYYY-MM-DD", a Kolkata calendar day already) for lost reports.

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dayKeyParts(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  return { day: date.getUTCDate(), month: MONTHS[date.getUTCMonth()], weekday: WEEKDAYS[date.getUTCDay()] };
}

function daysAgoOf(day: string, now: Date): number {
  return Math.round((Date.parse(`${kolkataDay(now)}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / (24 * HOUR_MS));
}

/** A weekday within the last 6 days ("Mon"), else "3 Nov". */
function shortDay(day: string, now: Date): string {
  const ago = daysAgoOf(day, now);
  const parts = dayKeyParts(day);
  return ago >= 0 && ago <= 6 ? parts.weekday : `${parts.day} ${parts.month}`;
}

/**
 * "Looking for" days: "Today", "Yesterday", "Mon", "3 Nov" for one day;
 * "Mon–Wed" or "28 Oct–3 Nov" for a range.
 */
export function lostDaysLabel(from: string, to: string, now: Date): string {
  if (from === to) {
    const ago = daysAgoOf(from, now);
    if (ago === 0) return "Today";
    if (ago === 1) return "Yesterday";
    return shortDay(from, now);
  }
  return `${shortDay(from, now)}–${shortDay(to, now)}`;
}

/** "9 Nov", "9–11 Nov", "30 Oct–2 Nov". */
export function formatDayRange(from: string, to: string): string {
  const a = dayKeyParts(from);
  const b = dayKeyParts(to);
  if (from === to) return `${a.day} ${a.month}`;
  if (a.month === b.month) return `${a.day}–${b.day} ${b.month}`;
  return `${a.day} ${a.month}–${b.day} ${b.month}`;
}
