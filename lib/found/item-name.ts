// What the finder types for "What is it?". The words are theirs; the category
// behind them (for alerts, ID-card rules and filters) is guessed from them,
// unless they tap a category themselves. Pure, so the form and tests share it.

export const ITEM_NAME_MAX = 40;

const WORDS: Record<string, string[]> = {
  "id-card": ["id card", "id-card", "identity card", "student card", "college card", "uid card", "id"],
  "water-bottle": ["bottle", "flask", "sipper", "tumbler", "thermos"],
  earphones: ["earphone", "earbud", "airpod", "headphone", "headset", "buds", "neckband", "tws"],
  phone: ["phone", "mobile", "iphone", "smartphone", "android", "cellphone"],
  "wallet-keys": ["wallet", "purse", "key", "keys", "keychain", "keyring", "card holder", "cardholder"],
  "laptop-charger": ["laptop", "charger", "adapter", "adaptor", "macbook", "power bank", "powerbank", "cable", "tablet", "ipad"],
  bag: ["bag", "backpack", "pouch", "tote", "sling", "satchel", "rucksack"],
  "umbrella-clothing": [
    "umbrella", "jacket", "hoodie", "sweater", "sweatshirt", "shirt", "t-shirt", "cap", "hat", "scarf", "shawl",
    "stole", "coat", "clothes", "clothing", "muffler", "glove", "gloves", "shoe", "shoes", "slipper", "slippers",
    "dupatta", "blazer", "jeans", "uniform",
  ],
};

/** One space between words, trimmed. */
export function cleanItemName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/**
 * The category slug these words most likely mean, or null when nothing fits
 * (the post then files under "Something else"). Whole words only, so "keyboard"
 * isn't keys.
 */
export function guessCategorySlug(raw: string): string | null {
  const text = ` ${cleanItemName(raw).toLowerCase().replace(/[^a-z0-9\s-]/g, " ")} `;
  if (!text.trim()) return null;
  for (const [slug, words] of Object.entries(WORDS)) {
    if (words.some((w) => new RegExp(`[\\s-]${w.replace(/[-\s]/g, "[\\s-]")}s?[\\s-]`).test(text))) return slug;
  }
  return null;
}
