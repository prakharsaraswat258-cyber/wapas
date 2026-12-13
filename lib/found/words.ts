// Words in what people type: a found post's "What is it?" and a lost report's
// private description. Used to match the two (alerts) and to search the feed.
// The database has the same rule for matching (private.item_words); keep the
// two in step.
import { guessCategorySlug } from "@/lib/found/item-name";

/** Words too common to say two items are the same thing. */
const NOT_TELLING = new Set([
  "the", "and", "with", "for", "from", "near", "inside", "has", "have", "was", "had", "one", "two", "some", "very",
  "small", "big", "large", "little", "new", "old", "black", "white", "blue", "red", "green", "yellow", "pink",
  "grey", "gray", "brown", "orange", "purple", "silver", "gold", "dark", "light", "colour", "color", "colored",
  "coloured", "case", "cover", "lost", "found", "left", "block", "room", "floor", "my", "his", "her", "its",
  "their", "our", "your", "this", "that", "not", "but", "also", "like", "kind", "type", "brand", "thing", "item",
]);

/** Lower case, split on anything that isn't a letter or number, plural "s" dropped. */
function rawWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}

/** Words that can tie a found item to a lost report: 3 letters or more, not a colour or filler. */
export function matchWords(text: string | null | undefined): Set<string> {
  return new Set(rawWords(text ?? "").filter((w) => w.length >= 3 && !NOT_TELLING.has(w)));
}

/** True when the two texts share a telling word ("Boat earphones" and "my boat earbuds"). */
export function shareWords(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = matchWords(a);
  if (left.size === 0) return false;
  for (const w of matchWords(b)) if (left.has(w)) return true;
  return false;
}

const SEARCH_FILLER = new Set(["the", "a", "an", "my", "and", "with", "of", "in", "on", "at", "for", "is", "it"]);

/** At most this many words of a search count. */
export const SEARCH_WORDS_MAX = 5;
/** And the box takes at most this many characters. */
export const SEARCH_MAX = 60;

/**
 * Words of a feed search. Letters and numbers only, so a word is always safe in
 * a database filter. Two letters or more, so "id" still counts.
 */
export function searchWords(query: string | null | undefined): string[] {
  const words = rawWords((query ?? "").slice(0, SEARCH_MAX)).filter((w) => w.length >= 2 && !SEARCH_FILLER.has(w));
  return [...new Set(words)].slice(0, SEARCH_WORDS_MAX);
}

/** Category slugs a search word points to: "bottle" is a water bottle, "earbuds" are earphones. */
export function categorySlugsForWord(word: string, categories: { slug: string; name: string }[]): string[] {
  const slugs = new Set<string>();
  const guessed = guessCategorySlug(word);
  if (guessed) slugs.add(guessed);
  for (const c of categories) {
    if (c.slug === "other") continue;
    if (rawWords(c.name).some((w) => w === word || (word.length >= 3 && w.startsWith(word)))) slugs.add(c.slug);
  }
  return [...slugs];
}

/**
 * Database filters for a feed search, one per word: every word has to match the
 * finder's words, the typed spot or the category ("bottle" finds a post filed
 * as a water bottle). Words are letters and numbers only (searchWords), so they
 * are safe inside the filter text.
 */
export function searchFilters(words: string[], categories: { id: string; slug: string; name: string }[]): string[] {
  return words.map((word) => {
    const ids = categorySlugsForWord(word, categories)
      .map((slug) => categories.find((c) => c.slug === slug)?.id)
      .filter((id): id is string => Boolean(id));
    const parts = [`item_name.ilike.*${word}*`, `room_spot.ilike.*${word}*`];
    if (ids.length > 0) parts.push(`category_id.in.(${ids.join(",")})`);
    return parts.join(",");
  });
}
