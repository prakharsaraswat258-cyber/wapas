// Pure text for lost reports and matching. Counts and basics only: these lines
// never carry a description, a name or a photo (L6).

type Slugged = { slug: string };

/** Short words for the item, with an article: "a bottle", "earphones". */
const SHORT: Record<string, { phrase: string; plural?: boolean }> = {
  "water-bottle": { phrase: "a bottle" },
  earphones: { phrase: "earphones", plural: true },
  "umbrella-clothing": { phrase: "an umbrella or clothing" },
  phone: { phrase: "a phone" },
  "id-card": { phrase: "an ID card" },
  "wallet-keys": { phrase: "a wallet or keys" },
  bag: { phrase: "a bag" },
  "laptop-charger": { phrase: "a laptop or charger" },
};

/** Fuller words, for "We'll tell you if a water bottle is posted". */
const FULL: Record<string, string> = {
  "water-bottle": "a water bottle",
  "umbrella-clothing": "an umbrella or clothing",
};

export function lostPhrase(category: Slugged): string {
  return SHORT[category.slug]?.phrase ?? "something";
}

function fullPhrase(category: Slugged): string {
  return FULL[category.slug] ?? lostPhrase(category);
}

function isPlural(category: Slugged): boolean {
  return Boolean(SHORT[category.slug]?.plural);
}

function people(n: number): string {
  return n === 1 ? "1 person" : `${n} people`;
}

/** "Block 34", "Block 34 or Block 33", "Block 34, Block 33 or Library". */
export function blockList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/** F-1 live hint (L4). Null when nobody is looking, so nothing shows. */
export function lookingHint(count: number, category: Slugged, blockName: string): string | null {
  if (count <= 0) return null;
  return `${people(count)} lost ${lostPhrase(category)} near ${blockName} this week. They'll be told first.`;
}

/** F-2: how many people were told about the new post. Null for none. */
export function toldLine(count: number, category: Slugged): string | null {
  if (count <= 0) return null;
  return `We've told ${people(count)} who lost ${lostPhrase(category)} near here.`;
}

/** O-1 after saving. */
export function savedLine(category: Slugged, blockNames: string[]): string {
  const verb = isPlural(category) ? "are" : "is";
  return `Saved. We'll tell you if ${fullPhrase(category)} ${verb} posted near ${blockList(blockNames)}.`;
}

/** D4 tag on older search results. */
export function olderTag(days: number): string {
  return `Posted ${days} days ago, may have moved`;
}
