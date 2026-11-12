// Reports, blocks and account deletion (rules A1-A6, M2, P3). Pure: shared by
// the report sheet, the server actions and the founder email. The database
// checks everything again (public.report_content, public.set_block).

export const REPORT_REASONS = [
  { value: "fake_post", label: "Fake post" },
  { value: "personal_data", label: "Personal data in photo" },
  { value: "abusive", label: "Abusive" },
  { value: "scam", label: "Scam / asking for money" },
  { value: "other", label: "Other" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];
export type ReportTarget = "post" | "message" | "person" | "claim";

export const REPORT_NOTE_MAX = 300;

export const REPORT_THANKS = "Thanks. The founder will look at this within 24 hours.";
export const REPORT_ALREADY = "You've already reported this.";

/** What each target is called on the sheet. */
export const REPORT_TARGET_NAME: Record<ReportTarget, string> = {
  post: "this post",
  message: "this message",
  person: "this person",
  claim: "this claim",
};

export function isReportReason(value: unknown): value is ReportReason {
  return REPORT_REASONS.some((r) => r.value === value);
}

export function isReportTarget(value: unknown): value is ReportTarget {
  return value === "post" || value === "message" || value === "person" || value === "claim";
}

export function reasonLabel(reason: string): string {
  return REPORT_REASONS.find((r) => r.value === reason)?.label ?? reason;
}

/** Collapses spaces at the ends; null when empty. Newlines inside are kept. */
export function cleanNote(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const note = raw.replace(/\r\n?/g, "\n").trim();
  return note.length > 0 ? note : null;
}

/** A6: an abusive message must be removed within 24 hours. */
export function isUrgent(target: ReportTarget, reason: ReportReason): boolean {
  return target === "message" && reason === "abusive";
}

/** A2: a post hides itself at this many reports from different accounts. */
export const AUTO_HIDE_REPORTS = 3;

/** P3: the word the person types to confirm deleting their account. */
export const DELETE_WORD = "delete";

export function deleteConfirmed(typed: unknown): boolean {
  return typeof typed === "string" && typed.trim().toLowerCase() === DELETE_WORD;
}
