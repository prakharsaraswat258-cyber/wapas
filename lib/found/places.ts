// Finding a place in the post form: any block by its number, a named place
// (Library, a hostel), or "Somewhere else", where the finder types the spot.
// Pure, so the form and the tests share it.

export const SOMEWHERE_ELSE_SLUG = "somewhere-else";

type Place = { slug: string; name: string };

export function isSomewhereElse(slug: string | null | undefined): boolean {
  return slug === SOMEWHERE_ELSE_SLUG;
}

/** "34", "b34", "block 34", "Blk-34" all mean block 34. */
function blockNumberOf(query: string): string | null {
  const match = query.match(/^(?:block|blk|b)?[\s.-]*(\d{1,3})$/);
  return match ? String(Number(match[1])) : null;
}

/**
 * Places that fit what was typed, best first, without "Somewhere else" (the
 * form always offers that one). A number matches blocks starting with it, so
 * "3" finds Block 3 first, then Block 30 to 39.
 */
export function matchPlaces<P extends Place>(places: P[], query: string, limit = 6): P[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const pool = places.filter((p) => !isSomewhereElse(p.slug));
  const number = blockNumberOf(q);
  if (number) {
    const exact = pool.filter((p) => p.slug === `block-${number}`);
    const starts = pool.filter((p) => p.slug.startsWith(`block-${number}`) && p.slug !== `block-${number}`);
    return [...exact, ...starts].slice(0, limit);
  }
  const words = q.split(/\s+/);
  const fits = (p: P) => {
    const name = p.name.toLowerCase();
    return words.every((w) => name.includes(w) || p.slug.includes(w));
  };
  const startsWith = pool.filter((p) => p.name.toLowerCase().startsWith(q));
  return [...startsWith, ...pool.filter((p) => fits(p) && !startsWith.includes(p))].slice(0, limit);
}

/** Before anything is typed: recent places first, then Library and the hostels. */
export function startingPlaces<P extends Place>(ordered: P[], recent: string[], limit = 5): P[] {
  const picks = [
    ...recent.map((slug) => ordered.find((p) => p.slug === slug)),
    ...ordered.filter((p) => p.slug === "library" || p.slug === "hostel"),
  ].filter((p): p is P => Boolean(p) && !isSomewhereElse(p!.slug));
  return [...new Map(picks.map((p) => [p.slug, p])).values()].slice(0, limit);
}
