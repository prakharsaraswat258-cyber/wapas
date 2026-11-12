import type { Metadata } from "next";
import Link from "next/link";
import { GrievanceOfficer, LastUpdated } from "@/components/shell/Grievance";
import { TextPage, TextSection } from "@/components/shell/TextPage";
import { INDEPENDENCE_LINE } from "@/components/shell/Footer";

export const metadata: Metadata = {
  title: "Privacy · Wapas",
  description: "What Wapas keeps, why, who sees it and how to delete it.",
};

// Draft, not legal advice (DPDP Act 2023, CHECK C1). The founder has a
// professional review it before launch (phase 13, plans/STATUS.md).
export default function Page() {
  return (
    <TextPage title="Privacy" intro="Wapas keeps as little as it can, and only to get things back to their owners.">
      <LastUpdated />

      <TextSection title="What we keep, and why">
        <ul className="list-disc pl-6">
          <li>
            <strong>Your first name and email</strong>, to sign you in and to send your alerts. Others only ever see your
            first name.
          </li>
          <li>
            <strong>Your age tick</strong> (&ldquo;18 or older, or my parent or guardian is okay&rdquo;) and when you
            ticked it.
          </li>
          <li>
            <strong>Found posts and their photos.</strong> Location data (GPS) and other hidden details are stripped from
            photos on your phone before upload.
          </li>
          <li>
            <strong>Claims, follow-ups and chat messages</strong>, so owners and finders can agree a handover.
          </li>
          <li>
            <strong>Lost reports</strong>, to tell you when something like yours turns up.
          </li>
          <li>
            <strong>Push subscriptions</strong> for the devices where you turned alerts on.
          </li>
          <li>
            <strong>Activity logs</strong> (who did what and when: sign-ins, posts, claims, approvals, reports, bans,
            deletions), to keep Wapas safe and because the law asks for them.
          </li>
          <li>
            <strong>Reports and blocks</strong> you make.
          </li>
        </ul>
      </TextSection>

      <TextSection title="What we never collect">
        <p>
          No phone numbers, registration numbers, course, hostel room or photos of people. Please don&apos;t post them
          either.
        </p>
      </TextSection>

      <TextSection title="Who sees what">
        <ul className="list-disc pl-6">
          <li>Anyone can see found posts: the photo, block, spot and when it was found. ID-card photos stay hidden.</li>
          <li>
            The hidden question&apos;s answer and your lost-report description are only ever shown to the finder reviewing
            your claim. Nobody else sees them.
          </li>
          <li>Chats are between the finder and the owner. Neither sees the other&apos;s email or phone number.</li>
          <li>The founder sees reports, and can look at what was reported to deal with it.</li>
          <li>Lost reports are private. Others only see a count, like &ldquo;2 people are looking for a bottle&rdquo;.</li>
        </ul>
      </TextSection>

      <TextSection title="How long we keep it">
        <ul className="list-disc pl-6">
          <li>Found posts close by 60 days after posting (3 days if left where found).</li>
          <li>Lost reports last 30 days, unless you choose to keep looking.</li>
          <li>Activity logs are kept for at least 1 year.</li>
          <li>Everything else stays until you delete it or your account.</li>
        </ul>
      </TextSection>

      <TextSection title="Deleting your account">
        <p>
          Go to Me → Settings → Delete my account. Your posts and their photos, lost reports, claims, chats and points
          are deleted. Returns you were part of stay only as a number in the campus total, with no name on them.
          Activity logs are kept for at least a year, as the law asks.
        </p>
      </TextSection>

      <TextSection title="Services we use">
        <ul className="list-disc pl-6">
          <li>Hosting: the website runs on a web host (Vercel or Cloudflare).</li>
          <li>Database, photos and sign-in: Supabase.</li>
          <li>Email: Google (Gmail) sends sign-in codes and alerts. Google sign-in, if you use it.</li>
          <li>Push alerts: your browser&apos;s own push service (from Google, Apple or Mozilla).</li>
        </ul>
        <p>We don&apos;t sell your data or use it for ads.</p>
      </TextSection>

      <TextSection title="Questions or complaints">
        <p>
          Contact the grievance officer. Complaints are acknowledged within 24 hours and resolved within 15 days. See also
          the{" "}
          <Link href="/terms" className="text-teal underline underline-offset-4">
            Terms
          </Link>
          .
        </p>
        <GrievanceOfficer />
        <p className="text-small text-stone">{INDEPENDENCE_LINE}</p>
      </TextSection>
    </TextPage>
  );
}
