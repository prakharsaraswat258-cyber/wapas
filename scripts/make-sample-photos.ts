// Draws the dev-only sample item photos in tests/fixtures (no faces, no people).
// Each item gets a full photo (1600 x 1200) and a thumbnail (480 x 360), the same
// sizes the phone makes in phase 04. Run once with: npx tsx scripts/make-sample-photos.ts
import { chromium } from "@playwright/test";

const FLOOR = `
  <rect width="400" height="300" fill="#d9d4c7"/>
  <rect y="210" width="400" height="90" fill="#c9c2b2"/>
  <path d="M0 210h400" stroke="#b9b19f" stroke-width="2"/>`;

const shadow = (cx: number, rx: number) =>
  `<ellipse cx="${cx}" cy="238" rx="${rx}" ry="10" fill="#000" opacity=".14"/>`;

const items: Record<string, string> = {
  "water-bottle": `${shadow(200, 46)}
    <rect x="164" y="70" width="72" height="168" rx="22" fill="#2f6f8f"/>
    <rect x="164" y="120" width="72" height="54" fill="#28617d"/>
    <rect x="178" y="40" width="44" height="36" rx="8" fill="#3b4a46"/>
    <rect x="182" y="132" width="30" height="22" rx="4" fill="#e9e4d8" transform="rotate(-8 197 143)"/>
    <circle cx="196" cy="143" r="6" fill="#4f8a3c"/>
    <path d="M222 80v140" stroke="#fff" stroke-width="6" opacity=".18" stroke-linecap="round"/>`,
  earphones: `${shadow(200, 70)}
    <rect x="140" y="150" width="120" height="84" rx="38" fill="#f2f1ec"/>
    <path d="M140 188h120" stroke="#c9c7bf" stroke-width="3"/>
    <circle cx="200" cy="206" r="4" fill="#7cc06a"/>
    <path d="M118 236c10-30 24-34 30-60" stroke="#f2f1ec" stroke-width="10" stroke-linecap="round" fill="none"/>
    <circle cx="150" cy="170" r="13" fill="#f2f1ec"/>`,
  umbrella: `${shadow(200, 120)}
    <path d="M80 200c10-70 230-70 240 0z" fill="#2c3e3a"/>
    <path d="M80 200c20-14 40-14 60 0 20-14 40-14 60 0 20-14 40-14 60 0 20-14 40-14 60 0" fill="#d9d4c7"/>
    <path d="M200 132v96c0 14 20 14 20 0" stroke="#5a463a" stroke-width="7" fill="none" stroke-linecap="round"/>`,
  bag: `${shadow(200, 80)}
    <path d="M150 80c0-30 100-30 100 0" stroke="#3d5a40" stroke-width="10" fill="none"/>
    <rect x="128" y="78" width="144" height="160" rx="34" fill="#4c7351"/>
    <rect x="150" y="150" width="100" height="70" rx="16" fill="#3d5f42"/>
    <path d="M160 160h80" stroke="#9fb7a2" stroke-width="3"/>
    <rect x="190" y="152" width="20" height="8" rx="3" fill="#c9c2b2"/>`,
  keys: `${shadow(200, 60)}
    <circle cx="180" cy="170" r="32" fill="none" stroke="#9aa3a1" stroke-width="7"/>
    <path d="M200 194l58 40" stroke="#a7aeac" stroke-width="16" stroke-linecap="round"/>
    <path d="M238 220l10-10M250 228l8-8" stroke="#a7aeac" stroke-width="8"/>
    <path d="M160 196l-30 44" stroke="#8e9694" stroke-width="14" stroke-linecap="round"/>
    <rect x="196" y="118" width="40" height="30" rx="10" fill="#3f7f8c" transform="rotate(18 216 133)"/>`,
  charger: `${shadow(200, 80)}
    <rect x="150" y="160" width="76" height="62" rx="12" fill="#f4f3ee"/>
    <rect x="226" y="176" width="20" height="10" rx="3" fill="#9aa3a1"/>
    <rect x="226" y="196" width="20" height="10" rx="3" fill="#9aa3a1"/>
    <path d="M150 196c-40 0-40 40-80 30" stroke="#f4f3ee" stroke-width="8" fill="none" stroke-linecap="round"/>
    <path d="M188 172v38" stroke="#d6d4cc" stroke-width="3"/>`,
  phone: `${shadow(200, 54)}
    <rect x="160" y="64" width="84" height="170" rx="16" fill="#1d2b2a" transform="rotate(-10 202 149)"/>
    <rect x="168" y="76" width="68" height="146" rx="10" fill="#3a5a6a" transform="rotate(-10 202 149)"/>
    <circle cx="190" cy="104" r="12" fill="#5f8a6a" transform="rotate(-10 202 149)"/>`,
  hoodie: `${shadow(200, 110)}
    <path d="M120 236c0-60 10-120 80-130 70 10 80 70 80 130z" fill="#5d6f8a"/>
    <path d="M170 110c0 30 60 30 60 0" stroke="#4b5b73" stroke-width="10" fill="none"/>
    <rect x="164" y="176" width="72" height="34" rx="10" fill="#51627c"/>
    <path d="M190 120v34M210 120v34" stroke="#e9e4d8" stroke-width="3"/>`,
};

async function main() {
  const browser = await chromium.launch();
  for (const [name, art] of Object.entries(items)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="100%" height="100%">${FLOOR}${art}</svg>`;
    for (const [suffix, width, height, quality] of [
      ["", 1600, 1200, 78],
      ["-thumb", 480, 360, 72],
    ] as const) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.setContent(`<body style="margin:0">${svg}</body>`);
      await page.screenshot({ path: `tests/fixtures/sample-${name}${suffix}.jpg`, type: "jpeg", quality });
      await page.close();
    }
    console.log(`Drew sample-${name}`);
  }
  await browser.close();
}

main();
