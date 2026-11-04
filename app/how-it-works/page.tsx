import type { Metadata } from "next";
import { ComingSoon } from "@/components/shell/ComingSoon";

export const metadata: Metadata = { title: "How it works · Wapas" };

export default function Page() {
  return <ComingSoon title="How it works" />;
}
