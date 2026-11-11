import { Hourglass } from "lucide-react";
import type { Block, Desk } from "@/lib/found/data";
import { BlockDesks } from "./BlockDesks";

/** C4b: the finder hasn't answered claims for a week. A tag, then the block's desks. */
export function FinderNotResponding({ block, blocks, desks }: { block: Block; blocks: Block[]; desks: Desk[] }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="inline-flex items-center gap-1.5 self-start rounded-pill border border-line bg-white px-3 py-1 text-small font-bold text-ink">
        <Hourglass className="size-4 text-teal" strokeWidth={1.75} aria-hidden="true" />
        Finder not responding
      </p>
      <p className="text-ink">
        The finder hasn&apos;t answered claims for a week. If it&apos;s yours, the desks in {block.name} may be able to help.
      </p>
      <BlockDesks block={block} blocks={blocks} desks={desks} />
    </div>
  );
}
