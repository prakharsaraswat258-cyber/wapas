import { badgeName } from "@/lib/returns/rules";

// R2 badge artwork: a luggage tag (the brand's one bold shape) carrying the
// number of returns. Each level looks a step "heavier": 1 is a plain lime tag,
// 5 adds a teal band, 10 turns teal with a lime number, 25 adds a lime inner
// border. Not earned yet: a dashed outline. Lime is a fill only, never text on
// paper (DESIGN.md); lime text sits on teal only.
const TAG = "M14 2H60a2 2 0 0 1 2 2v32a2 2 0 0 1-2 2H14L2 20Z";
const INNER = "M16.5 6H57a1 1 0 0 1 1 1v26a1 1 0 0 1-1 1H16.5L7.2 20Z";

export function BadgeTag({
  level,
  earned = true,
  className = "",
  title,
}: {
  level: number;
  earned?: boolean;
  className?: string;
  /** Accessible name; defaults to the badge name. Pass "" when text next to it already says it. */
  title?: string;
}) {
  const label = title ?? `${badgeName(level)} badge`;
  const heavy = level >= 10;
  const fill = !earned ? "var(--color-paper)" : heavy ? "var(--color-teal)" : "var(--color-lime)";
  const text = !earned ? "var(--color-stone)" : heavy ? "var(--color-lime)" : "var(--color-ink)";
  return (
    <svg
      viewBox="0 0 64 40"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <path
        d={TAG}
        fill={fill}
        stroke={earned ? (heavy ? "var(--color-teal)" : "var(--color-ink)") : "var(--color-line)"}
        strokeWidth={earned ? (heavy ? 0 : 1.5) : 2}
        strokeDasharray={earned ? undefined : "4 3"}
        strokeLinejoin="round"
      />
      {earned && level === 5 && <rect x="52" y="2" width="8" height="36" fill="var(--color-teal)" />}
      {earned && level === 25 && (
        <path d={INNER} fill="none" stroke="var(--color-lime)" strokeWidth={1.5} strokeLinejoin="round" />
      )}
      {/* The string hole. */}
      <circle cx="13" cy="20" r="3" fill={earned ? (heavy ? "var(--color-paper)" : "var(--color-ink)") : "var(--color-line)"} />
      <text
        x={level === 5 ? 33 : 37}
        y="21"
        textAnchor="middle"
        dominantBaseline="central"
        fill={text}
        style={{ font: "700 19px var(--font-display)" }}
      >
        {level}
      </text>
    </svg>
  );
}
