// Small per-phone conveniences in localStorage: recent blocks (shown first in
// the post form) and whether this phone has posted before ("Takes about a
// minute." shows only the first time). Storage can throw or be empty; every
// call is wrapped and the form works without it.

const RECENT_BLOCKS_KEY = "wapas:recent-blocks";
const POSTED_KEY = "wapas:posted-before";
const RECENT_MAX = 5;

export function getRecentBlocks(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_BLOCKS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberBlock(slug: string) {
  try {
    const next = [slug, ...getRecentBlocks().filter((s) => s !== slug)].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_BLOCKS_KEY, JSON.stringify(next));
  } catch {
    // Not saved: the block list just keeps its usual order.
  }
}

/** Recent blocks first (most recent first), then the rest in their usual order. */
export function orderByRecent<B extends { slug: string }>(blocks: B[], recent: string[]): B[] {
  const rank = (slug: string) => {
    const i = recent.indexOf(slug);
    return i === -1 ? Number.POSITIVE_INFINITY : i;
  };
  return blocks
    .map((block, index) => ({ block, index }))
    .sort((a, b) => rank(a.block.slug) - rank(b.block.slug) || a.index - b.index)
    .map(({ block }) => block);
}

export function hasPostedBefore(): boolean {
  try {
    return localStorage.getItem(POSTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markPosted() {
  try {
    localStorage.setItem(POSTED_KEY, "1");
  } catch {
    // Not saved: the first-time line shows again next time.
  }
}
