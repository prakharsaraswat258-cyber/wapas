// The Lost something? page: what someone sees after one or two taps. Pure, so
// it's easy to test. No database access here.
import { nearBlockIds, type BlockNeighbours } from "@/lib/lost/rules";

/** The "Something else" category. */
export const OTHER_CATEGORY_SLUG = "other";

type PostLike = { category_id: string; block_id: string };

export type LostBrowse<P> = {
  /** Same kind of item, found near the place picked (or anywhere). */
  main: P[];
  /**
   * Could still be it: filed under "Something else" near there, or the right
   * kind of item with the place left as "Somewhere else". Finders pick fast,
   * so a strict match alone would hide these.
   */
  alsoCheck: P[];
};

/** The place picked and the blocks next to it (rule L3), or null for anywhere. */
export function placeIds(blockId: string | null, blocks: BlockNeighbours[]): Set<string> | null {
  return blockId ? nearBlockIds(blockId, blocks) : null;
}

export function browseLost<P extends PostLike>(
  posts: P[],
  choice: {
    categoryId: string | null;
    near: Set<string> | null;
    /** The "Something else" category, if there is one. */
    otherCategoryId: string | null;
    /** The "Somewhere else" place, if there is one. */
    somewhereElseId: string | null;
  },
): LostBrowse<P> {
  const near = choice.near;
  const here = (p: P) => !near || near.has(p.block_id);
  const kind = (p: P) => !choice.categoryId || p.category_id === choice.categoryId;

  const main = posts.filter((p) => here(p) && kind(p));
  const alsoCheck = posts.filter((p) => {
    if (main.includes(p)) return false;
    const vagueKind =
      choice.categoryId !== null &&
      choice.otherCategoryId !== null &&
      choice.categoryId !== choice.otherCategoryId &&
      p.category_id === choice.otherCategoryId;
    const vaguePlace = near !== null && choice.somewhereElseId !== null && p.block_id === choice.somewhereElseId;
    return (vagueKind && here(p)) || (vaguePlace && (kind(p) || vagueKind));
  });
  return { main, alsoCheck };
}

/** The line over the results. */
export function countLine(count: number): string {
  if (count === 0) return "Nothing handed in yet";
  return count === 1 ? "1 found item" : `${count} found items`;
}
