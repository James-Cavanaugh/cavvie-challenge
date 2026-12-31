// Renders public/icon.svg to the PNG sizes the web manifest and iOS need.
// Run with `node scripts/icons.mjs` after changing the SVG.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const svg = readFileSync(new URL("../public/icon.svg", import.meta.url), "utf8");
const targets = [
  { file: "icon-192.png", size: 192, pad: 0 },
  { file: "icon-512.png", size: 512, pad: 0 },
  // Maskable: the mark sits in the inner 80% safe zone on a full-bleed ground.
  { file: "icon-maskable-512.png", size: 512, pad: 0.1 },
  { file: "apple-touch-icon.png", size: 180, pad: 0 },
];

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
for (const t of targets) {
  const inner = Math.round(t.size * (1 - t.pad * 2));
  // iOS and maskable icons get their shape from the OS: draw them square.
  const markup = t.pad || t.file.startsWith("apple") ? svg.replace('rx="16"', 'rx="0"') : svg;
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(
    `<html><body style="margin:0;background:${t.pad || t.file.startsWith("apple") ? "#d4ea4f" : "transparent"};display:grid;place-items:center;width:${t.size}px;height:${t.size}px">` +
      `<div style="width:${inner}px;height:${inner}px">${markup.replace("<svg ", `<svg width="${inner}" height="${inner}" `)}</div></body></html>`,
  );
  const buf = await page.screenshot({ omitBackground: !t.pad && !t.file.startsWith("apple"), clip: { x: 0, y: 0, width: t.size, height: t.size } });
  writeFileSync(new URL(`../public/${t.file}`, import.meta.url), buf);
  console.log("wrote", t.file);
}
await browser.close();
