// The lime "tag": a luggage-tag shaped label showing the block. Lime is fill only;
// the text is always ink (DESIGN.md).
export function BlockTag({ name, size = "md", className = "" }: { name: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const sizes = {
    sm: "h-6 gap-1.5 pl-3 pr-2.5 text-[13px]",
    md: "h-8 gap-2 pl-3.5 pr-3 text-small",
    lg: "h-10 gap-2 pl-4 pr-4 text-body",
  };
  return (
    <span
      className={`inline-flex items-center bg-lime font-display font-bold leading-none whitespace-nowrap text-ink [clip-path:polygon(10px_0,100%_0,100%_100%,10px_100%,0_50%)] ${sizes[size]} ${className}`}
    >
      {/* The tag's string hole. */}
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-pill bg-ink/70" />
      <span className="min-w-0 truncate">{name}</span>
    </span>
  );
}
