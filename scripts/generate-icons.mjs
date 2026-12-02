// Renders the SVG icon sources in web/public into the PNGs the PWA manifest,
// iOS and notifications need. Usage: node scripts/generate-icons.mjs
// (requires Playwright + Chromium; a global install works.)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

// createRequire honours NODE_PATH, so a globally installed Playwright works too.
const { chromium } = createRequire(import.meta.url)("playwright");

const src = (name) => readFileSync(new URL(`../web/public/${name}`, import.meta.url), "utf8");
const out = (name) => new URL(`../web/public/${name}`, import.meta.url).pathname;

const variants = [
  // "any" purpose: rounded icon with transparent corners
  { name: "pwa-192.png", size: 192, svg: "favicon.svg" },
  { name: "pwa-512.png", size: 512, svg: "favicon.svg" },
  // Android adaptive/maskable: full bleed, artwork inside the 80% safe zone
  { name: "maskable-512.png", size: 512, svg: "icon-maskable.svg" },
  // iOS rounds the corners itself
  { name: "apple-touch-icon.png", size: 180, svg: "icon-full.svg" },
  // Notification badge (monochrome silhouette)
  { name: "badge-96.png", size: 96, svg: "badge.svg" },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const v of variants) {
  await page.setViewportSize({ width: v.size, height: v.size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent;width:${v.size}px;height:${v.size}px">${src(v.svg).replace(
      "<svg ",
      `<svg width="${v.size}" height="${v.size}" `,
    )}</body></html>`,
  );
  await page.screenshot({ path: out(v.name), omitBackground: true });
  console.log("wrote", v.name);
}
await browser.close();
