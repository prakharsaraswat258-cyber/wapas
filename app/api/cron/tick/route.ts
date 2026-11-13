import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { FounderAlertRow } from "@/lib/alerts/digest";
import { runTick, type TickDeps, type TickUser } from "@/lib/alerts/tick";
import { loadTimeRows } from "@/lib/alerts/time-rows";
import { sendEmail } from "@/lib/email";
import { pushPending } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

// POST /api/cron/tick, every 5 minutes from Supabase Cron (supabase/cron/
// schedule-tick.sql, applied in phase 13). In development: `npm run tick`.
// The rules live in runTick; this route only wires it to the database.

export const dynamic = "force-dynamic";

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Test-only: a fake "now" and a limit on which rows the time rules touch. */
type TickTest = { now: Date | null; only: { foundPostIds?: string[]; lostReportIds?: string[] } | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function testModeAllowed(): boolean {
  const flag = process.env.ALLOW_TICK_NOW;
  return (flag === "1" || flag === "true") && process.env.NODE_ENV !== "production";
}

function uuidList(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && UUID.test(v)) : undefined;
}

/**
 * Tests may fast-forward: body { "now": "<ISO time>" } (or the x-tick-now
 * header), and optionally { "only": { "foundPostIds": [...], "lostReportIds": [...] } }
 * so a fast-forwarded tick touches only the test's own rows, not the shared dev
 * data. Only when ALLOW_TICK_NOW=true (or 1) and never in production: there
 * the real time is always used and the body is ignored.
 */
async function tickTest(request: Request): Promise<TickTest> {
  if (!testModeAllowed()) return { now: null, only: null };
  let body: Record<string, unknown> = {};
  try {
    const text = await request.text();
    if (text) body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    body = {};
  }
  const raw = typeof body.now === "string" ? body.now : request.headers.get("x-tick-now");
  const parsed = raw ? new Date(raw) : null;
  const only = body.only && typeof body.only === "object" ? (body.only as Record<string, unknown>) : null;
  return {
    now: parsed && !Number.isNaN(parsed.getTime()) ? parsed : null,
    only: only ? { foundPostIds: uuidList(only.foundPostIds), lostReportIds: uuidList(only.lostReportIds) } : null,
  };
}

function siteFor(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  return (configured || new URL(request.url).origin).replace(/\/+$/, "");
}

export async function POST(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const admin = createAdminClient();
  const test = await tickTest(request);
  const fail = (what: string, message: string): never => {
    throw new Error(`tick: ${what} failed: ${message}`);
  };

  const deps: TickDeps = {
    site: siteFor(request),
    loadTimeRows: (now) => loadTimeRows(admin, now, test.only),
    async applyTimeAction(action, now) {
      const { data, error } = await admin.rpc("tick_apply", { p_kind: action.kind, p_id: action.id, p_now: now.toISOString() });
      if (error) throw new Error(error.message);
      return data === true;
    },
    founderEmail: process.env.FOUNDER_EMAIL || null,
    pushPending: (now) => pushPending(now),
    async getEmailPause() {
      const { data, error } = await admin.from("email_pause").select("paused_until").eq("id", 1).maybeSingle();
      if (error) fail("reading the email pause", error.message);
      return data?.paused_until ?? null;
    },
    async setEmailPause(until, reason) {
      const { error } = await admin
        .from("email_pause")
        .upsert({ id: 1, paused_until: until.toISOString(), reason, updated_at: new Date().toISOString() });
      if (error) fail("pausing email", error.message);
    },
    async listUnemailedAlerts() {
      // Only people who can get email: rows for anyone else would pile up
      // here forever and push new alerts past the limit.
      const { data, error } = await admin
        .from("notifications")
        .select("id, user_id, type, title, body, link, created_at, pushed_at, emailed_at, read_at, profiles!inner(email_on, status)")
        .is("read_at", null)
        .is("emailed_at", null)
        .eq("profiles.email_on", true)
        .eq("profiles.status", "active")
        .order("created_at", { ascending: true })
        .limit(1000);
      if (error) fail("reading alerts", error.message);
      return (data ?? []).map(({ profiles: _profile, ...alert }) => alert);
    },
    async listUsers(ids) {
      const { data: profiles, error } = await admin
        .from("profiles")
        .select("id, first_name, email_on, push_on, status")
        .in("id", ids)
        .eq("status", "active")
        .eq("email_on", true);
      if (error) fail("reading profiles", error.message);
      if (!profiles?.length) return [];
      const { data: subs, error: subError } = await admin
        .from("push_subscriptions")
        .select("user_id")
        .in("user_id", profiles.map((p) => p.id));
      if (subError) fail("reading subscriptions", subError.message);
      const withDevice = new Set((subs ?? []).map((s) => s.user_id));

      const users: TickUser[] = await Promise.all(
        profiles.map(async (p) => {
          let email: string | null = null;
          try {
            const { data } = await admin.auth.admin.getUserById(p.id);
            email = data?.user?.email ?? null;
          } catch (err) {
            console.error(`tick: reading user email for ${p.id} failed:`, err instanceof Error ? err.message : err);
          }
          return {
            id: p.id,
            firstName: p.first_name,
            email,
            emailOn: p.email_on,
            pushOn: p.push_on && withDevice.has(p.id),
          };
        }),
      );
      return users;
    },
    async listFounderAlerts() {
      const { data, error } = await admin
        .from("founder_alerts")
        .select("id, kind, found_post_id, meta, created_at")
        .is("emailed_at", null)
        .order("created_at", { ascending: true })
        .limit(100);
      if (error) fail("reading founder alerts", error.message);
      return (data ?? []) as FounderAlertRow[];
    },
    async claimAlerts(ids, at) {
      const { data, error } = await admin
        .from("notifications")
        .update({ emailed_at: at.toISOString() })
        .in("id", ids)
        .is("emailed_at", null)
        .is("read_at", null)
        .select("id");
      if (error) fail("claiming alerts", error.message);
      return (data ?? []).map((r) => r.id);
    },
    async releaseAlerts(ids) {
      const { error } = await admin.from("notifications").update({ emailed_at: null }).in("id", ids);
      if (error) fail("releasing alerts", error.message);
    },
    async claimFounderAlerts(ids, at) {
      const { data, error } = await admin
        .from("founder_alerts")
        .update({ emailed_at: at.toISOString() })
        .in("id", ids)
        .is("emailed_at", null)
        .select("id");
      if (error) fail("claiming founder alerts", error.message);
      return (data ?? []).map((r) => r.id);
    },
    async releaseFounderAlerts(ids) {
      const { error } = await admin.from("founder_alerts").update({ emailed_at: null }).in("id", ids);
      if (error) fail("releasing founder alerts", error.message);
    },
    sendEmail,
    log: (message) => console.error(`tick: ${message}`),
  };

  try {
    const report = await runTick(test.now ?? new Date(), deps);
    return NextResponse.json(report);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Tick failed" }, { status: 500 });
  }
}
