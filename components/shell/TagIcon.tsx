// V1 stand-in for the logo: a luggage tag drawn as an outline (DESIGN.md "Logo").
export function TagIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3 12 8.2 6.2A1 1 0 0 1 8.9 6H20a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H8.9a1 1 0 0 1-.7-.2Z" />
      <circle cx="8.6" cy="12" r="1.4" />
      <path d="M13 10h5M13 14h3" />
    </svg>
  );
}
