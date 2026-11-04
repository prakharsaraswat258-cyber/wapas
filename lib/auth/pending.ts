// Keeps what someone was doing across the Google redirect: the page saves its
// draft here before leaving and picks it up on return. sessionStorage can be
// missing or throw (private mode, blocked storage), so every call is wrapped
// and a failure only means the draft isn't restored.

const KEY = "wapas:pending-sign-in";
// A draft older than this is from an abandoned attempt.
const MAX_AGE_MS = 30 * 60 * 1000;

export type PendingSignIn<T = unknown> = {
  /** Which action on which page started it, e.g. "claim". */
  id: string;
  path: string;
  reason: string;
  draft: T;
  savedAt: number;
};

export function savePending<T>(pending: Omit<PendingSignIn<T>, "savedAt">, now = Date.now()): boolean {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...pending, savedAt: now }));
    return true;
  } catch {
    return false;
  }
}

/** Returns and removes the pending action if it belongs to this page and id. */
export function takePending<T>(id: string, path: string, now = Date.now()): PendingSignIn<T> | null {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let pending: PendingSignIn<T>;
  try {
    pending = JSON.parse(raw);
  } catch {
    clearPending();
    return null;
  }
  if (now - pending.savedAt > MAX_AGE_MS) {
    clearPending();
    return null;
  }
  if (pending.id !== id || pending.path !== path) return null;
  clearPending();
  return pending;
}

export function clearPending() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Storage blocked: nothing to clear.
  }
}
