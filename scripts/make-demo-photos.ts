// Draws the demo item photos in demo-photos/ (no people, no faces, no real names
// or numbers). Plain objects on a plain background, at the sizes the phone makes:
// a full photo (1600 x 1200) and a thumbnail (480 x 360).
// Run with: npm run demo:photos
// To use real photos instead, drop <name>.jpg (4:3) into demo-photos/ with the same
// names; seed-demo makes the thumbnail from the same file if <name>-thumb.jpg is missing.
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const BG = `
  <rect width="400" height="300" fill="#e4e2dc"/>
  <rect y="214" width="400" height="86" fill="#d6d3cb"/>`;

// Every demo photo says SAMPLE in its corner, so nobody mistakes a test item for
// a real one in the feed, on the item page or in a chat.
const SAMPLE_TAG = `
  <rect x="12" y="12" width="84" height="26" rx="13" fill="#1d1d1b" opacity=".82"/>
  <text x="54" y="30" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" letter-spacing="1.2" fill="#ffffff">SAMPLE</text>`;

const shadow = (cx: number, rx: number, cy = 240) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="9" fill="#000" opacity=".13"/>`;

export const DEMO_PHOTOS: Record<string, string> = {
  // Steel water bottle, blue, 1 L, with a small leaf sticker.
  "steel-bottle": `${shadow(200, 44)}
    <rect x="166" y="66" width="68" height="174" rx="20" fill="#2d6fa3"/>
    <rect x="166" y="66" width="68" height="174" rx="20" fill="url(#shine)"/>
    <rect x="180" y="38" width="40" height="34" rx="7" fill="#9aa6ab"/>
    <rect x="186" y="30" width="28" height="12" rx="4" fill="#848f94"/>
    <circle cx="200" cy="150" r="13" fill="#f1efe7"/>
    <path d="M194 156c2-10 8-14 14-15-1 8-6 13-14 15z" fill="#4f8a3c"/>
    <defs><linearGradient id="shine" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".0"/><stop offset=".75" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`,
  // White wireless earbuds case, lid closed.
  "earbuds-case": `${shadow(200, 62)}
    <rect x="146" y="150" width="108" height="86" rx="34" fill="#f6f6f2"/>
    <path d="M146 182h108" stroke="#d0cfc8" stroke-width="2.5"/>
    <circle cx="200" cy="204" r="3.5" fill="#8dc77a"/>
    <path d="M160 160c20-8 60-8 80 0" stroke="#fff" stroke-width="5" opacity=".8" stroke-linecap="round" fill="none"/>`,
  // Three keys on a red lanyard.
  "keys-lanyard": `${shadow(210, 80)}
    <path d="M70 120c40-60 120-60 150 10" stroke="#c0312b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <path d="M70 120c-10 40 40 90 150 10" stroke="#a82822" stroke-width="12" fill="none" stroke-linecap="round"/>
    <rect x="212" y="120" width="18" height="26" rx="4" fill="#8b8f8c"/>
    <circle cx="222" cy="168" r="20" fill="none" stroke="#a3a8a6" stroke-width="5"/>
    <path d="M232 186l46 44" stroke="#b9a560" stroke-width="13" stroke-linecap="round"/>
    <path d="M262 214l8-8M272 224l7-7" stroke="#b9a560" stroke-width="6"/>
    <path d="M214 188l-18 52" stroke="#a3a8a6" stroke-width="12" stroke-linecap="round"/>
    <path d="M236 182l58 10" stroke="#8e9694" stroke-width="12" stroke-linecap="round"/>`,
  // Student ID card, fully blurred: no name, photo or number can be read.
  "id-card": `${shadow(200, 92, 236)}
    <g filter="url(#blur)">
      <rect x="112" y="96" width="176" height="128" rx="10" fill="#fbfbf8"/>
      <rect x="112" y="96" width="176" height="26" rx="10" fill="#5f7f86"/>
      <rect x="126" y="134" width="44" height="54" rx="4" fill="#b8c0bd"/>
      <rect x="182" y="138" width="88" height="8" rx="3" fill="#7b8582"/>
      <rect x="182" y="154" width="70" height="7" rx="3" fill="#9aa3a0"/>
      <rect x="182" y="168" width="80" height="7" rx="3" fill="#9aa3a0"/>
      <rect x="126" y="200" width="144" height="12" rx="3" fill="#7b8582"/>
    </g>
    <defs><filter id="blur"><feGaussianBlur stdDeviation="6"/></filter></defs>`,
  // Grey hoodie, folded.
  "hoodie-grey": `${shadow(200, 112)}
    <path d="M100 238c0-58 14-118 100-126 86 8 100 68 100 126z" fill="#8a8f93"/>
    <path d="M160 116c0 34 80 34 80 0" stroke="#767b7f" stroke-width="12" fill="none"/>
    <rect x="160" y="182" width="80" height="36" rx="10" fill="#7f8488"/>
    <path d="M190 122v40M210 122v40" stroke="#e9e7e1" stroke-width="3"/>`,
  // Scientific calculator (no brand drawn).
  calculator: `${shadow(200, 58)}
    <rect x="150" y="54" width="100" height="184" rx="12" fill="#2f3435"/>
    <rect x="162" y="68" width="76" height="34" rx="4" fill="#b9c4a8"/>
    ${Array.from({ length: 6 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => `<rect x="${163 + c * 15}" y="${116 + r * 19}" width="11" height="11" rx="3" fill="${r > 3 ? "#dcdcd6" : "#5a6061"}"/>`).join(""),
    ).join("")}`,
  // Spectacles in an open brown case.
  "spectacles-case": `${shadow(200, 120)}
    <path d="M86 228c0-40 40-56 114-56s114 16 114 56z" fill="#6b4a33"/>
    <path d="M98 226c0-30 34-44 102-44s102 14 102 44z" fill="#8a6447"/>
    <circle cx="160" cy="196" r="26" fill="#cfd8d6" fill-opacity=".55" stroke="#1d1f1f" stroke-width="6"/>
    <circle cx="240" cy="196" r="26" fill="#cfd8d6" fill-opacity=".55" stroke="#1d1f1f" stroke-width="6"/>
    <path d="M186 192c8-8 20-8 28 0" stroke="#1d1f1f" stroke-width="5" fill="none"/>`,
  // Black umbrella, closed, wooden handle.
  "umbrella-black": `${shadow(200, 100)}
    <path d="M110 214l170-120" stroke="#5a4635" stroke-width="5"/>
    <path d="M120 222c30-30 100-90 150-118 6 10 2 20-10 30-40 34-90 74-130 96z" fill="#1f2423"/>
    <path d="M110 214c-14 10-22 26-10 34 10 6 20-2 22-10" stroke="#8a5a34" stroke-width="10" fill="none" stroke-linecap="round"/>
    <path d="M275 98l12-8" stroke="#8f9593" stroke-width="4" stroke-linecap="round"/>`,
  // Pink sipper bottle with a straw lid.
  "sipper-pink": `${shadow(200, 42)}
    <rect x="168" y="86" width="64" height="152" rx="18" fill="#e58fae"/>
    <rect x="172" y="64" width="56" height="30" rx="8" fill="#f4f1ec"/>
    <path d="M214 64v-22" stroke="#f4f1ec" stroke-width="8" stroke-linecap="round"/>
    <rect x="168" y="150" width="64" height="10" fill="#d97c9d"/>`,
  // Wired white earphones.
  "earphones-wired": `${shadow(200, 100)}
    <path d="M120 120c30 60 60 90 80 110 20-20 50-50 80-110" stroke="#f6f6f2" stroke-width="5" fill="none"/>
    <path d="M200 230c0 4 10 0 6-10" stroke="#f6f6f2" stroke-width="5" fill="none"/>
    <circle cx="120" cy="112" r="15" fill="#f6f6f2"/><circle cx="280" cy="112" r="15" fill="#f6f6f2"/>
    <rect x="196" y="222" width="10" height="20" rx="3" fill="#dcdcd6"/>`,
};

async function main() {
  mkdirSync("demo-photos", { recursive: true });
  const browser = await chromium.launch();
  for (const [name, art] of Object.entries(DEMO_PHOTOS)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="100%" height="100%">${BG}${art}${SAMPLE_TAG}</svg>`;
    for (const [suffix, width, height, quality] of [
      ["", 1600, 1200, 80],
      ["-thumb", 480, 360, 74],
    ] as const) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.setContent(`<body style="margin:0">${svg}</body>`);
      await page.screenshot({ path: `demo-photos/${name}${suffix}.jpg`, type: "jpeg", quality });
      await page.close();
    }
    console.log(`Drew demo-photos/${name}`);
  }
  await browser.close();
}

if (process.argv[1]?.includes("make-demo-photos")) void main();
