import type { Metadata } from "next";
import Link from "next/link";
import { Steps, TextPage, TextSection } from "@/components/shell/TextPage";

export const metadata: Metadata = {
  title: "How it works · Wapas",
  description: "Found something? Post it in a minute. Lost something? Look here first.",
};

export default function Page() {
  return (
    <TextPage title="How it works" intro="Returning something takes a minute. Finding yours takes a look.">
      <TextSection title="Found something?">
        <Steps
          steps={[
            { title: "Snap a photo", body: "Just the item. Pick the block and where you found it." },
            { title: "Choose where it waits", body: "Keep it, hand it to a listed desk, or leave it where it was." },
            { title: "Post it", body: "It takes about a minute. The owner can find it straight away." },
          ]}
        />
      </TextSection>
      <TextSection title="Lost something?">
        <Steps
          steps={[
            { title: "Look here first", body: "Filter by the block where you lost it. No sign-up needed to look." },
            { title: "Open the item", body: "See where it is now: with the finder, at a desk, or left where found." },
            { title: "Get it back", body: "At a desk? Bring your ID. With the finder? You'll answer a quick check first." },
          ]}
        />
      </TextSection>
      <p className="text-stone">
        Not sure where to take something?{" "}
        <Link href="/desks" className="text-teal underline underline-offset-4">
          See the desks, block by block
        </Link>
        .
      </p>
    </TextPage>
  );
}
