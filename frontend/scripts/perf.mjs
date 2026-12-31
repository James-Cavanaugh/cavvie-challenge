// Main-thread cost of each theme on the feed, idle and while the pointer moves.
//   node scripts/perf.mjs [baseUrl]
import { chromium } from "playwright";
const BASE = process.argv[2] ?? "http://127.0.0.1:5000";
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.route("**/api/me", (r) => (r.request().method() === "PATCH" ? r.fulfill({ status: 200, json: {} }) : r.continue()));
await page.goto(BASE + "/");
await page.getByLabel("Username").fill("sam");
await page.getByLabel("Password", { exact: true }).fill("demo-pass-2027");
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.locator("article").first().waitFor();
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");
const busy = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "TaskDuration").value;
console.log("GPU:", await page.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"); const e = g?.getExtension("WEBGL_debug_renderer_info"); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : "none"; }));
for (const theme of ["focus", "summit", "flow", "signal", "constellation", "eclipse", "momentum"]) {
  await page.evaluate((t) => localStorage.setItem("cavvie:appearance", JSON.stringify({ theme: t, updatedAt: Date.now() + 1e6 })), theme);
  await page.goto(BASE + "/");
  await page.locator("article").first().waitFor();
  await page.waitForTimeout(3000);
  let t0 = await busy();
  await page.waitForTimeout(3000);
  const idle = ((await busy()) - t0) / 3;
  const fps = page.evaluate(() => new Promise((ok) => { let n = 0; const s = performance.now(); const f = (t) => (t - s > 3000 ? ok(Math.round(n / 3)) : (n++, requestAnimationFrame(f))); requestAnimationFrame(f); }));
  t0 = await busy();
  for (let i = 0; i < 60; i++) { await page.mouse.move(300 + i * 20, 300 + Math.sin(i / 5) * 200); await page.waitForTimeout(40); }
  const moving = ((await busy()) - t0) / 3;
  const shift = await page.evaluate(() => new Promise((ok) => { let v = 0; new PerformanceObserver((l) => l.getEntries().forEach((e) => (v += e.hadRecentInput ? 0 : e.value))).observe({ type: "layout-shift", buffered: true }); setTimeout(() => ok(v.toFixed(3)), 200); }));
  console.log(theme.padEnd(14), `idle ${(idle * 100).toFixed(1)}%`, `pointer ${(moving * 100).toFixed(1)}%`, `${await fps} fps`, `layout shift ${shift}`);
}
await browser.close();
