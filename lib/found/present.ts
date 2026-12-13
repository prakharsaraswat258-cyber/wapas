// Pure text for found posts: status lines, page state and share text.
import { formatShortDate, timeAgo } from "@/lib/format/time";
import { isOpen } from "@/lib/rules/time";

export const ID_CARD_SLUG = "id-card";

type PostLike = { status: string; closes_at: string; found_at: string; id_initial: string | null };
type Named = { name: string };

/** One line under a card or photo: where the item is now. */
export function statusLine(post: { status: string }, block: Named, desk: Named | null): string {
  switch (post.status) {
    case "at_desk":
      return desk ? `At ${desk.name}` : `At a desk in ${block.name}`;
    case "left_in_place":
      return "Left where found";
    default:
      return "With the finder";
  }
}

/** What the item page shows, from the status table in the phase plan. */
export type PageState = "open" | "claimed" | "returned" | "closed";

export function pageState(post: PostLike, now: Date): PageState {
  if (isOpen(post, now)) return "open";
  if (post.status === "claimed") return "claimed";
  if (post.status === "returned") return "returned";
  // returned_unconfirmed, unclaimed_closed, or an open status past closes_at.
  return "closed";
}

/** The item's name on cards and pages: the finder's words, else the category. */
export function itemTitle(post: { item_name?: string | null }, category: { slug: string; name: string }): string {
  if (category.slug === ID_CARD_SLUG) return "ID card";
  return post.item_name?.trim() || category.name;
}

/** Where it was found, for tags and titles: the typed spot when it was "Somewhere else". */
export function placeName(post: { room_spot: string | null }, block: { slug: string; name: string }): string {
  return block.slug === "somewhere-else" && post.room_spot?.trim() ? post.room_spot.trim() : block.name;
}

export function shareTitle(title: string, block: Named): string {
  return `${title} found in ${block.name}`;
}

/** "Found 2 hours ago" within a day, otherwise "Found on 3 Nov". */
function foundWhen(foundAt: string, now: Date): string {
  const diff = now.getTime() - new Date(foundAt).getTime();
  return diff < 24 * 60 * 60 * 1000 ? timeAgo(foundAt, now) : `on ${formatShortDate(foundAt)}`;
}

export function shareDescription(post: PostLike, categorySlug: string, now: Date): string {
  const parts = [`Found ${foundWhen(post.found_at, now)}.`];
  if (categorySlug === ID_CARD_SLUG && post.id_initial) parts.push(`Name starts with ${post.id_initial}.`);
  parts.push("Is it yours? Check on Wapas.");
  return parts.join(" ");
}

export function whatsappShareUrl(title: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`;
}

/** The finder's own view of a post's status (Me → Found by me). */
export function myStatusLine(status: string, deskName: string | null): string {
  switch (status) {
    case "with_finder":
      return "With you";
    case "at_desk":
      return deskName ? `At ${deskName}` : "At a desk";
    case "left_in_place":
      return "Left where found";
    case "claimed":
      return "Claimed";
    case "returned":
      return "Returned";
    case "returned_unconfirmed":
      return "Closed: returned, not confirmed by the owner";
    case "hidden":
      return "Hidden by a moderator";
    default:
      return "Closed";
  }
}
