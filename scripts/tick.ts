// Runs the alerts tick once against the local dev server (phase 08).
// In production Supabase Cron calls it every 5 minutes (supabase/cron/schedule-tick.sql).
//
//   npm run tick                          -> http://localhost:3000
//   npm run tick -- https://localhost:3000 (dev:https; its certificate is self-signed)
import { loadEnvFiles, requireEnv } from "./lib/env";

loadEnvFiles([".env.local"]);

async function main() {
  const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/+$/, "");
  const url = new URL("/api/cron/tick", base);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("npm run tick only calls a local dev server.");
  }
  if (url.protocol === "https:") {
    // next dev --experimental-https uses a local self-signed certificate.
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  }
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${requireEnv("CRON_SECRET")}` },
  });
  console.log(response.status, await response.text());
  if (!response.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
