import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { PHOTO_BUCKET, PRIVATE_PHOTO_BUCKET, photoUrl } from "./data";

// The signed-in finder's own posts. Reads found_posts under RLS ("Finders read
// their own posts"), so another user's posts never come back.

export type MyPost = {
  id: string;
  short_id: string;
  status: string;
  room_spot: string | null;
  created_at: string;
  closes_at: string;
  thumb_path: string | null;
  photo_path: string | null;
  photo_is_private: boolean;
  id_initial: string | null;
  hidden_question: string | null;
  desk_id: string | null;
  block_id: string;
  category_id: string;
  seconds_to_post: number | null;
  feed_until: string | null;
  finder_unresponsive: boolean;
  item_name: string | null;
};

const MY_COLUMNS =
  "id, short_id, status, room_spot, created_at, closes_at, thumb_path, photo_path, photo_is_private, id_initial, hidden_question, desk_id, block_id, category_id, seconds_to_post, feed_until, finder_unresponsive, item_name";

export async function getMyPosts(userId: string): Promise<MyPost[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("found_posts")
    .select(MY_COLUMNS)
    .eq("finder_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return data as MyPost[];
}

// cache(): the page's existence check and its streamed body share one read per request.
export const getMyPost = cache(async (userId: string, shortId: string) => {
  if (!/^[a-z0-9]{8}$/.test(shortId)) return null;
  const supabase = await createClient();
  const { data: post, error } = await supabase
    .from("found_posts")
    .select(MY_COLUMNS)
    .eq("finder_id", userId)
    .eq("short_id", shortId)
    .maybeSingle();
  if (error) throw error;
  if (!post) return null;
  // Rule: the finder sees the hidden answer; RLS lets nobody else read it.
  const { data: secret } = await supabase
    .from("found_post_secrets")
    .select("answer")
    .eq("found_post_id", post.id)
    .maybeSingle();
  return { post: post as MyPost, answer: secret?.answer ?? null };
});

/**
 * A photo URL the finder can open. Public photos use the bucket URL; ID-card
 * photos sit in the private bucket and get a short-lived signed URL, which the
 * storage policy allows only for the finder's own folder.
 */
export async function myPhotoUrl(post: Pick<MyPost, "photo_is_private">, path: string | null): Promise<string | null> {
  if (!path) return null;
  if (!post.photo_is_private) return photoUrl(path);
  const supabase = await createClient();
  const { data } = await supabase.storage.from(PRIVATE_PHOTO_BUCKET).createSignedUrl(path, 60 * 10);
  return data?.signedUrl ?? null;
}

export { PHOTO_BUCKET, PRIVATE_PHOTO_BUCKET };
