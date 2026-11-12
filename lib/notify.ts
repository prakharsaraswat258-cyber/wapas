import "server-only";
import { after } from "next/server";
import webpush, { WebPushError } from "web-push";
import { pushPayload } from "@/lib/alerts/digest";
import { sendEmail } from "@/lib/email";
import { isEmailPaused, pushWindowStart } from "@/lib/rules/time";
import { founderReportEmail, type ReportForFounder } from "@/lib/safety/founder-email";
import { createAdminClient } from "@/lib/supabase/admin";

// Alerts (N1 / D2). The database writes every inbox row itself (claims,
// decisions, follow-ups, messages, returns, disputes), so this module only
// delivers them: web push straight away, to every device the person turned
// alerts on. The email fallback is the tick's job (lib/alerts/tick.ts).
//
// Pushes carry the inbox title and body, which never hold a hidden answer, a
// lost-report description or message text ("New message from Aman").

/** Push stops being worth sending after this; the email fallback covers it. */
const PUSH_TTL_SECONDS = 12 * 60 * 60;

let vapidSet = false;

function vapidReady(): boolean {
  if (vapidSet) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return false;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidSet = true;
  return true;
}

type Subscription = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };

/**
 * Pushes every recent alert that hasn't been pushed, read or emailed, to
 * people who have alerts on. Each alert is claimed (pushed_at set) before it's
 * sent, so two callers at once never push it twice. If no device took it,
 * pushed_at goes back to null: a later call tries again, and the email
 * fallback sends it 30 minutes after it was made. Returns alerts pushed.
 */
export async function pushPending(now: Date = new Date(), userIds?: string[]): Promise<number> {
  if (!vapidReady()) return 0;
  const admin = createAdminClient();

  // Only people with push on, so alerts for everyone else never crowd the limit.
  let query = admin
    .from("notifications")
    .select("id, user_id, type, title, body, link, profiles!inner(push_on, status)")
    .eq("profiles.push_on", true)
    .eq("profiles.status", "active")
    .is("pushed_at", null)
    .is("read_at", null)
    .is("emailed_at", null)
    .gte("created_at", pushWindowStart(now).toISOString())
    .order("created_at", { ascending: true })
    .limit(200);
  if (userIds) query = query.in("user_id", userIds);
  const { data: alerts, error } = await query;
  if (error) throw new Error(`push: reading alerts failed: ${error.message}`);
  if (!alerts?.length) return 0;

  const people = [...new Set(alerts.map((a) => a.user_id))];
  const { data: profiles, error: profileError } = await admin
    .from("profiles")
    .select("id")
    .in("id", people)
    .eq("push_on", true)
    .eq("status", "active");
  if (profileError) throw new Error(`push: reading profiles failed: ${profileError.message}`);
  const pushOn = new Set((profiles ?? []).map((p) => p.id));
  if (pushOn.size === 0) return 0;

  const { data: subs, error: subError } = await admin
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth")
    .in("user_id", [...pushOn]);
  if (subError) throw new Error(`push: reading subscriptions failed: ${subError.message}`);
  const devices = new Map<string, Subscription[]>();
  for (const sub of subs ?? []) devices.set(sub.user_id, [...(devices.get(sub.user_id) ?? []), sub]);

  const sendable = alerts.filter((a) => devices.has(a.user_id));
  if (sendable.length === 0) return 0;

  const { data: claimed, error: claimError } = await admin
    .from("notifications")
    .update({ pushed_at: now.toISOString() })
    .in("id", sendable.map((a) => a.id))
    .is("pushed_at", null)
    .select("id");
  if (claimError) throw new Error(`push: claiming alerts failed: ${claimError.message}`);
  const mine = new Set((claimed ?? []).map((c) => c.id));

  const gone = new Set<string>();
  const failed: string[] = [];
  let pushed = 0;

  await Promise.all(
    sendable
      .filter((a) => mine.has(a.id))
      .map(async (alert) => {
        const payload = pushPayload(alert);
        const results = await Promise.all(
          devices.get(alert.user_id)!.map(async (sub) => {
            try {
              await webpush.sendNotification(
                { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
                payload,
                { TTL: PUSH_TTL_SECONDS, urgency: "high", timeout: 10_000 },
              );
              return true;
            } catch (err) {
              // 404/410: the browser dropped this subscription. Forget it.
              if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) {
                gone.add(sub.id);
              } else {
                console.error("push failed:", err instanceof WebPushError ? err.statusCode : err);
              }
              return false;
            }
          }),
        );
        if (results.some(Boolean)) pushed += 1;
        else failed.push(alert.id);
      }),
  );

  if (gone.size > 0) {
    const goneIds = [...gone];
    await admin.from("push_subscriptions").delete().in("id", goneIds);
    // Anyone left with no device has push off again, so email covers them.
    const owners = [...new Set((subs ?? []).filter((s) => gone.has(s.id)).map((s) => s.user_id))];
    const { data: left } = await admin.from("push_subscriptions").select("user_id").in("user_id", owners);
    const still = new Set((left ?? []).map((s) => s.user_id));
    const none = owners.filter((id) => !still.has(id));
    if (none.length > 0) await admin.from("profiles").update({ push_on: false }).in("id", none);
  }
  if (failed.length > 0) {
    await admin.from("notifications").update({ pushed_at: null }).in("id", failed);
  }
  return pushed;
}

/**
 * Call from any server action that may have made an alert: the push goes out
 * after the response, so the person who tapped isn't kept waiting.
 */
export function pushAfterResponse() {
  after(async () => {
    try {
      await pushPending();
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
    }
  });
}

/**
 * A1: each report is emailed to the founder straight away. The report's
 * founder_alerts row is claimed first (emailed_at), so the tick never sends it
 * again; if the send fails, the claim is let go and the tick's founder email
 * carries it instead.
 */
export async function emailFounderAboutReport(alertId: string | null, report: ReportForFounder, site: string) {
  const to = process.env.FOUNDER_EMAIL;
  if (!to) {
    console.error("report: FOUNDER_EMAIL is not set; the tick will try later.");
    return;
  }
  const admin = createAdminClient();
  // Gmail's daily cap was hit: leave it for the tick, which sends once the pause ends.
  const { data: pause } = await admin.from("email_pause").select("paused_until").eq("id", 1).maybeSingle();
  if (isEmailPaused(pause?.paused_until ?? null, new Date())) return;
  if (alertId) {
    const { data: claimed, error } = await admin
      .from("founder_alerts")
      .update({ emailed_at: new Date().toISOString() })
      .eq("id", alertId)
      .is("emailed_at", null)
      .select("id");
    if (error) {
      console.error("report: claiming the founder alert failed:", error.message);
      return;
    }
    // The tick got there first and sent it.
    if (!claimed?.length) return;
  }
  const result = await sendEmail(founderReportEmail(to, site, report));
  if (!result.ok) {
    console.error("report: founder email failed:", result.kind, result.detail);
    if (alertId) await admin.from("founder_alerts").update({ emailed_at: null }).eq("id", alertId);
  }
}
