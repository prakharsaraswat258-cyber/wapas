import Link from "next/link";
import { desksForBlock } from "@/lib/desks";
import type { Block, Desk } from "@/lib/found/data";
import { DeskCard } from "./DeskCard";

// A block's listed desks, or the nearest neighbour's desk, or "No listed desk yet".
export function BlockDesks({ block, blocks, desks }: { block: Block; blocks: Block[]; desks: Desk[] }) {
  const answer = desksForBlock(block, blocks, desks);

  if (answer.kind === "none") {
    return <p className="text-stone">No listed desk yet.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {answer.kind === "nearest" && (
        <p className="text-stone">
          No listed desk here yet. The nearest listed desk is in{" "}
          <Link href={`/desks/${answer.block.slug}`} className="text-teal underline underline-offset-4">
            {answer.block.name}
          </Link>
          :
        </p>
      )}
      {answer.desks.map((desk) => (
        <DeskCard key={desk.id} desk={desk} />
      ))}
    </div>
  );
}
