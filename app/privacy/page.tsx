import type { Metadata } from "next";
import { ComingSoon } from "@/components/shell/ComingSoon";

export const metadata: Metadata = { title: "Privacy · Wapas" };

export default function Page() {
  return <ComingSoon message="Coming before launch." title="Privacy" />;
}
