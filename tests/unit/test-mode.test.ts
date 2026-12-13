import { describe, expect, it } from "vitest";
import { testerName } from "@/lib/test-mode";

describe("testerName", () => {
  it("gives a short two-digit tester name that fits the first-name limit", () => {
    expect(testerName(() => 0)).toBe("Tester 10");
    expect(testerName(() => 0.999)).toBe("Tester 99");
  });
});
