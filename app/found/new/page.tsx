import type { Metadata } from "next";
import { ComingSoon } from "@/components/shell/ComingSoon";

export const metadata: Metadata = { title: "I found something · Wapas" };

export default function Page() {
  return <ComingSoon title="I found something" />;
}
