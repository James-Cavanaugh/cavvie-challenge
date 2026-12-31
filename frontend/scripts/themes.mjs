// Captures one route in every visual theme, driving the real settings store.
//   node scripts/themes.mjs <outDir> [--route /] [--width 1920] [--palette lime] [--mode dark] [--themes summit,flow]
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const out = path.resolve(args[0]);
const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const width = Number(opt("width", "1920"));
const route = opt("route", "/");
const themes = opt("themes", "summit,flow,signal,constellation,eclipse,momentum,focus").split(",");
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width, height: width <= 390 ? 844 : width <= 768 ? 1024 : width <= 1280 ? 800 : 1080 } });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(e.message));
// Captures must not overwrite the demo account's saved look.
await page.route("**/api/me", (r) => (r.request().method() === "PATCH" ? r.fulfill({ status: 200, json: {} }) : r.continue()));
await page.goto(BASE + "/");
await page.getByLabel("Username").fill(process.env.CAPTURE_USER ?? "sam");
await page.getByLabel("Password", { exact: true }).fill(process.env.CAPTURE_PASS ?? "demo-pass-2027");
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.locator("#main").waitFor();
for (const theme of themes) {
  await page.evaluate(
    (look) => localStorage.setItem("cavvie:appearance", JSON.stringify({ ...look, updatedAt: Date.now() + 1e6 })),
    { theme, palette: opt("palette", "lime"), mode: opt("mode", "dark"), custom: opt("custom", "#d9e542"), intensity: Number(opt("intensity", "60")) },
  );
  await page.goto(BASE + route);
  await page.locator("#main h1, #main h2").first().waitFor();
  await page.waitForTimeout(2200);
  const state = await page.evaluate(() => ({
    visual: document.documentElement.dataset.visual,
    ambient: document.querySelector("[data-ambient]")?.dataset.ambient ?? "none",
    ready: document.querySelector("[data-ready]")?.dataset.ready ?? "-",
  }));
  console.log(theme, JSON.stringify(state));
  await page.screenshot({ path: path.join(out, `${theme}.png`) });
}
await browser.close();
console.log(errors.length ? "Console errors:\n" + [...new Set(errors)].slice(0, 15).join("\n") : "No console errors.");
if (errors.length) process.exitCode = 1;
