// The scheduled tick (every 5 minutes from Supabase Cron, phase 13): applies
// the time limits (reminders, lapses, expiry; phase 10), pushes anything not
// pushed yet, then emails what push didn't cover (N1 / D2).
// Pure apart from `deps`, and "now" is an argument, so tests can fast-forward.

import { digestEmail, founderEmail, type Email, type FounderAlertRow } from "@/lib/alerts/digest";
import {
  isEmailDue,
  isEmailPaused,
  nextKolkataMidnight,
  timeActions,
  type TimeAction,
  type TimeRows,
} from "@/lib/rules/time";

/** Time-limit actions applied per tick (each is one database call). */
export const MAX_TIME_ACTIONS = 150;

export type TickAlert = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  created_at: string;
  pushed_at: string | null;
  emailed_at: string | null;
  read_at: string | null;
};

export type TickUser = {
  id: string;
  firstName: string | null;
  email: string | null;
  emailOn: boolean;
  /** Push is on for this person and at least one device can receive it. */
  pushOn: boolean;
};

/**
 * How a send went. "quota": the provider's daily cap; "config": our own login
 * or settings are wrong, so nothing can send; "permanent": this address was
 * refused, don't retry; "transient": try next tick.
 */
export type SendResult =
  | { ok: true }
  | { ok: false; kind: "quota" | "config" | "permanent" | "transient"; detail: string };

export type TickDeps = {
  site: string;
  /** Rows that may be due for a time-limit action (the rules decide which are). */
  loadTimeRows(now: Date): Promise<TimeRows>;
  /**
   * Applies one action in its own transaction. The database re-checks the row
   * (status, stamp) under a lock and returns false when there's nothing to do,
   * so overlapping ticks never repeat a reminder.
   */
  applyTimeAction(action: TimeAction, now: Date): Promise<boolean>;
  founderEmail: string | null;
  /** Sends any recent alert not pushed yet; returns how many pushes went out. */
  pushPending(now: Date): Promise<number>;
  getEmailPause(): Promise<string | Date | null>;
  setEmailPause(until: Date, reason: string): Promise<void>;
  /** Unread alerts with no email yet. */
  listUnemailedAlerts(): Promise<TickAlert[]>;
  listUsers(ids: string[]): Promise<TickUser[]>;
  /** Founder alerts not emailed yet. */
  listFounderAlerts(): Promise<FounderAlertRow[]>;
  /** Sets emailed_at on those still without one and returns their ids (so two ticks can't both send). */
  claimAlerts(ids: string[], at: Date): Promise<string[]>;
  /** Undoes claimAlerts after a send that can be retried. */
  releaseAlerts(ids: string[]): Promise<void>;
  claimFounderAlerts(ids: string[], at: Date): Promise<string[]>;
  releaseFounderAlerts(ids: string[]): Promise<void>;
  sendEmail(email: Email): Promise<SendResult>;
  log?(message: string): void;
};

export type TickReport = {
  /** Time-limit actions that changed something. */
  timeActions: number;
  pushed: number;
  emails: number;
  alertsEmailed: number;
  founderAlertsEmailed: number;
  paused: boolean;
};

/** Sends one email for already-claimed rows. Returns false when sending must stop (cap hit). */
async function sendClaimed(
  email: Email,
  ids: string[],
  release: (ids: string[]) => Promise<void>,
  now: Date,
  deps: TickDeps,
): Promise<"sent" | "dropped" | "retry" | "stop"> {
  const result = await deps.sendEmail(email);
  if (result.ok) return "sent";
  if (result.kind === "permanent") {
    // A refused address: leave emailed_at set so it isn't tried every tick.
    deps.log?.(`email refused, not retrying: ${result.detail}`);
    return "dropped";
  }
  await release(ids);
  if (result.kind === "config") {
    // Every other send would fail the same way: keep the rows for the next tick.
    deps.log?.(`EMAIL IS NOT SENDING, check SMTP_* / the App Password: ${result.detail}`);
    return "stop";
  }
  if (result.kind === "quota") {
    const until = nextKolkataMidnight(now);
    await deps.setEmailPause(until, result.detail.slice(0, 300));
    deps.log?.(`email cap reached, paused until ${until.toISOString()}: ${result.detail}`);
    return "stop";
  }
  deps.log?.(`email failed, will retry next tick: ${result.detail}`);
  return "retry";
}

