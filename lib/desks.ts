// Pure helpers for "where do I take this?" answers. No database access here.

export type DeskKind = "security" | "block_counter" | "warden";

export const DESK_KIND_LABEL: Record<string, string> = {
  security: "Security",
  block_counter: "Block counter",
  warden: "Warden",
};

export type BlockLite = { id: string; slug: string; name: string; neighbour_slugs: string[] };
export type DeskLite = { id: string; block_id: string; name: string };

export type BlockDeskAnswer<D> =
  | { kind: "here"; desks: D[] }
  | { kind: "nearest"; block: BlockLite; desks: D[] }
  | { kind: "none" };

/**
 * The desks for a block. With none listed, the first neighbour (in the block's
 * neighbour order) that has a listed desk; otherwise "none".
 */
export function desksForBlock<D extends DeskLite>(
  block: BlockLite,
  blocks: BlockLite[],
  desks: D[],
): BlockDeskAnswer<D> {
  const here = desks.filter((d) => d.block_id === block.id);
  if (here.length > 0) return { kind: "here", desks: here };

  for (const slug of block.neighbour_slugs) {
    const neighbour = blocks.find((b) => b.slug === slug);
    if (!neighbour) continue;
    const near = desks.filter((d) => d.block_id === neighbour.id);
    if (near.length > 0) return { kind: "nearest", block: neighbour, desks: near };
  }
  return { kind: "none" };
}

/**
 * The one desk to name for a block: a listed desk in the block, else in the
 * nearest neighbour that has one (same order as desksForBlock). With `kind`,
 * only desks of that kind count (the valuable nudge names a security desk).
 */
export function nearestDesk<D extends DeskLite & { kind: string }>(
  block: BlockLite,
  blocks: BlockLite[],
  desks: D[],
  kind?: DeskKind,
): D | null {
  const answer = desksForBlock(block, blocks, kind ? desks.filter((d) => d.kind === kind) : desks);
  return answer.kind === "none" ? null : answer.desks[0];
}
