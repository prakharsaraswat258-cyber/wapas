import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { INDEPENDENCE_LINE } from "@/components/shell/MoreLinks";
import { getReferenceData } from "@/lib/found/data";
import { siteUrl } from "@/lib/site";
import "./poster.css";

// Printable block poster (not linked from the app). A4, teal, edge to edge
// from Chrome's print dialog. The QR opens the post form with the block
// already picked. Promise 6: the independence line, no LPU logo or colours.

export const metadata: Metadata = {
  title: "Poster · Wapas",
  robots: { index: false, follow: false },
};

export default async function PosterPage({ params }: PageProps<"/poster/[blockSlug]">) {
  const { blockSlug } = await params;
  const [{ blocks }, site] = await Promise.all([getReferenceData(), siteUrl()]);
  const block = blocks.find((b) => b.slug === blockSlug);
  if (!block) notFound();

  const target = `${site}/found/new?block=${encodeURIComponent(block.slug)}`;
  // Ink on white, with the standard quiet zone, so any phone camera reads it.
  const qr = await QRCode.toString(target, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    color: { dark: "#13201dff", light: "#ffffffff" },
  });
  const host = new URL(site).host;

  return (
    <div className="poster-sheet">
      <article className="poster" aria-label={`Poster for ${block.name}`}>
        <p className="poster-wordmark">wapas</p>

        <div className="poster-tag">
          <span className="poster-tag-hole" aria-hidden="true" />
          {block.name}
        </div>

        <h1 className="poster-headline">
          Found something here?
          <br />
          Scan, snap, done.
        </h1>

        <div className="poster-qr-card">
          <div className="poster-qr" role="img" aria-label={`QR code for ${target}`} dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="poster-qr-caption">Point your phone camera here.</p>
        </div>

        <p className="poster-free">Free. Takes about a minute.</p>
        <p className="poster-steps">The owner proves it&apos;s theirs before you hand it over. No phone numbers shared.</p>

        <footer className="poster-foot">
          <span className="poster-url">{host}</span>
          <span>{INDEPENDENCE_LINE}</span>
        </footer>
      </article>
      <p className="poster-hint">Print from Chrome: A4, margins None, background graphics on.</p>
    </div>
  );
}
