import type { Metadata } from "next";
import { ComingSoon } from "@/components/shell/ComingSoon";

export const metadata: Metadata = { title: "Terms · Wapas" };

export default function Page() {
  return <ComingSoon message="Coming before launch." title="Terms" />;
}
