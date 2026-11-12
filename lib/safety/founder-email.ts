// The email the founder gets for every report (A1), straight away. Pure, so
// tests can read it. Never holds a hidden answer, a claim's answer or a lost
// report's description; a reported message's own text is included, because
// that is what the founder has to judge (A6).
import { absoluteLink, escapeHtml, FOOTER_LINE, page, type Email } from "@/lib/alerts/digest";
import { isUrgent, reasonLabel, type ReportReason, type ReportTarget } from "@/lib/safety/rules";

export type ReportForFounder = {
  reportId: string;
  target: ReportTarget;
  reason: ReportReason;
  note: string | null;
  shortId: string | null;
  postHidden: boolean;
  postReports: number;
  messageBody: string | null;
  earlierScamReports: number;
};

const TARGET_WORDS: Record<ReportTarget, string> = {
  post: "a post",
  message: "a chat message",
  person: "a person in a chat",
  claim: "a claim",
};

export function founderReportEmail(to: string, site: string, report: ReportForFounder): Email {
  const urgent = isUrgent(report.target, report.reason);
  const reason = reasonLabel(report.reason);
  const link = absoluteLink(site, report.shortId ? `/item/${report.shortId}` : "/");
  const subject = `${urgent ? "URGENT: remove within 24 hours. " : ""}Wapas report: ${reason} (${report.target}) ${link}`;

  const lines: string[] = [];
  if (urgent) lines.push("URGENT: remove within 24 hours (A6). The message is already hidden for the person who reported it.");
  lines.push(`Someone reported ${TARGET_WORDS[report.target]} as "${reason}".`);
  lines.push(`Item: ${link}`);
  if (report.target === "post") {
    lines.push(
      report.postHidden
        ? `This post now has ${report.postReports} reports and is hidden until you check it (A2).`
        : `This post has ${report.postReports} report${report.postReports === 1 ? "" : "s"}. It hides itself at 3.`,
    );
  }
  if (report.messageBody) lines.push(`The message: "${report.messageBody}"`);
  if (report.reason === "scam") {
    lines.push(
      `Money rule (M2): first time a warning, second time a ban. Earlier money reports about this person: ${report.earlierScamReports}.`,
    );
  }
  if (report.note) lines.push(`Their note: "${report.note}"`);
  lines.push(`Report id: ${report.reportId}. See docs/runbook.md, "Reports".`);

  const text = [...lines, "", FOOTER_LINE].join("\n");
  const html = page(
    lines
      .map((line, i) =>
        i === 0 && urgent
          ? `<p style="margin:0 0 12px;font-weight:700;color:#B3261E">${escapeHtml(line)}</p>`
          : `<p style="margin:0 0 12px">${escapeHtml(line)}</p>`,
      )
      .join("\n"),
  );
  return { to, subject, html, text };
}
