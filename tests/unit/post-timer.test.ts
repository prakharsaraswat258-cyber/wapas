import { describe, expect, test } from "vitest";
import {
  clockLabel,
  elapsedMs,
  pausedTimer,
  pauseTimer,
  resumeTimer,
  secondsLabel,
  secondsToPost,
  startTimer,
} from "@/lib/rules/post-timer";

describe("post timer (rule PO5)", () => {
  test("counts from the start", () => {
    const timer = startTimer(1_000);
    expect(elapsedMs(timer, 1_000)).toBe(0);
    expect(elapsedMs(timer, 13_500)).toBe(12_500);
  });

  test("pauses while the sign-in sheet is open", () => {
    let timer = startTimer(0);
    timer = pauseTimer(timer, 20_000); // sheet opens after 20 s
    expect(elapsedMs(timer, 95_000)).toBe(20_000); // 75 s signing in: not counted
    timer = resumeTimer(timer, 95_000); // sheet done
    expect(elapsedMs(timer, 98_200)).toBe(23_200);
  });

  test("pausing or resuming twice changes nothing", () => {
    let timer = pauseTimer(startTimer(0), 5_000);
    timer = pauseTimer(timer, 9_000);
    expect(elapsedMs(timer, 9_000)).toBe(5_000);
    timer = resumeTimer(timer, 10_000);
    timer = resumeTimer(timer, 12_000);
    expect(elapsedMs(timer, 13_000)).toBe(8_000);
  });

  test("a restored timer carries the time already counted, paused", () => {
    let timer = pausedTimer(31_400);
    expect(elapsedMs(timer, 500_000)).toBe(31_400);
    timer = resumeTimer(timer, 500_000);
    expect(elapsedMs(timer, 502_000)).toBe(33_400);
  });

  test("never goes backwards if the clock reading is earlier", () => {
    expect(elapsedMs(startTimer(5_000), 4_000)).toBe(0);
  });

  test("rounds up, never down", () => {
    expect(secondsToPost(40_000)).toBe(40);
    expect(secondsToPost(40_001)).toBe(41);
    expect(secondsToPost(40_999)).toBe(41);
    expect(secondsToPost(1)).toBe(1);
    expect(secondsToPost(0)).toBe(0);
  });

  test("is never capped", () => {
    expect(secondsToPost(185_250)).toBe(186);
    expect(secondsLabel(186)).toBe("186 seconds");
  });

  test("labels", () => {
    expect(secondsLabel(1)).toBe("1 second");
    expect(secondsLabel(41)).toBe("41 seconds");
    expect(clockLabel(0)).toBe("0:00");
    expect(clockLabel(7_900)).toBe("0:07");
    expect(clockLabel(72_000)).toBe("1:12");
  });
});

test("photo sizing never scales up and keeps the shape", async () => {
  const { fitWithin } = await import("@/lib/photo/process");
  expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
  expect(fitWithin(3000, 4000, 480)).toEqual({ width: 360, height: 480 });
  expect(fitWithin(640, 480, 1600)).toEqual({ width: 640, height: 480 });
});
