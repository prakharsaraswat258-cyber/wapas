import "server-only";
import { cache } from "react";
import { createClient as createPublicClient } from "@supabase/supabase-js";
import { ttlCache } from "@/lib/cache/ttl";
import { createClient } from "@/lib/supabase/server";
import { isInRecentFeed, OPEN_STATUSES, recentFeedSince } from "@/lib/rules/time";
import type { Database } from "@/lib/database.types";

// Public reads for signed-out visitors. Found posts come only from the
// public_found_posts view (anon has no select on found_posts).

type Tables = Database["public"]["Tables"];
export type Block = Pick<Tables["blocks"]["Row"], "id" | "slug" | "name" | "area" | "neighbour_slugs" | "sort_order">;
export type Category = Pick<Tables["categories"]["Row"], "id" | "slug" | "name" | "icon" | "sort_order">;
export type Desk = Pick<
  Tables["desks"]["Row"],
  "id" | "block_id" | "name" | "where_in_block" | "hours" | "kind" | "last_checked_on"
>;

export type PublicPost = {
  short_id: string;
  category_id: string;
  block_id: string;
  room_spot: string | null;
  found_at: string;
  created_at: string;
  status: string;
  desk_id: string | null;
  id_initial: string | null;
  closes_at: string;
  photo_path: string | null;
  thumb_path: string | null;
  /** "Keep it 7 more days": in the recent feed until then (E1). */
  feed_until: string | null;
  /** C4b: claims timed out because the finder didn't answer for a week. */
  finder_unresponsive: boolean;
  /** The finder's own words for it ("Steel water bottle"); null on older posts. Not in lost-report search results. */
  item_name?: string | null;
};

const POST_COLUMNS =
  "short_id, category_id, block_id, room_spot, found_at, created_at, status, desk_id, id_initial, closes_at, photo_path, thumb_path, feed_until, finder_unresponsive, item_name";

export const PHOTO_BUCKET = "found-photos";

/** Public URL of a photo in the found-photos bucket. */
export function photoUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${PHOTO_BUCKET}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

/**
 * Blocks, categories and listed desks (RLS hides inactive ones and desks
 * without permission). The policies are "anyone reads", so every visitor sees
 * the same rows: read them without the visitor's cookies and keep them for a
 * few minutes, because they change only when the founder edits them.
 */
// Production only: in development the e2e setup and `npm run seed:dev` delete
// and re-insert the sample blocks and desks with new ids, and a cached copy
// would hide every post for up to 5 minutes.
const REFERENCE_TTL_MS = process.env.NODE_ENV === "production" ? 5 * 60_000 : 0;
const referenceCache = ttlCache(() => loadReferenceData(), REFERENCE_TTL_MS);

export function getReferenceData() {
  return referenceCache.get();
}

/** The same rows read straight from the database, for server actions that check them. */
export function getFreshReferenceData() {
  return loadReferenceData();
}

async function loadReferenceData() {
  const supabase = createPublicClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const [blocks, categories, desks] = await Promise.all([
    supabase.from("blocks").select("id, slug, name, area, neighbour_slugs, sort_order").order("sort_order"),
    supabase.from("categories").select("id, slug, name, icon, sort_order").order("sort_order"),
    supabase
      .from("desks")
      .select("id, block_id, name, where_in_block, hours, kind, last_checked_on")
      .order("name"),
  ]);
  if (blocks.error) throw blocks.error;
  if (categories.error) throw categories.error;
  if (desks.error) throw desks.error;
  return { blocks: blocks.data as Block[], categories: categories.data as Category[], desks: desks.data as Desk[] };
}

/**
 * Recent feed: open posts created in the last 7 days, or kept there by the
 * finder ("Keep it 7 more days"), newest first.
 */
/** The feed's filters. search: one database filter per search word (searchFilters). */
export type FeedFilters = { blockId?: string; categoryId?: string; search?: string[] };

