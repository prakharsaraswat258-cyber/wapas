import type { Metadata } from "next";
import Link from "next/link";
import { GrievanceOfficer, LastUpdated } from "@/components/shell/Grievance";
import { TextPage, TextSection } from "@/components/shell/TextPage";

export const metadata: Metadata = {
  title: "Safety · Wapas",
  description: "How to hand things back safely on campus.",
};

export default function Page() {
  return (
    <TextPage title="Staying safe" intro="A few simple habits keep every handover easy.">
      <LastUpdated />

      <TextSection title="Meet in public, or use a desk">
        <p>
          Meet on campus, in daytime, somewhere busy. Or hand the item to a{" "}
          <Link href="/desks" className="text-teal underline underline-offset-4">
            listed desk
          </Link>{" "}
          and let the owner collect it there.
        </p>
      </TextSection>
      <TextSection title="Keep your number to yourself">
        <p>
          Agree the time and place in the Wapas chat. It shows first names only, so you don&apos;t need to share your
          phone number or email.
        </p>
      </TextSection>
      <TextSection title="Valuables go to security">
        <p>
          Found a phone, wallet, laptop or ID card? A security post is the safest place for it. The owner brings their ID
          and the desk decides.
        </p>
      </TextSection>
      <TextSection title="Never pay to get something back">
        <p>
          Nobody should ask you for money to get your item back. Returning things on Wapas is always free. If anyone asks
          you for money, don&apos;t pay. Report them with &ldquo;Scam / asking for money&rdquo;.
        </p>
      </TextSection>
      <TextSection title="Report or block">
        <p>
          Something wrong? Tap <strong>Report</strong> on a post, a claim or a chat message, or use{" "}
          <strong>Report or block</strong> at the top of a chat. The founder looks at every report within 24 hours. A post
          with 3 reports hides itself until it&apos;s checked.
        </p>
        <p>
          <strong>Block</strong> someone and they can&apos;t message you or claim your items, and any chat between you
          closes.
        </p>
      </TextSection>
      <TextSection title="Stolen is not lost">
        <p className="text-alert">
          Wapas is for lost items. If something was stolen, report it to campus security or the police.
        </p>
      </TextSection>
      <TextSection title="Need help?">
        <p>Contact the grievance officer. Complaints are acknowledged within 24 hours.</p>
        <GrievanceOfficer />
      </TextSection>
    </TextPage>
  );
}
