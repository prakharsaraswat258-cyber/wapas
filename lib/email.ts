import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { classifySendError } from "@/lib/alerts/email-errors";
import type { Email } from "@/lib/alerts/digest";
import type { SendResult } from "@/lib/alerts/tick";

// The one place email leaves the app. Nothing else imports nodemailer.
//
// EMAIL_DRIVER picks how:
// - "smtp" (default, V1): the Wapas Gmail account over SMTP with an App Password.
// - "test": keeps emails in memory (dev and e2e only; read by /api/dev/emails).
// - An HTTP API driver (e.g. Resend) goes here later: SMTP doesn't run on
//   Cloudflare Workers, and a domain of our own would send better. Add a
//   driver with the same `send` shape and a new EMAIL_DRIVER value.

export type { Email };

type Driver = { send(email: Email): Promise<SendResult> };

let transporter: Transporter | null = null;

const smtpDriver: Driver = {
  async send(email) {
    const host = process.env.SMTP_HOST;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const from = process.env.EMAIL_FROM;
    if (!host || !user || !pass || !from) {
      return { ok: false, kind: "transient", detail: "SMTP settings are missing" };
    }
    const port = Number(process.env.SMTP_PORT ?? 465);
    transporter ??= nodemailer.createTransport({
      host,
      port,
      // 465 is TLS from the start; 587 upgrades with STARTTLS.
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: 15_000,
      socketTimeout: 20_000,
    });
    try {
      await transporter.sendMail({ from, to: email.to, subject: email.subject, text: email.text, html: email.html });
      return { ok: true };
    } catch (error) {
      return classifySendError(error);
    }
  },
};

type Outbox = { emails: (Email & { sentAt: string })[] };
const globalOutbox = globalThis as typeof globalThis & { __wapasTestOutbox?: Outbox };

/** Emails the test driver has "sent" in this server process. */
export function testOutbox(): Outbox {
  globalOutbox.__wapasTestOutbox ??= { emails: [] };
  return globalOutbox.__wapasTestOutbox;
}

const testDriver: Driver = {
  async send(email) {
    const box = testOutbox();
    box.emails.push({ ...email, sentAt: new Date().toISOString() });
    // Keep the last 200 only.
    if (box.emails.length > 200) box.emails.splice(0, box.emails.length - 200);
    return { ok: true };
  },
};

export function emailDriverName(): "smtp" | "test" {
  return process.env.EMAIL_DRIVER === "test" ? "test" : "smtp";
}

export async function sendEmail(email: Email): Promise<SendResult> {
  return (emailDriverName() === "test" ? testDriver : smtpDriver).send(email);
}
