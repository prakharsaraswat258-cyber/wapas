// Draws the home-screen icons in public/icons from the tag icon (app/icon.svg).
// Run once with: npx tsx scripts/make-app-icons.ts
// - icon-192.png, icon-512.png: rounded teal square, for "any".
// - icon-maskable-512.png: full-bleed teal, tag inside the 80% safe zone.
// - badge-96.png: the tag alone, white on transparent (Android status bar).
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const TEAL = "#0f5e54";
const PAPER = "#f7f6f1";

const tag = (stroke: string) => `
  <g transform="translate(4 4) rotate(-12 12 12)" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 12 8.2 6.2A1 1 0 0 1 8.9 6H20a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H8.9a1 1 0 0 1-.7-.2Z"/>
    <circle cx="8.6" cy="12" r="1.4"/>
  </g>`;

const icons: { file: string; size: number; svg: string }[] = [
  {
    file: "icon-192.png",
    size: 192,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${TEAL}"/>${tag(PAPER)}</svg>`,
  },
  {
    file: "icon-512.png",
    size: 512,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${TEAL}"/>${tag(PAPER)}</svg>`,
  },
  {
    // Launchers crop maskable icons to a circle or squircle: keep the tag
    // well inside the middle 80%.
    file: "icon-maskable-512.png",
    size: 512,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${TEAL}"/><g transform="translate(16 16) scale(.62) translate(-16 -16)">${tag(PAPER)}</g></svg>`,
  },
  {
    file: "badge-96.png",
    size: 96,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${tag("#ffffff")}</svg>`,
  },
];

async function main() {
  mkdirSync("public/icons", { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const icon of icons) {
      const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } });
      await page.setContent(
        `<html><body style="margin:0;background:transparent">${icon.svg.replace("<svg ", `<svg width="${icon.size}" height="${icon.size}" `)}</body></html>`,
      );
      await page.screenshot({ path: `public/icons/${icon.file}`, omitBackground: true });
      await page.close();
      console.log(`public/icons/${icon.file}`);
    }
  } finally {
    await browser.close();
  }
}

void main();
