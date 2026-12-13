// Pure rules for lost reports and matching (L1-L3). No database access here.
// The database applies the same rules (private.near_block_ids,
// private.lost_window_fits, private.check_lost_input, save_lost_report).
import { shareWords } from "@/lib/found/words";
import { isWithinLostWindow, lostRangeProblem } from "@/lib/rules/time";

/** At most this many open lost reports per person (L2). */
export const MAX_OPEN_LOST_REPORTS = 3;
/** A lost report names 1 to 3 blocks (L1). */
export const MAX_LOST_BLOCKS = 3;
/** The private description, up to this many characters. */
export const LOST_DESCRIPTION_MAX = 300;

export type BlockNeighbours = { id: string; slug: string; neighbour_slugs: string[] };

/**
 * L3, place part: the block itself and its neighbours. Neighbour lists are kept
 * by hand and may be one-sided, so a block listed by either side counts. Block
 * N starts out next to blocks N-2 to N+2 until someone checks the real map.
 */
export function nearBlockIds(blockId: string, blocks: BlockNeighbours[]): Set<string> {
  const near = new Set([blockId]);
  const block = blocks.find((b) => b.id === blockId);
  if (!block) return near;
  for (const other of blocks) {
    if (block.neighbour_slugs.includes(other.slug) || other.neighbour_slugs.includes(block.slug)) near.add(other.id);
  }
  return near;
}

export type LostReportLike = {
  categoryId: string;
  blockIds: string[];
  lostFrom: string;
  lostTo: string;
  /** The owner's private description. */
  description?: string | null;
};
export type FoundPostLike = {
  categoryId: string;
  blockId: string;
  foundAt: string | Date;
  /** The finder's words for it ("Boat earphones"). */
  itemName?: string | null;
};

/**
 * L3, what part: the same category, or the finder's words and the owner's
 * description share a telling word (a "Boat earbuds" post filed under
 * "Something else" still reaches the owner who wrote "boat earbuds, black").
 */
export function isSameItem(report: LostReportLike, post: FoundPostLike): boolean {
  return report.categoryId === post.categoryId || shareWords(post.itemName, report.description);
}

/**
 * L3: the same item (above), and the post's block is one of the report's blocks
 * or a neighbour of one, and it was found inside the lost window + 2 days.
 */
export function isLostMatch(report: LostReportLike, post: FoundPostLike, blocks: BlockNeighbours[]): boolean {
  if (!isSameItem(report, post)) return false;
  if (!isWithinLostWindow(post.foundAt, report.lostFrom, report.lostTo)) return false;
  const near = nearBlockIds(post.blockId, blocks);
  return report.blockIds.some((id) => near.has(id));
}

/** L2: a new report is allowed only below 3 open ones. */
export function canSaveLostReport(openReports: number): boolean {
  return openReports < MAX_OPEN_LOST_REPORTS;
}

/** Adds or removes a block from the picked list, never past 3 (L1). */
export function toggleBlock(picked: string[], blockId: string): string[] {
  if (picked.includes(blockId)) return picked.filter((id) => id !== blockId);
  if (picked.length >= MAX_LOST_BLOCKS) return picked;
  return [...picked, blockId];
}

/** Problems with a lost report's choices, or null when it can be searched or saved (L1). */
export function lostInputProblem(
  input: { categoryId: string | null; blockIds: string[]; from: string; to: string },
  now: Date,
  anchor: Date = now,
): string | null {
  if (!input.categoryId) return "Pick what you lost.";
  const blocks = new Set(input.blockIds);
  if (blocks.size === 0) return "Pick where you lost it.";
  if (blocks.size > MAX_LOST_BLOCKS) return "Pick up to 3 blocks.";
  return lostRangeProblem(input.from, input.to, now, anchor);
}

/** The description as it's stored: trimmed, or null when blank. */
export function cleanLostDescription(text: string): string | null {
  const trimmed = text.trim();
  return trimmed === "" ? null : trimmed;
}
