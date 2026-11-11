import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { FounderAlertRow } from "@/lib/alerts/digest";
import { runTick, type TickDeps, type TickUser } from "@/lib/alerts/tick";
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

/** Tests may pass a fake "now", only when ALLOW_TICK_NOW=1 and never in production. */
function tickNow(request: Request): Date {
  const fake = request.headers.get("x-tick-now");
  if (fake && process.env.ALLOW_TICK_NOW === "1" && process.env.NODE_ENV !== "production") {
    const parsed = new Date(fake);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function siteFor(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  return (configured || new URL(request.url).origin).replace(/\/+$/, "");
}

export async function POST(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const admin = createAdminClient();
  const fail = (what: string, message: string): never => {
    throw new Error(`tick: ${what} failed: ${message}`);
  };

  const deps: TickDeps = {
    site: siteFor(request),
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

      const users: TickUser[] = [];
      for (const p of profiles) {
        // Email addresses live in auth.users; read each one only when needed.
        const { data } = await admin.auth.admin.getUserById(p.id);
        users.push({
          id: p.id,
          firstName: p.first_name,
          email: data.user?.email ?? null,
          emailOn: p.email_on,
          pushOn: p.push_on && withDevice.has(p.id),
        });
      }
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
    const report = await runTick(tickNow(request), deps);
    return NextResponse.json(report);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Tick failed" }, { status: 500 });
  }
}