export async function getRecentFeed(now: Date, filters: FeedFilters) {
  const supabase = await createClient();
  let query = supabase
    .from("public_found_posts")
    .select(POST_COLUMNS)
    .in("status", [...OPEN_STATUSES])
    .gt("closes_at", now.toISOString())
    .gte("created_at", recentFeedSince(now).toISOString())
    .order("created_at", { ascending: false })
    .limit(60);
  if (filters.blockId) query = query.eq("block_id", filters.blockId);
  if (filters.categoryId) query = query.eq("category_id", filters.categoryId);
  for (const f of filters.search ?? []) query = query.or(f);
  // Kept posts are older than 7 days, so they'd sort last and fall off a busy
  // feed: they're read on their own and shown after the newest ones.
  let kept = supabase
    .from("public_found_posts")
    .select(POST_COLUMNS)
    .in("status", [...OPEN_STATUSES])
    .gt("closes_at", now.toISOString())
    .lt("created_at", recentFeedSince(now).toISOString())
    .gt("feed_until", now.toISOString())
    .order("created_at", { ascending: false })
    .limit(20);
  if (filters.blockId) kept = kept.eq("block_id", filters.blockId);
  if (filters.categoryId) kept = kept.eq("category_id", filters.categoryId);
  for (const f of filters.search ?? []) kept = kept.or(f);
  const [recent, keptRows] = await Promise.all([query, kept]);
  if (recent.error) throw recent.error;
  if (keptRows.error) throw keptRows.error;
  const seen = new Set<string>();
  return [...(recent.data as PublicPost[]), ...(keptRows.data as PublicPost[])].filter(
    (p) => isInRecentFeed(p, now) && !seen.has(p.short_id) && Boolean(seen.add(p.short_id)),
  );
}

/**
 * D4: open posts that have left the recent feed (older than 7 days, up to the
 * 60-day close), newest first. Only for a block, category or word search: the
 * home feed without filters stays 7 days.
 */
export async function getOlderPosts(now: Date, filters: FeedFilters) {
  const supabase = await createClient();
  let query = supabase
    .from("public_found_posts")
    .select(POST_COLUMNS)
    .in("status", [...OPEN_STATUSES])
    .gt("closes_at", now.toISOString())
    .lt("created_at", recentFeedSince(now).toISOString())
    .order("created_at", { ascending: false })
    .limit(60);
  if (filters.blockId) query = query.eq("block_id", filters.blockId);
  if (filters.categoryId) query = query.eq("category_id", filters.categoryId);
  for (const f of filters.search ?? []) query = query.or(f);
  const { data, error } = await query;
  if (error) throw error;
  return (data as PublicPost[]).filter((p) => !isInRecentFeed(p, now));
}

/**
 * Every open post (any age, up to its close), newest first, optionally only in
 * some blocks. "Lost something?" filters these on the server by category, so
 * nothing open is ever hidden by a date window.
 */
export async function getOpenPosts(now: Date, filters: { blockIds?: string[] } = {}) {
  const supabase = await createClient();
  let query = supabase
    .from("public_found_posts")
    .select(POST_COLUMNS)
    .in("status", [...OPEN_STATUSES])
    .gt("closes_at", now.toISOString())
    .order("created_at", { ascending: false })
    .limit(200);
  if (filters.blockIds?.length) query = query.in("block_id", filters.blockIds);
  const { data, error } = await query;
  if (error) throw error;
  return data as PublicPost[];
}

/** Every open post in a block (any age), newest first. */
export async function getOpenPostsInBlock(now: Date, blockId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_found_posts")
    .select(POST_COLUMNS)
    .eq("block_id", blockId)
    .in("status", [...OPEN_STATUSES])
    .gt("closes_at", now.toISOString())
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return data as PublicPost[];
}

/** One post by short id. Hidden posts never come back (the view excludes them). */
// cache(): the page's existence check and its streamed body share one read per request.
export const getPost = cache(async (shortId: string) => {
  if (!/^[a-z0-9]{8}$/.test(shortId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_found_posts")
    .select(POST_COLUMNS)
    .eq("short_id", shortId)
    .maybeSingle();
  if (error) throw error;
  return data as PublicPost | null;
});

/** A2: a hidden post's page says "This post is being checked" instead of a 404. */
// cache(): the page's existence check and its streamed body share one read per request.
export const isPostHidden = cache(async (shortId: string): Promise<boolean> => {
  if (!/^[a-z0-9]{8}$/.test(shortId)) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("post_is_hidden", { p_short_id: shortId });
  if (error) throw error;
  return data === true;
});

export const PRIVATE_PHOTO_BUCKET = "found-photos-private";

export type PostingCategory = Category & Pick<Tables["categories"]["Row"], "is_valuable" | "question_suggestions">;

/** What the post form needs: blocks, categories with nudges and suggestions, listed desks. */
export async function getPostingData() {
  const supabase = await createClient();
  const [reference, categories] = await Promise.all([
    getReferenceData(),
    supabase
      .from("categories")
      .select("id, slug, name, icon, sort_order, is_valuable, question_suggestions")
      .order("sort_order"),
  ]);
  if (categories.error) throw categories.error;
  return { blocks: reference.blocks, desks: reference.desks, categories: categories.data as PostingCategory[] };
}
