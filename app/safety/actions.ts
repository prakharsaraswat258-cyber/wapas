"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { emailFounderAboutReport, pushAfterResponse } from "@/lib/notify";
import { REPORT_ALREADY, REPORT_NOTE_MAX, REPORT_THANKS, cleanNote, isReportReason, isReportTarget } from "@/lib/safety/rules";
import { siteUrl } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";

// Report (A1, A2, A6, M2) and block (A3). The database functions check who may
// report or block what; these actions pass the request on, email the founder
// and turn the answer into words.

export type SafetyResult = { ok: boolean; message: string | null; error: string | null; signedOut?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHORT_ID = /^[a-z0-9]{8}$/;

const ok = (message: string): SafetyResult => ({ ok: true, message, error: null });
const fail = (error: string): SafetyResult => ({ ok: false, message: null, error });
const signedOut: SafetyResult = { ok: false, message: null, error: "You're signed out. Sign in again.", signedOut: true };

async function member() {
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile) || account.profile?.status !== "active") return null;
  return account;
}

export async function reportContent(target: string, ref: string, reason: string, note: string): Promise<SafetyResult> {
  if (!(await member())) return signedOut;
  if (!isReportTarget(target)) return fail("Something went wrong. Try again.");
  if (!isReportReason(reason)) return fail("Pick a reason.");
  const refOk = target === "post" ? SHORT_ID.test(ref) : UUID.test(ref);
  if (!refOk) return fail("That isn't here any more.");
  const cleaned = cleanNote(note);
  if (cleaned && cleaned.length > REPORT_NOTE_MAX) return fail(`Keep the note under ${REPORT_NOTE_MAX} characters.`);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_content", {
    p_target_type: target,
    p_ref: ref,
    p_reason: reason,
    p_note: cleaned ?? "",
  });
  if (error) {
    if (error.code === "23514" || error.code === "P0002") return fail(error.message);
    if (error.code === "42501") return signedOut;
    console.error("report failed:", error.code, error.message);
    return fail("That didn't send. Try again.");
  }
  const row = data?.[0];
  if (!row) return fail("That didn't send. Try again.");
  if (row.outcome === "already") return ok(REPORT_ALREADY);

  const site = await siteUrl();
  // The founder hears straight away; the person reporting isn't kept waiting.
  after(() =>
    emailFounderAboutReport(
      row.founder_alert_id,
      {
        reportId: row.report_id!,
        target,
        reason,
        note: cleaned,
        shortId: row.short_id,
        postHidden: row.post_hidden,
        postReports: row.post_reports,
        messageBody: row.message_body,
        earlierScamReports: row.earlier_scam_reports,
      },
      site,
    ).catch((e) => console.error("report email failed:", e instanceof Error ? e.message : e)),
  );
  // No refresh here: the post may have just hidden itself, and re-rendering the
  // page now would take the "Thanks" sheet away. ReportButton refreshes when
  // the sheet closes.
  return ok(REPORT_THANKS);
}

/** Block (or unblock) the other person on a claim you're part of. */
export async function setBlock(claimId: string, block: boolean): Promise<SafetyResult> {
  if (!(await member())) return signedOut;
  if (!UUID.test(claimId)) return fail("Something went wrong. Try again.");
  const supabase = await createClient();
  const { data: name, error } = await supabase.rpc("set_block", { p_claim_id: claimId, p_block: block });
  if (error) {
    if (error.code === "P0002") return fail(error.message);
    if (error.code === "42501") return signedOut;
    console.error("block failed:", error.code, error.message);
    return fail("That didn't save. Try again.");
  }
  // The other person may have been told their chat or claim ended.
  pushAfterResponse();
  refresh();
  return ok(block ? `You've blocked ${name}. They can't message you or claim your items.` : `You've unblocked ${name}.`);
}
