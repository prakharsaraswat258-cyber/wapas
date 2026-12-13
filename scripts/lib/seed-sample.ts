// Sample data for the dev project only. Used by `npm run seed:dev` and by the
// Playwright globalSetup, so tests never depend on a hand-run seed.
// Idempotent: deletes every is_sample row (and the sample photos), then re-inserts.
import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../lib/database.types";
import { closesAtFor } from "../../lib/rules/time";
import { requireEnv } from "./env";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const BUCKET = "found-photos";

type Admin = SupabaseClient<Database>;

/** Refuses to run unless the Supabase URL's host contains SEED_ALLOWED_PROJECT_REF. */
export function assertSeedAllowed(url: string) {
  const ref = process.env.SEED_ALLOWED_PROJECT_REF;
  if (!ref) throw new Error("SEED_ALLOWED_PROJECT_REF is not set, so seeding is refused.");
  if (!new URL(url).host.includes(ref)) {
    throw new Error(`Refusing to seed: ${new URL(url).host} is not the allowed dev project.`);
  }
}

// Some requests from the dev laptop fail before any response ("fetch failed"; seen
// as SELF_SIGNED_CERT_IN_CHAIN, i.e. something on the network or machine presenting
// its own certificate). Certificate checks stay on: a retry only succeeds over a
// properly verified connection. Seeding is idempotent, so retrying is safe.
export async function fetchWithRetry(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(input, init);
    } catch (error) {
      if (attempt >= 4 || !(error instanceof TypeError)) throw error;
      const cause = (error as TypeError & { cause?: { code?: string } }).cause?.code ?? "unknown";
      console.warn(`Network error talking to Supabase (${cause}); retrying (${attempt}/3).`);
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
}

