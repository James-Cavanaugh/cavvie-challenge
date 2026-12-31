// Visual review captures against the running app (vite dev on :5173 proxying Flask on :5000).
//
//   node scripts/capture.mjs <outDir> [--widths 390,1280] [--routes /,/progress] [--theme summit] [--palette lime] [--full]
//
// Signs in as the demo admin (CAPTURE_USER / CAPTURE_PASS, default sam / demo-pass-2027),
// visits each route at each width, and writes <outDir>/<width>/<name>.png. Console errors are
// collected and printed at the end; the exit code is 1 when any page logged one.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const outDir = path.resolve(args[0] ?? "../screenshots/overhaul/latest");
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const USER = process.env.CAPTURE_USER ?? "sam";
const PASS = process.env.CAPTURE_PASS ?? "demo-pass-2027";
const widths = opt("widths", "390,1280").split(",").map(Number);
const theme = opt("theme");
const palette = opt("palette");
const full = args.includes("--full");
const wait = Number(opt("wait", "900"));

const ALL = [
  ["feed", "/"],
  ["progress", "/progress"],
  ["log", "/log"],
  ["workout", "/log/workout"],
  ["stretch", "/log/stretch"],
  ["meal", "/log/meal"],
  ["weight", "/log/weight"],
  ["calories", "/log/calories"],
  ["chat", "/chat"],
  ["profile", "/me"],
  ["calendar", "/calendar"],
  ["notifications", "/notifications"],
  ["search", "/search?q=bench"],
  ["settings", "/settings"],
  ["appearance", "/settings/appearance"],
  ["admin", "/admin"],
  ["post", "POST"],
  ["community", "/community"],
];
const only = opt("routes");
const routes = only ? ALL.filter(([n, p]) => only.split(",").some((r) => r === n || r === p)) : ALL;

const HEIGHT = (w) => (w <= 390 ? 844 : w <= 768 ? 1024 : w <= 1280 ? 800 : 1080);
const errors = [];

const browser = await chromium.launch({ channel: "msedge" });
for (const width of widths) {
  const ctx = await browser.newContext({
    viewport: { width, height: HEIGHT(width) },
    deviceScaleFactor: width <= 768 ? 2 : 1,
    hasTouch: width <= 768,
    isMobile: width <= 768,
  });
  if (theme || palette) {
    await ctx.addInitScript(
      ([t, p]) => {
        try {
          const cur = JSON.parse(localStorage.getItem("cavvie:appearance") || "{}");
          if (t) cur.theme = t;
          if (p) cur.palette = p;
          localStorage.setItem("cavvie:appearance", JSON.stringify(cur));
        } catch {}
      },
      [theme, palette],
    );
  }
  const page = await ctx.newPage();
  let current = "";
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`${width} ${current}: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`${width} ${current}: ${e.message}`));
  const dir = path.join(outDir, String(width));
  await mkdir(dir, { recursive: true });

  current = "login";
  await page.goto(BASE + "/");
  await page.getByLabel("Username").waitFor();
  await page.waitForTimeout(wait);
  if (!only || only.split(",").includes("login")) await page.screenshot({ path: path.join(dir, "login.png") });
  await page.getByLabel("Username").fill(USER);
  await page.getByLabel("Password", { exact: true }).fill(PASS);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator("#main").waitFor();

  let postId = null;
  for (const [name, route] of routes) {
    current = name;
    let target = route;
    if (route === "POST") {
      if (!postId) {
        const res = await page.request.get(BASE + "/api/posts?limit=5");
        const body = await res.json().catch(() => ({}));
        postId = (body.items ?? body.posts ?? [])[0]?.id;
      }
      if (!postId) continue;
      target = `/post/${postId}`;
    }
    await page.goto(BASE + target);
    // Not "networkidle": the live-update socket keeps a connection open, so it never settles.
    await page.locator("#main h1, #main h2").first().waitFor({ timeout: 8000 }).catch(() => errors.push(`${width} ${name}: page did not render`));
    await page.waitForTimeout(wait);
    await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: full });
  }
  await ctx.close();
}
await browser.close();
console.log(`Saved to ${outDir}`);
if (errors.length) {
  console.log(`Console errors (${errors.length}):\n` + [...new Set(errors)].slice(0, 30).join("\n"));
  process.exitCode = 1;
} else console.log("No console errors.");
