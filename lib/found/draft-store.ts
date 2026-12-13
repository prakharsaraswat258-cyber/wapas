// Keeps the post draft, processed photos included, in IndexedDB so it survives
// the Google sign-in redirect (sessionStorage can't hold the photo blobs).
// IndexedDB can be missing or throw (private mode, blocked storage): every
// call is wrapped, and a failure only means the draft isn't restored.

import type { Handover } from "./post-rules";

const DB_NAME = "wapas";
const STORE = "drafts";
const KEY = "found-new";
// Same window as the sign-in pending draft (lib/auth/pending.ts).
const MAX_AGE_MS = 30 * 60 * 1000;

export type StoredDraft = {
  draftId: string;
  postId: string;
  full: Blob;
  thumb: Blob;
  blockId: string | null;
  roomSpot: string;
  categoryId: string | null;
  categoryPicked?: boolean;
  itemName?: string;
  status: Handover | null;
  question: string;
  answer: string;
  idInitial: string;
  /** Posting time counted so far (the timer is paused while signing in). */
  accumulatedMs: number;
  savedAt: number;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result as T);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveDraft(draft: Omit<StoredDraft, "savedAt">): Promise<boolean> {
  try {
    await run("readwrite", (store) => store.put({ ...draft, savedAt: Date.now() }, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function loadDraft(draftId: string): Promise<StoredDraft | null> {
  try {
    const draft = await run<StoredDraft | undefined>("readonly", (store) => store.get(KEY));
    if (!draft) return null;
    if (draft.draftId !== draftId || Date.now() - draft.savedAt > MAX_AGE_MS) {
      // Someone else's or an abandoned draft: don't leave it (or its hidden answer) on the phone.
      await clearDraft();
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

export async function clearDraft(): Promise<void> {
  try {
    await run("readwrite", (store) => store.delete(KEY));
  } catch {
    // Storage blocked: nothing to clear.
  }
}
