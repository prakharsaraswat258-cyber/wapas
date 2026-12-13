import { describe, expect, test } from "vitest";
import {
  asksHiddenDetail,
  canPost,
  cleanInitial,
  missingForPost,
  missingHint,
  type PostFields,
} from "@/lib/found/post-rules";

const ready: PostFields = {
  hasPhoto: true,
  blockId: "block-34-id",
  categorySlug: "water-bottle",
  status: "with_finder",
  deskId: null,
  question: "What sticker is on it?",
  answer: "A frog",
  idInitial: "",
  roomSpot: "",
};

describe("required fields (rule PO1)", () => {
  test("photo, block, category and what you did with it are always needed", () => {
    expect(missingForPost({ ...ready, hasPhoto: false, blockId: null, categorySlug: null, status: null })).toEqual([
      "photo",
      "block",
      "category",
      "status",
    ]);
  });

  test("keeping it needs the hidden question and its answer", () => {
    expect(canPost(ready)).toBe(true);
    expect(missingForPost({ ...ready, question: "  " })).toEqual(["question"]);
    expect(missingForPost({ ...ready, answer: "" })).toEqual(["answer"]);
  });

  test("left at a desk: no hidden detail needed, but the desk is", () => {
    const atDesk = { ...ready, status: "at_desk" as const, question: "", answer: "" };
    expect(missingForPost(atDesk)).toEqual(["desk"]);
    expect(canPost({ ...atDesk, deskId: "desk-1" })).toBe(true);
  });

  test("left where found: no hidden detail needed", () => {
    expect(canPost({ ...ready, status: "left_in_place", question: "", answer: "" })).toBe(true);
  });

  test("room or spot is optional", () => {
    expect(canPost({ ...ready, roomSpot: "" })).toBe(true);
    expect(canPost({ ...ready, roomSpot: "Room 302" })).toBe(true);
  });

  test("text that is too long blocks posting", () => {
    expect(missingForPost({ ...ready, roomSpot: "x".repeat(81) })).toEqual(["too_long"]);
    expect(missingForPost({ ...ready, question: "x".repeat(121) })).toEqual(["too_long"]);
    expect(missingForPost({ ...ready, answer: "x".repeat(81) })).toEqual(["too_long"]);
  });
});

describe("ID cards (rule PO2)", () => {
  const idCard = { ...ready, categorySlug: "id-card", question: "", answer: "" };

  test("need the first letter of the name instead of a hidden question", () => {
    expect(missingForPost(idCard)).toEqual(["id_initial"]);
    expect(canPost({ ...idCard, idInitial: "p" })).toBe(true);
    expect(asksHiddenDetail(idCard)).toBe(false);
  });

  test("still need the letter when left at a desk or where found", () => {
    expect(missingForPost({ ...idCard, status: "left_in_place" })).toEqual(["id_initial"]);
  });

  test("the initial is one letter A-Z", () => {
    expect(cleanInitial("p")).toBe("P");
    expect(cleanInitial(" Priya")).toBe("P");
    expect(cleanInitial("7")).toBe("");
    expect(cleanInitial("")).toBe("");
  });
});

test("hint lists what is missing", () => {
  expect(missingHint([])).toBe("");
  expect(missingHint(["block"])).toBe("Still needed: where you found it.");
  expect(missingHint(["block", "category", "status"])).toBe(
    "Still needed: where you found it, what it is and what you did with it.",
  );
});

describe("recent blocks first", () => {
  test("orders recent slugs first, then the usual order", async () => {
    const { orderByRecent } = await import("@/lib/found/local-prefs");
    const blocks = [{ slug: "a" }, { slug: "b" }, { slug: "c" }, { slug: "d" }];
    expect(orderByRecent(blocks, ["c", "a"]).map((b) => b.slug)).toEqual(["c", "a", "b", "d"]);
    expect(orderByRecent(blocks, ["zz"]).map((b) => b.slug)).toEqual(["a", "b", "c", "d"]);
  });
});
