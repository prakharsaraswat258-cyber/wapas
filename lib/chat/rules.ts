// Pure rules for the chat (B-1). No I/O; "now" is always passed in, so tests
// can pin the clock. Times are worked out in Asia/Kolkata.

import { TIME_ZONE } from "@/lib/format/time";

export const MESSAGE_MAX = 500;
/** Show the character counter once a message gets this long. */
export const COUNTER_FROM = 400;
/** While realtime isn't connected, the open chat refreshes this often. */
export const POLL_MS = 10_000;

/** Control characters the database refuses (it keeps tab and line breaks). */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** The message as it will be sent: no stray control characters, trimmed of spaces and blank lines at either end. */
export function cleanBody(text: string): string {
  return text.replace(CONTROL, "").replace(/^\s+|\s+$/g, "");
}

export function canSend(text: string): boolean {
  const body = cleanBody(text);
  return body.length > 0 && body.length <= MESSAGE_MAX;
}

/**
 * Something that looks like a phone number: 10 or more digits, allowing
 * spaces, dots or dashes between them ("+91 98765 43210"). Not blocked; the
 * chat shows a tip once.
 */
export function looksLikePhoneNumber(text: string): boolean {
  // No lookbehind: older iPhone Safari can't parse it.
  return /(?:\d[\s.\-()]*){9}\d/.test(text);
}

/** The chat is open only while the claim is approved and the post isn't hidden (rule P2). */
export function isChatOpen(claimStatus: string, postStatus: string, blocked = false): boolean {
  // A3: a block either way closes the chat.
  return claimStatus === "approved" && postStatus !== "hidden" && !blocked;
}

const hourFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

function kolkataMinutes(now: Date): number {
  const parts = Object.fromEntries(hourFormat.formatToParts(now).map((p) => [p.type, p.value]));
  return Number(parts.hour) * 60 + Number(parts.minute);
}

function hourLabel(hour: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${hour < 12 ? "am" : "pm"}`;
}

/** Earliest and latest round hours to suggest: daytime only (rule C6). */
const FIRST_HOUR = 9;
const LAST_HOUR = 18;
const MORNING_HOUR = 10;

/**
 * The next round hour at least 30 minutes away, in daytime: "2pm". Before 9am
 * it suggests 10am; after 6pm it suggests "tomorrow 10am".
 */
export function nextMeetTime(now: Date): string {
  const hour = Math.ceil((kolkataMinutes(now) + 30) / 60);
  if (hour < FIRST_HOUR) return hourLabel(MORNING_HOUR);
  if (hour > LAST_HOUR) return `tomorrow ${hourLabel(MORNING_HOUR)}`;
  return hourLabel(hour);
}

/** Tap-to-fill suggestions: a public spot in the item's block, a soft "after class", the nearest desk. */
export function quickReplies({
  blockName,
  deskName,
  now,
}: {
  blockName: string;
  deskName: string | null;
  now: Date;
}): string[] {
  const replies = [`${blockName} ground floor, ${nextMeetTime(now)}?`, "I can come after my next class."];
  if (deskName) replies.push(`Can we meet at ${deskName}?`);
  return replies;
}

export type ChatMessage = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

/** Adds or replaces messages by id, oldest first (newest at the bottom). */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, { ...byId.get(m.id), ...m });
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

/** A message row from a Realtime broadcast payload, or null if it isn't one. */
export function messageFromBroadcast(payload: unknown): ChatMessage | null {
  const record = (payload as { record?: unknown } | null)?.record as Partial<ChatMessage> | undefined;
  if (
    !record ||
    typeof record.id !== "string" ||
    typeof record.sender_id !== "string" ||
    typeof record.body !== "string" ||
    typeof record.created_at !== "string"
  ) {
    return null;
  }
  return {
    id: record.id,
    sender_id: record.sender_id,
    body: record.body,
    created_at: record.created_at,
    read_at: typeof record.read_at === "string" ? record.read_at : null,
  };
}

/** "Seen" shows only under the last message, and only when it's mine and the other side has read it. */
export function seenMessageId(messages: ChatMessage[], myId: string): string | null {
  const last = messages.at(-1);
  return last && last.sender_id === myId && last.read_at ? last.id : null;
}

/** True when the other side has messages I haven't marked read. */
export function hasUnreadFromOther(messages: ChatMessage[], myId: string): boolean {
  return messages.some((m) => m.sender_id !== myId && !m.read_at);
}
