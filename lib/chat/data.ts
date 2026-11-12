import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { ChatMessage } from "./rules";

// Server reads for the chat (B-1), all with the signed-in user's session. The
// database returns first names only (rule P1) and messages only to the two
// participants of an approved claim (RLS on public.messages).

/** One chat as a participant sees it (get_chat). */
export type Chat = {
  claim_id: string;
  claim_status: string;
  is_finder: boolean;
  other_first_name: string;
  found_post_id: string;
  short_id: string;
  category_id: string;
  block_id: string;
  post_status: string;
  desk_id: string | null;
  photo_path: string | null;
  thumb_path: string | null;
  photo_is_private: boolean;
  /** A3: one of the two blocked the other (the chat is closed). */
  blocked: boolean;
  /** I'm the one who blocked (so I can unblock). */
  i_blocked: boolean;
};

/** One of my open chats, for links in Me (get_my_chats). */
export type MyChat = {
  claim_id: string;
  found_post_id: string;
  is_finder: boolean;
  other_first_name: string;
  unread: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isClaimId(value: string): boolean {
  return UUID.test(value);
}

/** The chat, or null when I'm not one of its two people (the page shows a 404). */
// cache(): the page's existence check and its streamed body share one read per request.
export const getChat = cache(async (claimId: string): Promise<Chat | null> => {
  if (!isClaimId(claimId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_chat", { p_claim_id: claimId });
  if (error) throw error;
  return ((data ?? [])[0] as Chat | undefined) ?? null;
});

export const MESSAGE_COLUMNS = "id, sender_id, body, created_at, read_at";

/** The latest 200 messages, oldest first. Empty once the chat has closed (RLS). */
export async function getMessages(claimId: string): Promise<ChatMessage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("claim_id", claimId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return data.reverse();
}

export async function getMyChats(): Promise<MyChat[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_chats");
  if (error) throw error;
  return (data ?? []) as MyChat[];
}
