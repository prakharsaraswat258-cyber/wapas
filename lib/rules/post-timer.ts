// The "Posted in N seconds" timer (rule PO5, brand promise 1). Pure: every
// function takes "now" (milliseconds from a monotonic clock such as
// performance.now()), so tests can fast-forward.
//
// Starts when the photo step is shown (camera ready or the fallback buttons),
// pauses while the sign-in sheet is open, stops when the server confirms the
// post. Never faked, never capped, never rounded down.

export type PostTimer = {
  /** Time counted in earlier running stretches. */
  accumulatedMs: number;
  /** When the current running stretch began, or null while paused or stopped. */
  runningSince: number | null;
};

export function startTimer(now: number): PostTimer {
  return { accumulatedMs: 0, runningSince: now };
}

/** A paused timer carrying time already counted (e.g. restored after the Google redirect). */
export function pausedTimer(accumulatedMs: number): PostTimer {
  return { accumulatedMs: Math.max(0, accumulatedMs), runningSince: null };
}

export function isRunning(timer: PostTimer): boolean {
  return timer.runningSince !== null;
}

export function elapsedMs(timer: PostTimer, now: number): number {
  const running = timer.runningSince === null ? 0 : Math.max(0, now - timer.runningSince);
  return timer.accumulatedMs + running;
}

export function pauseTimer(timer: PostTimer, now: number): PostTimer {
  if (timer.runningSince === null) return timer;
  return { accumulatedMs: elapsedMs(timer, now), runningSince: null };
}

export function resumeTimer(timer: PostTimer, now: number): PostTimer {
  if (timer.runningSince !== null) return timer;
  return { accumulatedMs: timer.accumulatedMs, runningSince: now };
}

/** Whole seconds, always rounded up: 40.1 s is "41 seconds". */
export function secondsToPost(ms: number): number {
  return Math.ceil(Math.max(0, ms) / 1000);
}

/** The live on-screen clock, "0:07" or "1:12". A stopwatch shows completed seconds. */
export function clockLabel(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** "1 second", "41 seconds", "75 seconds" (never turned into minutes or capped). */
export function secondsLabel(seconds: number): string {
  return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
}