export function createSeedClient(): Admin {
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  assertSeedAllowed(url);
  return createClient<Database>(url, requireEnv("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  });
}

const blocks = [
  { slug: "block-32", name: "Block 32", sort_order: 32, area: "academic", neighbour_slugs: ["block-30", "block-31", "block-33", "block-34"] },
  { slug: "block-33", name: "Block 33", sort_order: 33, area: "academic", neighbour_slugs: ["block-31", "block-32", "block-34", "block-35"] },
  { slug: "block-34", name: "Block 34", sort_order: 34, area: "academic", neighbour_slugs: ["block-32", "block-33", "block-35", "block-36", "library"] },
  { slug: "block-35", name: "Block 35", sort_order: 35, area: "academic", neighbour_slugs: ["block-33", "block-34", "block-36", "block-37"] },
  { slug: "block-36", name: "Block 36", sort_order: 36, area: "academic", neighbour_slugs: ["block-34", "block-35", "block-37", "block-38"] },
  { slug: "library", name: "Library", sort_order: 61, area: "library", neighbour_slugs: ["block-34"] },
  { slug: "bh-1", name: "Hostel BH-1", sort_order: 63, area: "hostel", neighbour_slugs: ["hostel"] },
] as const;

const desks = [
  {
    key: "block-34-security",
    block: "block-34",
    name: "Block 34 security post",
    where_in_block: "Ground floor, by the main entrance",
    hours: "8 am to 8 pm, every day",
    kind: "security",
    checkedDaysAgo: 2,
  },
  {
    key: "block-32-counter",
    block: "block-32",
    name: "Block 32 front counter",
    where_in_block: "Ground floor reception",
    hours: "9 am to 5 pm, Monday to Saturday",
    kind: "block_counter",
    checkedDaysAgo: 5,
  },
  {
    key: "library-counter",
    block: "library",
    name: "Library issue counter",
    where_in_block: "Ground floor, left of the turnstiles",
    hours: "9 am to 9 pm, Monday to Saturday",
    kind: "block_counter",
    checkedDaysAgo: 1,
  },
] as const;

type SamplePost = {
  key: string;
  category: string;
  block: string;
  room_spot: string | null;
  status: "with_finder" | "at_desk" | "left_in_place";
  desk?: (typeof desks)[number]["key"];
  hoursAgo: number;
  photo?: string;
  id_initial?: string;
};

const posts: SamplePost[] = [
  { key: "water-bottle", category: "water-bottle", block: "block-34", room_spot: "Room 302, back row", status: "at_desk", desk: "block-34-security", hoursAgo: 2, photo: "water-bottle" },
  { key: "phone", category: "phone", block: "block-34", room_spot: "Canteen, near the window", status: "with_finder", hoursAgo: 5, photo: "phone" },
  { key: "earphones", category: "earphones", block: "block-32", room_spot: "Lab 204", status: "with_finder", hoursAgo: 1, photo: "earphones" },
  { key: "umbrella", category: "umbrella-clothing", block: "library", room_spot: "Umbrella stand at the entrance", status: "left_in_place", hoursAgo: 3, photo: "umbrella" },
  { key: "id-card", category: "id-card", block: "block-33", room_spot: "Stairs to the 2nd floor", status: "with_finder", hoursAgo: 4, id_initial: "P" },
  { key: "bag", category: "bag", block: "block-35", room_spot: "Room 110", status: "at_desk", desk: "block-32-counter", hoursAgo: 20, photo: "bag" },
  { key: "keys", category: "wallet-keys", block: "bh-1", room_spot: "Ground floor common room", status: "with_finder", hoursAgo: 30, photo: "keys" },
  { key: "charger", category: "laptop-charger", block: "block-36", room_spot: "Seminar hall", status: "with_finder", hoursAgo: 46, photo: "charger" },
  // Older than the 7-day feed, still open: shows only on /desks/block-32.
  { key: "hoodie", category: "umbrella-clothing", block: "block-32", room_spot: "Room 101", status: "with_finder", hoursAgo: 24 * 10, photo: "hoodie" },
];

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

async function clearSamples(admin: Admin) {
  const { data: files, error: listError } = await admin.storage.from(BUCKET).list("sample", { limit: 1000 });
  if (listError) throw listError;
  if (files.length > 0) {
    const { error } = await admin.storage.from(BUCKET).remove(files.map((f) => `sample/${f.name}`));
    if (error) throw error;
  }
  // Posts people made in the sample blocks (phase 04 tests, trying it by hand)
  // point at sample blocks and desks, so they go too. Dev project only.
  const { data: sampleBlocks, error: blocksError } = await admin.from("blocks").select("id").eq("is_sample", true);
  if (blocksError) throw blocksError;
  if (sampleBlocks.length > 0) {
    const { error } = await admin
      .from("found_posts")
      .delete()
      .in("block_id", sampleBlocks.map((b) => b.id));
    if (error) throw error;
  }
  for (const table of ["found_posts", "desks", "blocks"] as const) {
    const { error } = await admin.from(table).delete().eq("is_sample", true);
    if (error) throw error;
  }
}

/** Seeds sample rows relative to `now`. Returns each sample post's short_id by key. */
export async function seedSampleData(admin: Admin, now = new Date()) {
  await clearSamples(admin);

  const { data: blockRows, error: blockError } = await admin
    .from("blocks")
    .insert(blocks.map((b) => ({ ...b, neighbour_slugs: [...b.neighbour_slugs], is_sample: true })))
    .select("id, slug");
  if (blockError) throw blockError;
  const blockId = new Map(blockRows.map((b) => [b.slug, b.id]));

  const { data: deskRows, error: deskError } = await admin
    .from("desks")
    .insert(
      desks.map((d) => ({
        block_id: blockId.get(d.block)!,
        name: d.name,
        where_in_block: d.where_in_block,
        hours: d.hours,
        kind: d.kind,
        last_checked_on: isoDate(new Date(now.getTime() - d.checkedDaysAgo * DAY_MS)),
        permission_noted_on: isoDate(new Date(now.getTime() - 14 * DAY_MS)),
        is_sample: true,
      })),
    )
    .select("id, name");
  if (deskError) throw deskError;
  const deskId = new Map(desks.map((d) => [d.key, deskRows.find((r) => r.name === d.name)!.id]));

  const { data: categories, error: categoryError } = await admin.from("categories").select("id, slug");
  if (categoryError) throw categoryError;
  const categoryId = new Map(categories.map((c) => [c.slug, c.id]));

  const shortIds: Record<string, string> = {};
  for (const post of posts) {
    const createdAt = new Date(now.getTime() - post.hoursAgo * HOUR_MS);
    const foundAt = new Date(createdAt.getTime() - 10 * 60 * 1000);
    const { data: row, error } = await admin
      .from("found_posts")
      .insert({
        category_id: categoryId.get(post.category)!,
        block_id: blockId.get(post.block)!,
        room_spot: post.room_spot,
        found_at: foundAt.toISOString(),
        created_at: createdAt.toISOString(),
        closes_at: closesAtFor(createdAt, post.status).toISOString(),
        status: post.status,
        desk_id: post.desk ? deskId.get(post.desk)! : null,
        photo_is_private: post.category === "id-card",
        id_initial: post.id_initial ?? null,
        // No invented posting times: seconds_to_post backs the real 60-second timer (promise 1).
        seconds_to_post: null,
        seeded_by_founder: true,
        is_sample: true,
      })
      .select("id, short_id")
      .single();
    if (error) throw error;
    shortIds[post.key] = row.short_id;

    if (post.photo) {
      const photoPath = `sample/${row.short_id}.jpg`;
      const thumbPath = `sample/${row.short_id}-thumb.jpg`;
      for (const [path, file] of [
        [photoPath, `tests/fixtures/sample-${post.photo}.jpg`],
        [thumbPath, `tests/fixtures/sample-${post.photo}-thumb.jpg`],
      ]) {
        const { error: uploadError } = await admin.storage
          .from(BUCKET)
          .upload(path, readFileSync(file), { contentType: "image/jpeg", upsert: true });
        if (uploadError) throw uploadError;
      }
      const { error: updateError } = await admin
        .from("found_posts")
        .update({ photo_path: photoPath, thumb_path: thumbPath })
        .eq("id", row.id);
      if (updateError) throw updateError;
    }
  }

  return { blocks: blocks.length, desks: desks.length, posts: posts.length, shortIds };
}
