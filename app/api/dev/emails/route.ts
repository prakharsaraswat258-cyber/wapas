import { NextResponse } from "next/server";
import { emailDriverName, testOutbox } from "@/lib/email";

// Dev and e2e only: what the "test" email driver has sent in this server
// process. 404 in production or with the real driver.

export const dynamic = "force-dynamic";

function available() {
  return process.env.NODE_ENV !== "production" && emailDriverName() === "test";
}

export async function GET(request: Request) {
  if (!available()) return new NextResponse(null, { status: 404 });
  const to = new URL(request.url).searchParams.get("to");
  const emails = testOutbox().emails.filter((e) => !to || e.to === to);
  return NextResponse.json({ emails });
}

export async function DELETE() {
  if (!available()) return new NextResponse(null, { status: 404 });
  testOutbox().emails.length = 0;
  return new NextResponse(null, { status: 204 });
}
