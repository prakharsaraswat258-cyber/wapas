import { describe, expect, test } from "vitest";
import { cleanItemName, guessCategorySlug } from "@/lib/found/item-name";
import { matchPlaces, startingPlaces } from "@/lib/found/places";
import { missingForPost } from "@/lib/found/post-rules";

const places = [
  ...Array.from({ length: 60 }, (_, i) => ({ slug: `block-${i + 1}`, name: `Block ${i + 1}` })),
  { slug: "library", name: "Library" },
  { slug: "hostel", name: "Hostel" },
  { slug: "bh-1", name: "Hostel BH-1" },
  { slug: "somewhere-else", name: "Somewhere else" },
];
const names = (list: { name: string }[]) => list.map((p) => p.name);

describe("matching places", () => {
  test("a number finds that block first, then blocks starting with it", () => {
    expect(names(matchPlaces(places, "3"))).toEqual(["Block 3", "Block 30", "Block 31", "Block 32", "Block 33", "Block 34"]);
    expect(names(matchPlaces(places, "34"))).toEqual(["Block 34"]);
    expect(names(matchPlaces(places, "block 7"))).toEqual(["Block 7"]);
    expect(names(matchPlaces(places, "B12"))).toEqual(["Block 12"]);
  });

  test("words find named places, never Somewhere else", () => {
    expect(names(matchPlaces(places, "lib"))).toEqual(["Library"]);
    expect(names(matchPlaces(places, "hostel"))).toEqual(["Hostel", "Hostel BH-1"]);
    expect(names(matchPlaces(places, "bh"))).toEqual(["Hostel BH-1"]);
    expect(matchPlaces(places, "somewhere")).toEqual([]);
    expect(matchPlaces(places, "uni mall")).toEqual([]);
    expect(matchPlaces(places, "  ")).toEqual([]);
  });

  test("starting places: recent first, then Library and Hostel", () => {
    expect(names(startingPlaces(places, ["block-34", "somewhere-else"]))).toEqual(["Block 34", "Library", "Hostel"]);
    expect(names(startingPlaces(places, []))).toEqual(["Library", "Hostel"]);
  });
});

describe("what is it", () => {
  test("guesses the category from the finder's words", () => {
    expect(guessCategorySlug("Steel water bottle")).toBe("water-bottle");
    expect(guessCategorySlug("airpods")).toBe("earphones");
    expect(guessCategorySlug("Black hoodie")).toBe("umbrella-clothing");
    expect(guessCategorySlug("bike keys")).toBe("wallet-keys");
    expect(guessCategorySlug("Student ID card")).toBe("id-card");
    expect(guessCategorySlug("HP laptop charger")).toBe("laptop-charger");
    expect(guessCategorySlug("keyboard")).toBeNull();
    expect(guessCategorySlug("Tiffin box")).toBeNull();
    expect(guessCategorySlug("")).toBeNull();
  });

  test("cleans spacing", () => {
    expect(cleanItemName("  blue   bottle ")).toBe("blue bottle");
  });
});

describe("post rules for the new fields", () => {
  const ready = {
    hasPhoto: true,
    blockId: "b",
    blockSlug: "block-7",
    categorySlug: "other",
    status: "left_in_place" as const,
    deskId: null,
    question: "",
    answer: "",
    idInitial: "",
    roomSpot: "",
    itemName: "Tiffin box",
  };

  test("Somewhere else needs the spot typed", () => {
    expect(missingForPost(ready)).toEqual([]);
    expect(missingForPost({ ...ready, blockSlug: "somewhere-else" })).toEqual(["spot"]);
    expect(missingForPost({ ...ready, blockSlug: "somewhere-else", roomSpot: "Bench by the main gate" })).toEqual([]);
  });

  test("a long item name is too long", () => {
    expect(missingForPost({ ...ready, itemName: "x".repeat(41) })).toEqual(["too_long"]);
  });
});
