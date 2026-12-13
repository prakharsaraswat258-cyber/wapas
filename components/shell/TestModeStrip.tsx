import { TEST_MODE } from "@/lib/test-mode";

// One quiet line while test mode is on (lib/test-mode.ts), so testers know why
// nothing asks them to sign in and that photos marked SAMPLE are made up.
export function TestModeStrip() {
  if (!TEST_MODE) return null;
  return (
    <p className="print:hidden bg-ink px-side py-1.5 text-center text-xsmall text-white">
      Test mode: no sign-in needed. Items marked SAMPLE are made up.
    </p>
  );
}
