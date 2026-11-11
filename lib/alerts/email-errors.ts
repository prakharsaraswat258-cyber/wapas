// Sorts a failed SMTP send into what the tick should do next. Pure.
import type { SendResult } from "@/lib/alerts/tick";

type SmtpError = { responseCode?: unknown; response?: unknown; code?: unknown; message?: unknown };

// Gmail's daily cap: "550 5.4.5 Daily user sending limit exceeded". Short
// rate limits ("421 4.7.0 Try again later") are only transient.
const CAP = /5\.4\.5|limit exceeded|sending limit|quota/i;

export function classifySendError(error: unknown): Extract<SendResult, { ok: false }> {
  const e = (error ?? {}) as SmtpError;
  const code = typeof e.responseCode === "number" ? e.responseCode : null;
  const text = [e.response, e.message].filter((v) => typeof v === "string").join(" ");
  const detail = `${code ?? (typeof e.code === "string" ? e.code : "error")} ${text}`.trim().slice(0, 300);

  if (CAP.test(text)) {
    return { ok: false, kind: "quota", detail };
  }
  // Our login or connection settings are wrong (e.g. a revoked App Password:
  // "535 5.7.8 Username and Password not accepted"). Nothing can send.
  if (e.code === "EAUTH" || e.code === "ECONFIG" || code === 530 || code === 534 || code === 535) {
    return { ok: false, kind: "config", detail };
  }
  // A refused recipient (550 5.1.x, 553). Retrying won't help.
  if (code !== null && code >= 500) return { ok: false, kind: "permanent", detail };
  // 4xx, timeouts, network errors: try again next tick.
  return { ok: false, kind: "transient", detail };
}
