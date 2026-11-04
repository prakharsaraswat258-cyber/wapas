import type { Metadata } from "next";
import { ComingSoon } from "@/components/shell/ComingSoon";

export const metadata: Metadata = { title: "Desks · Wapas" };

export default function Page() {
  return <ComingSoon title="Desks" />;
}