export async function runTick(now: Date, deps: TickDeps): Promise<TickReport> {
  const report: TickReport = { timeActions: 0, pushed: 0, emails: 0, alertsEmailed: 0, founderAlertsEmailed: 0, paused: false };

  // Time limits first, so the alerts they write go out by push in this same tick.
  // At most MAX_TIME_ACTIONS per tick, so a backlog (the first run, an outage)
  // can't hold up pushes and email; the rest are picked up by the next ticks.
  // Batch concurrent RPC execution in chunks of 10 to avoid connection pool exhaustion
  // while eliminating sequential roundtrip latency.
  try {
    const due = timeActions(await deps.loadTimeRows(now), now).slice(0, MAX_TIME_ACTIONS);
    const BATCH_SIZE = 10;
    for (let i = 0; i < due.length; i += BATCH_SIZE) {
      const batch = due.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (action) => {
          try {
            return await deps.applyTimeAction(action, now);
          } catch (error) {
            // One bad row mustn't stop the rest; it's tried again next tick.
            deps.log?.(`${action.kind} ${action.id} failed: ${error instanceof Error ? error.message : String(error)}`);
            return false;
          }
        }),
      );
      for (const res of results) {
        if (res.status === "fulfilled" && res.value) report.timeActions += 1;
      }
    }
  } catch (error) {
    deps.log?.(`time limits step failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    report.pushed = await deps.pushPending(now);
  } catch (error) {
    deps.log?.(`push step failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (isEmailPaused(await deps.getEmailPause(), now)) {
    report.paused = true;
    return report;
  }

  // The founder first: disputes and claim-limit hits matter most if the cap is close.
  if (deps.founderEmail) {
    const pending = await deps.listFounderAlerts();
    if (pending.length > 0) {
      const claimed = await deps.claimFounderAlerts(pending.map((a) => a.id), now);
      const rows = pending.filter((a) => claimed.includes(a.id));
      if (rows.length > 0) {
        const outcome = await sendClaimed(founderEmail(deps.founderEmail, rows), claimed, deps.releaseFounderAlerts, now, deps);
        if (outcome === "sent") {
          report.emails += 1;
          report.founderAlertsEmailed += rows.length;
        }
        if (outcome === "stop") {
          report.paused = true;
          return report;
        }
      }
    }
  }

  const alerts = await deps.listUnemailedAlerts();
  if (alerts.length === 0) return report;

  const byUser = new Map<string, TickAlert[]>();
  for (const alert of alerts) {
    const list = byUser.get(alert.user_id) ?? [];
    list.push(alert);
    byUser.set(alert.user_id, list);
  }
  const users = await deps.listUsers([...byUser.keys()]);

  for (const user of users) {
    if (!user.emailOn || !user.email) continue;
    const due = (byUser.get(user.id) ?? [])
      .filter((a) => isEmailDue(a, user.pushOn, now))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    if (due.length === 0) continue;

    const claimed = await deps.claimAlerts(due.map((a) => a.id), now);
    const rows = due.filter((a) => claimed.includes(a.id));
    if (rows.length === 0) continue;

    const outcome = await sendClaimed(digestEmail(user.email, user.firstName, rows, deps.site), claimed, deps.releaseAlerts, now, deps);
    if (outcome === "sent") {
      report.emails += 1;
      report.alertsEmailed += rows.length;
    }
    if (outcome === "stop") {
      report.paused = true;
      break;
    }
  }

  return report;
}
