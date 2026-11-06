import Link from "next/link";
import { MessageCircle } from "lucide-react";

// "Chat with Riya": the way into B-1 from F-3, the claim page and Me.
export function ChatLink({
  claimId,
  name,
  unread = 0,
  className = "",
}: {
  claimId: string;
  name: string;
  unread?: number;
  className?: string;
}) {
  return (
    <Link
      href={`/chat/${claimId}`}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal ${className}`}
    >
      <MessageCircle className="size-5" strokeWidth={1.75} aria-hidden="true" />
      Chat with {name}
      {unread > 0 && (
        <span className="rounded-pill bg-teal px-2 text-small text-white">
          {unread}
          <span className="sr-only"> new</span>
        </span>
      )}
    </Link>
  );
}
