import type { Metadata } from "next";
import { ComingSoon } from "@/components/shell/ComingSoon";

export const metadata: Metadata = { title: "Lost something? · Wapas" };

export default function Page() {
  return <ComingSoon title="Lost something?" />;
}
