// Records what the animations really look like: every frame the browser painted, with its time.
// Also measures frame pacing with the CPU slowed down. Edge only. Reads data; it posts nothing.
// Usage: node scripts/motion.mjs [baseUrl] [password] [cpuSlowdown=1] [width=1280] [--no-gpu]
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const BASE = args[0] ?? "http://127.0.0.1:5055";
const PASS = args[1] ?? "demo-pass-2027";
const SLOW = Number(args[2] ?? 1);
const WIDTH = Number(args[3] ?? 1280);
const NO_GPU = process.argv.includes("--no-gpu");
const OUT = `screenshots/motion/${WIDTH}${SLOW > 1 ? `-cpu${SLOW}` : ""}${NO_GPU ? "-nogpu" : ""}`;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "msedge", args: NO_GPU ? ["--disable-gpu"] : [] });
const context = await browser.newContext({ viewport: { width: WIDTH, height: 860 }, hasTouch: WIDTH < 700, isMobile: WIDTH < 700 });
const page = await context.newPage();
await page.goto(BASE);
await page.getByLabel("Username").fill("sam");
await page.getByLabel("Password", { exact: true }).fill(PASS);
await page.getByRole("button", { name: "Sign in" }).click();
await page.locator("article").first().waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
const cdp = await context.newCDPSession(page);
if (SLOW > 1) {
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: SLOW });
  await page.waitForTimeout(9000); // the background needs a moment to notice and step down
}

const RECORD = SLOW === 1 && !NO_GPU;
const rows = [];
async function record(name, act, ms = 700) {
  const frames = [];
  const onFrame = ({ data, metadata, sessionId }) => {
    frames.push([metadata.timestamp * 1000, data]);
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => undefined);
  };
  if (RECORD) {
    cdp.on("Page.screencastFrame", onFrame);
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 70, maxWidth: 640, everyNthFrame: 1 });
  }
  await page.evaluate(() => {
    const w = window;
    w.__t = [];
    w.__on = true;
    const tick = (t) => {
      w.__t.push(t);
      if (w.__on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const start = Date.now();
  await act();
  await page.waitForTimeout(ms);
  const t = await page.evaluate(() => ((window.__on = false), window.__t));
  if (RECORD) {
    await cdp.send("Page.stopScreencast");
    cdp.off("Page.screencastFrame", onFrame);
    frames.filter(([at]) => at >= start - 40).forEach(([at, data]) => writeFileSync(`${OUT}/${name}-${String(Math.max(0, Math.round(at - start))).padStart(4, "0")}.jpg`, Buffer.from(data, "base64")));
  }
  const gaps = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b);
  rows.push({ name, frames: gaps.length, "median ms": +gaps[gaps.length >> 1]?.toFixed(1), "p95 ms": +gaps[Math.floor(gaps.length * 0.95)]?.toFixed(1), "worst ms": +gaps.at(-1)?.toFixed(0), "over 50 ms": gaps.filter((g) => g > 50).length });
}
const click = (l) => l.evaluate((el) => el.click()); // no pointer travel in the recording

await record("scroll", () => page.evaluate(() => scrollTo({ top: 1600, behavior: "smooth" })), 1000);
await page.evaluate(() => scrollTo(0, 0));
await page.waitForTimeout(400);
const card = page.locator("article[data-post]").first();
await record("comments-open", () => click(card.getByRole("button", { name: /Show comments/ })));
await record("comments-close", () => click(card.getByRole("button", { name: /Hide comments/ })));
await record("reaction-picker", () => click(card.getByRole("button", { name: /reaction/ }).last()));
await record("post-open", () => click(card.locator("h3 a")));
await record("post-back", () => click(page.getByRole("button", { name: "Back" })));
await record("filter", () => click(page.getByRole("button", { name: "Stretches" })));
await page.goto(`${BASE}/log`);
await page.getByText("Quick log").waitFor();
await page.waitForTimeout(900);
await record("log-to-food", () => click(page.getByRole("radio", { name: "Food" })));
await record("log-open-meal", () => click(page.getByRole("link", { name: /^Meal/ })));
await record("log-back", () => click(page.getByRole("button", { name: "Back" })));
await page.goto(`${BASE}/log/workout`);
await page.waitForTimeout(900);
const over = page.getByRole("button", { name: "Start over" });
if (await over.count()) await over.click();
await page.getByRole("list", { name: "Routines" }).getByRole("button").first().click();
await page.waitForTimeout(700);
await record("set-done", () => click(page.getByRole("button", { name: /set 1.*done|Mark set 1|complete/i }).first()));
await record("workout-finish", () => click(page.getByRole("button", { name: "Finish", exact: true })));
await record("workout-finish-back", () => click(page.getByRole("button", { name: "Back" })));
await page.goto(`${BASE}/chat`);
await page.waitForTimeout(1200);
await record("chat-menu", () => click(page.getByRole("button", { name: "React and more" }).last()));
await page.goto(`${BASE}/community`);
await page.waitForTimeout(300);
await record("group", async () => undefined, 1200);
await page.goto(`${BASE}/progress`);
await page.waitForTimeout(150);
await record("progress", async () => undefined, 1500);
console.log(`CPU ×${SLOW}${NO_GPU ? ", no GPU" : ""}, ${WIDTH} wide`);
console.table(rows);
await browser.close();
