import type { Metadata } from "next";
import { TextPage, TextSection } from "@/components/shell/TextPage";

export const metadata: Metadata = {
  title: "About · Wapas",
  description: "A lost-and-found for the LPU campus, made by a student.",
};

export default function Page() {
  return (
    <TextPage title="About Wapas">
      <TextSection title="Why it exists">
        <p>
          Things go missing on campus every day: bottles, earphones, ID cards, chargers. Most of them
          are found by someone who would happily give them back, if it were quick.
        </p>
        <p>Wapas makes it quick. Post what you found in about a minute, and owners know where to look.</p>
      </TextSection>
      <TextSection title="Who made it">
        <p>Wapas is an independent project by Prakhar, a student at LPU, Phagwara.</p>
        <p>
          It is not run by the university. It is not affiliated with or endorsed by Lovely Professional
          University.
        </p>
      </TextSection>
      <TextSection title="What it keeps">
        <p>
          As little as it can: your first name and email when you sign in. No phone numbers, no
          registration numbers.
        </p>
      </TextSection>
    </TextPage>
  );
}
