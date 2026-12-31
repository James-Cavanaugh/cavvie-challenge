// Layout QA: every route at five widths, against the running Flask server (python run.py).
// Fails if any page scrolls sideways or logs an error. Signs in once as the demo admin.
// Usage: node scripts/qa.mjs [baseUrl] [username] [password]
import { chromium } from "playwright";

const BASE = process.argv[2] ?? process.env.BASE_URL ?? "http://127.0.0.1:5000";
const USER = process.argv[3] ?? "sam";
const PASS = process.argv[4] ?? "demo-pass-2027";
const ROUTES = [
  "/", "/?type=workout", "/log", "/log?group=food", "/log/workout", "/log/stretch", "/log/weight", "/log/meal",
  "/log/calories", "/progress", "/calendar", "/calendar?who=rosa", "/calendar?view=week", "/calendar?who=all", "/calendar?who=all&view=week", "/chat", "/me", "/u/rosa", "/notifications",
  "/search?q=bench", "/settings", "/settings/appearance", "/community", "/admin",
];
const WIDTHS = [320, 390, 768, 1024, 1440];

const browser = await chromium.launch({ channel: "msedge" });
const problems = [];

// One sign-in, shared by every width (the login endpoint is rate limited).
const login = await browser.newContext();
const lp = await login.newPage();
await lp.goto(BASE + "/");
await lp.getByLabel("Username").fill(USER);
await lp.getByLabel("Password", { exact: true }).fill(PASS);
await lp.getByRole("button", { name: "Sign in" }).click();
await lp.locator("article").first().waitFor({ timeout: 15000 });
const storageState = await login.storageState();
await login.close();

for (const width of WIDTHS) {
  const phone = width < 768;
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, isMobile: phone, hasTouch: phone, reducedMotion: "reduce", storageState });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`${width}px page error: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && problems.push(`${width}px console: ${m.text()}`));
  for (const route of ROUTES) {
    await page.goto(BASE + route);
    // Live updates keep a long-poll open, so "network idle" never comes: wait for content instead.
    await page.locator("main, [role=main], .page").first().waitFor({ timeout: 15000 }).catch(() => undefined);
    await page.waitForTimeout(900);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    if (scroll > width) problems.push(`${width}px ${route}: page is ${scroll}px wide`);
  }
  await ctx.close();
}
await browser.close();
if (problems.length) {
  console.log(problems.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`OK: ${ROUTES.length} routes × ${WIDTHS.length} widths, no sideways scroll, no errors.`);
}
