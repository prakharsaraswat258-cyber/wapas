import type { Metadata } from "next";
import { PostFlow } from "@/components/post/PostFlow";
import { getPostingData } from "@/lib/found/data";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "I found something · Wapas" };

// F-1 Post found item. Poster QRs open /found/new?block={slug}; an unknown slug
// just means no block is pre-picked.
export default async function Page({ searchParams }: PageProps<"/found/new">) {
  const [{ block }, data, site] = await Promise.all([searchParams, getPostingData(), siteUrl()]);
  const slug = typeof block === "string" ? block : null;
  const preBlock = slug ? (data.blocks.find((b) => b.slug === slug) ?? null) : null;

  return (
    <PostFlow
      blocks={data.blocks}
      categories={data.categories}
      desks={data.desks}
      preBlockId={preBlock?.id ?? null}
      siteUrl={site}
    />
  );
}
