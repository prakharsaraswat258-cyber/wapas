// The words in alert emails and pushes. Pure, so tests can read them.
// Alert titles and bodies are written by the database and never hold a hidden
// answer, a lost-report description or message text; nothing here adds any.

import { formatClock, formatDate } from "@/lib/format/time";

export type Email = { to: string; subject: string; html: string; text: string };

export type DigestAlert = { title: string; body: string; link: string };

export type FounderAlertRow = {
  id: string;
  kind: string;
  found_post_id: string | null;
  meta: unknown;
  created_at: string;
};

export const FOOTER_LINE = "Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University.";

const TEAL = "#0F5E54";
const INK = "#13201D";
const STONE = "#5B6B67";
const PAPER = "#F7F6F1";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** An absolute link to an in-app path. Only paths ("/..."), never another site. */
export function absoluteLink(site: string, path: string): string {
  const clean = path.startsWith("/") && !path.startsWith("//") ? path : "/";
  return `${site.replace(/\/+$/, "")}${clean}`;
}

/** The shared email frame: wordmark, content, independence line. */
export function page(inner: string): string {
  return `<!doctype html><html><body style="margin:0;background:${PAPER};font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:${INK}">
<div style="max-width:480px;margin:0 auto;padding:24px 16px">
<p style="margin:0 0 16px;font-weight:700;font-size:20px;color:${TEAL}">Wapas</p>
${inner}
<p style="margin:32px 0 0;font-size:13px;line-height:18px;color:${STONE}">${escapeHtml(FOOTER_LINE)}</p>
</div></body></html>`;
}

/** One email per person per tick, listing every alert they haven't seen. */
export function digestEmail(to: string, firstName: string | null, alerts: DigestAlert[], site: string): Email {
  const subject = alerts.length === 1 ? alerts[0].title : `${alerts.length} updates on Wapas`;
  const hello = firstName ? `Hi ${firstName},` : "Hi,";
  const intro =
    alerts.length === 1 ? "You have an update you haven't seen yet." : `You have ${alerts.length} updates you haven't seen yet.`;
  const settings = absoluteLink(site, "/me/settings");
  const why = "You're getting this because an alert went unseen. Turn these emails off in Settings:";

  const text = [
    hello,
    "",
    intro,
    "",
    ...alerts.flatMap((a) => [a.title, a.body, absoluteLink(site, a.link), ""]),
    `${why} ${settings}`,
    "",
    FOOTER_LINE,
  ].join("\n");

  const items = alerts
    .map(
      (a) => `<div style="margin:0 0 12px;padding:12px;border:1px solid #E3E1D9;border-radius:12px;background:#ffffff">
<p style="margin:0;font-weight:700">${escapeHtml(a.title)}</p>
<p style="margin:4px 0 8px">${escapeHtml(a.body)}</p>
<a href="${escapeHtml(absoluteLink(site, a.link))}" style="color:${TEAL};font-weight:700">Open in Wapas</a>
</div>`,
    )
    .join("\n");

  const html = page(`<p style="margin:0 0 4px">${escapeHtml(hello)}</p>
<p style="margin:0 0 16px">${escapeHtml(intro)}</p>
${items}
<p style="margin:16px 0 0;font-size:13px;line-height:18px;color:${STONE}">${escapeHtml(why)} <a href="${escapeHtml(settings)}" style="color:${TEAL}">Settings</a></p>`);

  return { to, subject, html, text };
}

// Same labels as lib/safety/rules.ts (kept here so this module has no app imports).
const REPORT_REASON_LABEL: Record<string, string> = {
  fake_post: "Fake post",
  personal_data: "Personal data in photo",
  abusive: "Abusive",
  scam: "Scam / asking for money",
  other: "Other",
};

const FOUNDER_KIND: Record<string, string> = {
  return_disputed: "A return was disputed (RT4). The owner says they don't have it yet.",
  claim_limit_reached: "Someone hit the claim limit (C2). Their claims are paused.",
  finder_not_responding:
    "A finder didn't answer claims for 7 days (C4b). The claims lapsed and the post is tagged \"finder not responding\". You may hide the post.",
  report: "A report (A1) that wasn't emailed straight away. Look within 24 hours.",
};

function founderLine(alert: FounderAlertRow): string {
  const meta = (alert.meta ?? {}) as { urgent?: unknown; reason?: unknown; target_type?: unknown };
  const urgent = alert.kind === "report" && meta.urgent === true ? "URGENT: remove within 24 hours (A6). " : "";
  const reason =
    alert.kind === "report" && typeof meta.reason === "string"
      ? ` Reason: ${REPORT_REASON_LABEL[meta.reason] ?? meta.reason}${typeof meta.target_type === "string" ? ` (${meta.target_type})` : ""}.`
      : "";
  const what = `${urgent}${FOUNDER_KIND[alert.kind] ?? `Founder alert: ${alert.kind}`}${reason}`;
  const when = `${formatDate(alert.created_at)}, ${formatClock(alert.created_at)}`;
  const post = alert.found_post_id ? ` Post ${alert.found_post_id}.` : "";
  return `${what} ${when}.${post} Details: ${JSON.stringify(alert.meta ?? {})}`;
}

/** The founder's digest (disputes, claim-limit hits, silent finders). Ids only, no claim answers. */
export function founderEmail(to: string, alerts: FounderAlertRow[]): Email {
  const urgent = alerts.some((a) => a.kind === "report" && (a.meta as { urgent?: unknown } | null)?.urgent === true);
  const subject =
    (urgent ? "URGENT: remove within 24 hours. " : "") +
    (alerts.length === 1 ? "Wapas: 1 thing to sort out" : `Wapas: ${alerts.length} things to sort out`);
  const lines = alerts.map(founderLine);
  const text = [...lines, "", "See docs/runbook.md for what to do.", "", FOOTER_LINE].join("\n");
  const html = page(
    `${lines.map((l) => `<p style="margin:0 0 12px">${escapeHtml(l)}</p>`).join("\n")}
<p style="margin:16px 0 0;color:${STONE}">See docs/runbook.md for what to do.</p>`,
  );
  return { to, subject, html, text };
}

/** A push: the alert's title and body, opening its link. Same words as the inbox. */
export function pushPayload(alert: { type: string; title: string; body: string; link: string }) {
  // Tagged by type and link, so a repeat (another message in the same chat) replaces
  // the last one instead of piling up, but two different items stay apart.
  return JSON.stringify({ title: alert.title, body: alert.body, url: alert.link, tag: `${alert.type}:${alert.link}` });
}
