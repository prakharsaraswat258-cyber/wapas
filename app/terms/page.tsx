import type { Metadata } from "next";
import Link from "next/link";
import { GrievanceOfficer, LastUpdated } from "@/components/shell/Grievance";
import { TextPage, TextSection } from "@/components/shell/TextPage";
import { INDEPENDENCE_LINE } from "@/components/shell/Footer";

export const metadata: Metadata = {
  title: "Terms · Wapas",
  description: "The simple rules for using Wapas, the student lost-and-found for the LPU campus.",
};

// Draft, not legal advice (IT Rules 2021 C2, Contract Act s.71 C3). The founder
// has a professional review it before launch (phase 13, plans/STATUS.md).
export default function Page() {
  return (
    <TextPage title="Terms" intro="The short version: be honest, be kind, and give things back.">
      <LastUpdated />

      <TextSection title="What Wapas is">
        <p>
          Wapas helps people on the LPU campus in Phagwara hand back things they find. It is an independent project made by
          a student. {INDEPENDENCE_LINE}
        </p>
        <p>By using Wapas you agree to these terms. If you don&apos;t agree, please don&apos;t use it.</p>
      </TextSection>

      <TextSection title="Free, and never about money">
        <p>Wapas is free. It never handles money and never asks you to pay.</p>
        <p>
          Points and badges are a thank-you for real returns. They have no cash value, can&apos;t be swapped for anything
          and can&apos;t be transferred to anyone else.
        </p>
        <p>Nobody may ask for money, a reward or a favour to give something back.</p>
      </TextSection>

      <TextSection title="If you find something">
        <p>
          Take reasonable care of it while you have it. Give it back only to its owner (after they answer your question)
          or hand it to a{" "}
          <Link href="/desks" className="text-teal underline underline-offset-4">
            listed desk
          </Link>
          . Under Indian law, a person who finds goods and takes them into their care has the same duty as someone
          looking after goods for another (Indian Contract Act, section 71).
        </p>
        <p>Wapas never takes the item. It only helps the two of you meet, or points you to a desk.</p>
      </TextSection>

      <TextSection title="Not for theft">
        <p className="text-alert">
          Wapas is for lost items. If something was stolen, report it to campus security or the police. Theft posts
          are removed.
        </p>
      </TextSection>

      <TextSection title="Using Wapas fairly">
        <p>Please don&apos;t:</p>
        <ul className="list-disc pl-6">
          <li>post things you didn&apos;t find, or claim things that aren&apos;t yours</li>
          <li>post photos showing people&apos;s faces, ID numbers or private messages</li>
          <li>be abusive, threatening or sexual, or pretend to be someone else</li>
          <li>ask for money, or try to scam anyone</li>
          <li>share someone else&apos;s phone number, email or other personal details</li>
        </ul>
        <p>
          Anyone can report a post, a claim, a chat message or a person. The reasons are: fake post, personal data in
          photo, abusive, scam or asking for money, and other. A post with 3 reports from different people is hidden
          until it&apos;s checked. You can also block someone, so they can&apos;t message you or claim your items.
        </p>
      </TextSection>

      <TextSection title="Removing content and bans">
        <p>
          Content that is sexual, threatening or impersonates someone is removed within 24 hours of a complaint. Other
          content that breaks these terms may be hidden or removed.
        </p>
        <p>
          Breaking these terms can get an account banned, and a banned email can&apos;t sign up again. Asking for money:
          the first time is a warning, the second time a ban. A return reported as fake loses its points.
        </p>
      </TextSection>

      <TextSection title="Under 18">
        <p>If you&apos;re under 18, you need a parent&apos;s or guardian&apos;s okay to use Wapas.</p>
      </TextSection>

      <TextSection title="Your account">
        <p>
          You can delete your account at any time in Me → Settings. See{" "}
          <Link href="/privacy" className="text-teal underline underline-offset-4">
            Privacy
          </Link>{" "}
          for what that removes.
        </p>
      </TextSection>

      <TextSection title="Complaints and the grievance officer">
        <p>
          For a complaint about content, an account or these terms, contact the grievance officer. Complaints are
          acknowledged within 24 hours and resolved within 15 days.
        </p>
        <GrievanceOfficer />
      </TextSection>
    </TextPage>
  );
}
