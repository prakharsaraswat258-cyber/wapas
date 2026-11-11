"use server";

import { refresh } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { lostInputProblem } from "@/lib/lost/rules";
import { createClient } from "@/lib/supabase/server";

// Lost reports (rules L1, L2, L5). The database functions check the user,
// the limits and the days themselves; these actions pass the request on and
// turn the answer into words.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHORT_ID = /^[a-z0-9]{8}$/;

export type LostInput = {
  categoryId: string;
  blockIds: string[];
  from: string;
  to: string;
  description: string;
};

/** An open report, as listed when the limit is reached (basics only). */
export type OpenReportBrief = { id: string; categoryId: string; blockIds: string[]; from: string; to: string };

export type SaveResult =
  | { ok: true; reportId: string; matches: number }
  | { ok: false; reason: "limit"; error: string; open: OpenReportBrief[] }
  | { ok: false; reason: "signed_out" | "invalid" | "failed"; error: string };

export type LostActionResult = { ok: boolean; error: string | null; matches?: number };

const text = (value: unknown) => (typeof value === "string" ? value : "");

function cleanInput(input: LostInput): LostInput | null {
  if (!input || !UUID.test(text(input.categoryId))) return null;
  if (!Array.isArray(input.blockIds) || input.blockIds.length > 3 || !input.blockIds.every((id) => UUID.test(text(id)))) {
    return null;
  }
  return {
    categoryId: input.categoryId,
    blockIds: [...new Set(input.blockIds)],
    from: text(input.from),
    to: text(input.to),
    description: text(input.description),
  };
}

async function member() {
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile) || account.profile?.status !== "active") return null;
  return account;
}

function explain(error: PostgrestError, fallback: string): string {
  // 23514: a rule in the lost-report functions; its message is written for people.
  if (error.code === "23514" || error.code === "P0002") return error.message;
  if (error.code === "42501") return "You're signed out. Sign in again.";
  console.error("lost report action failed:", error.code, error.message);
  return fallback;
}

export async function saveLostReport(raw: LostInput): Promise<SaveResult> {
  const account = await member();
  if (!account) return { ok: false, reason: "signed_out", error: "Sign in to save it." };
  const input = cleanInput(raw);
  const problem = input ? lostInputProblem(input, new Date()) : "Something didn't come through. Try again.";
  if (!input || problem) return { ok: false, reason: "invalid", error: problem ?? "Try again." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_lost_report", {
    p_category_id: input.categoryId,
    p_block_ids: input.blockIds,
    p_lost_from: input.from,
    p_lost_to: input.to,
    p_description: input.description,
  });
  if (error) {
    const message = explain(error, "That didn't save. Try again.");
    return { ok: false, reason: error.code === "23514" ? "invalid" : "failed", error: message };
  }
  const result = data?.[0];
  if (!result) return { ok: false, reason: "failed", error: "That didn't save. Try again." };
  if (result.outcome === "limit") {
    const { data: open } = await supabase
      .from("lost_reports")
      .select("id, category_id, lost_from, lost_to, lost_report_blocks(block_id)")
      .eq("owner_id", account.id)
      .eq("status", "open")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });
    return {
      ok: false,
      reason: "limit",
      error: "You have 3 open reports. Close one to add another.",
      open: (open ?? []).map((r) => ({
        id: r.id,
        categoryId: r.category_id,
        blockIds: r.lost_report_blocks.map((b) => b.block_id),
        from: r.lost_from,
        to: r.lost_to,
      })),
    };
  }
  return { ok: true, reportId: result.report_id, matches: result.matches };
}

/** Edit an open report's blocks, days and description (the category stays). */
export async function updateLostReport(
  reportId: string,
  raw: Omit<LostInput, "categoryId">,
): Promise<LostActionResult> {
  if (!(await member())) return { ok: false, error: "You're signed out. Sign in again." };
  // The category isn't edited; any valid id passes the shape check.
  const input = cleanInput({ ...raw, categoryId: reportId });
  if (!UUID.test(text(reportId)) || !input) return { ok: false, error: "Something didn't come through. Try again." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("update_lost_report", {
    p_report_id: reportId,
    p_block_ids: input.blockIds,
    p_lost_from: input.from,
    p_lost_to: input.to,
    p_description: input.description,
  });
  if (error) return { ok: false, error: explain(error, "That didn't save. Try again.") };
  refresh();
  return { ok: true, error: null, matches: data ?? 0 };
}

export async function closeLostReport(reportId: string, gotItBack: boolean): Promise<LostActionResult> {
  if (!(await getAccount())) return { ok: false, error: "You're signed out. Sign in again." };
  if (!UUID.test(text(reportId))) return { ok: false, error: "Something went wrong. Try again." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_lost_report", {
    p_report_id: reportId,
    p_status: gotItBack ? "found" : "closed",
  });
  if (error) return { ok: false, error: explain(error, "That didn't close. Try again.") };
  refresh();
  return { ok: true, error: null };
}

/** L7: "Keep looking for 30 more days" from the day-25 reminder. */
export async function extendLostReport(reportId: string): Promise<LostActionResult> {
  if (!(await getAccount())) return { ok: false, error: "You're signed out. Sign in again." };
  if (!UUID.test(text(reportId))) return { ok: false, error: "Something went wrong. Try again." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("extend_lost_report", { p_report_id: reportId });
  if (error) return { ok: false, error: explain(error, "That didn't save. Try again.") };
  refresh();
  return { ok: true, error: null };
}

export async function dismissMatch(reportId: string, shortId: string): Promise<LostActionResult> {
  if (!(await getAccount())) return { ok: false, error: "You're signed out. Sign in again." };
  if (!UUID.test(text(reportId)) || !SHORT_ID.test(text(shortId))) {
    return { ok: false, error: "Something went wrong. Try again." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("dismiss_match", { p_report_id: reportId, p_short_id: shortId });
  if (error) return { ok: false, error: explain(error, "That didn't save. Try again.") };
  refresh();
  return { ok: true, error: null };
}

/**
 * F-1 live hint (L4): how many people lost this kind of thing near this block,
 * in a window an item found now fits. A number only; works signed out.
 */
export async function countLostNear(categoryId: string, blockId: string): Promise<number> {
  if (!UUID.test(text(categoryId)) || !UUID.test(text(blockId))) return 0;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("count_lost_near", { p_category_id: categoryId, p_block_id: blockId });
  if (error) {
    console.error("count_lost_near failed:", error.code, error.message);
    return 0;
  }
  return data ?? 0;
}
