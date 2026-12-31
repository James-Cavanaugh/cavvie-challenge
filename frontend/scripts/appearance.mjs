// Checks the appearance system and motion in a real browser. It writes to the signed-in account,
// so point it at a disposable database.
//   node scripts/appearance.mjs [baseUrl] [username] [password]
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://127.0.0.1:5000";
const USER = process.argv[3] ?? "sam";
const PASS = process.argv[4] ?? "demo-pass-2027";
const THEMES = ["summit", "flow", "signal", "constellation", "eclipse", "momentum", "focus"];
const problems = [];
const browser = await chromium.launch({ channel: "msedge" });

async function open(options) {
  const ctx = await browser.newContext(options);
  // Counts live contexts, loops and listeners, to catch leaks when themes switch.
  await ctx.addInitScript(() => {
    const live = { listeners: 0, frames: 0, lost: 0, made: 0 };
    window.__live = live;
    for (const target of [window, document]) {
      const { addEventListener: add, removeEventListener: remove } = target;
      target.addEventListener = function (...a) { if (["pointermove", "resize", "cavvie:pulse", "visibilitychange"].includes(a[0])) live.listeners++; return add.apply(this, a); };
      target.removeEventListener = function (...a) { if (["pointermove", "resize", "cavvie:pulse", "visibilitychange"].includes(a[0])) live.listeners--; return remove.apply(this, a); };
    }
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) => raf((t) => { live.frames++; fn(t); });
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const c = get.call(this, type, ...rest);
      if (type === "webgl2" && c && !c.__seen) { c.__seen = true; live.made++; this.addEventListener("webglcontextlost", () => live.lost++); }
      return c;
    };
  });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  return page;
}
async function signIn(page) {
  await page.goto(BASE + "/");
  await page.getByLabel("Username").fill(USER);
  await page.getByLabel("Password", { exact: true }).fill(PASS);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator("article").first().waitFor({ timeout: 15000 });
}
const check = (name, ok, extra = "") => {
  console.log(ok ? "ok  " : "FAIL", name, extra);
  if (!ok) problems.push(`${name} ${extra}`);
};
const root = (page) => page.evaluate(() => ({ ...document.documentElement.dataset, volt: getComputedStyle(document.documentElement).getPropertyValue("--volt").trim() }));
const pick = (page, value) => page.locator("label", { has: page.locator(`input[name="${value[0]}"]`) }).nth(value[1]).click();

const desk = await open({ viewport: { width: 1280, height: 800 } });
await signIn(desk);
const count = () => desk.evaluate(async () => (await (await fetch("/api/posts?limit=20")).json()).items.map((p) => p.id).join());
const postsBefore = await count();
await desk.goto(BASE + "/settings/appearance");
await desk.getByRole("radiogroup", { name: "Theme" }).waitFor();

for (const [i, theme] of THEMES.entries()) {
  await pick(desk, ["theme", i]);
  await desk.waitForTimeout(250);
  const now = await root(desk);
  const mounted = await desk.evaluate(() => document.querySelector("[data-ambient]")?.dataset.ambient ?? "focus");
  check(`desktop selects ${theme}`, now.visual === theme && mounted === theme);
}
const settle = async () => {
  await pick(desk, ["theme", 0]);
  await desk.waitForTimeout(1200);
  return desk.evaluate(() => ({ ...window.__live, canvases: document.querySelectorAll("canvas").length }));
};
const first = await settle();
for (let round = 0; round < 5; round++) for (const i of THEMES.keys()) { await pick(desk, ["theme", i]); await desk.waitForTimeout(90); }
const last = await settle();
check("35 more switches leave no extra listeners or canvases", last.listeners === first.listeners && last.canvases === first.canvases, JSON.stringify({ first, last }));
check("every replaced WebGL context was released", last.made - last.lost <= 1, `${last.made} made, ${last.lost} released`);

await desk.locator('label', { has: desk.locator('input[name="palette"]') }).last().click();
await desk.locator('input[type="color"]').fill("#ff66cc");
await desk.waitForTimeout(300);
const custom = await root(desk);
await pick(desk, ["theme", 4]);
await desk.waitForTimeout(1600); // the account save is debounced
await desk.reload();
const early = await root(desk);
await desk.getByRole("radiogroup", { name: "Theme" }).waitFor();
const reloaded = await root(desk);
check("custom accent and theme survive reload", reloaded.visual === "eclipse" && reloaded.volt === custom.volt && early.volt === custom.volt, custom.volt);
check("theme changes left posts alone", (await count()) === postsBefore);

const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await signIn(phone);
const synced = await root(phone);
check("a second device gets the account's look", synced.visual === "eclipse" && synced.volt === custom.volt);
await phone.goto(BASE + "/settings/appearance");
for (const [i, theme] of THEMES.entries()) {
  await phone.locator("label", { has: phone.locator('input[name="theme"]') }).nth(i).tap();
  await phone.waitForTimeout(150);
  check(`phone selects ${theme}`, (await root(phone)).visual === theme);
}

const calm = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
await signIn(calm);
await calm.goto(BASE + "/settings/appearance");
await pick(calm, ["theme", 0]);
await calm.waitForTimeout(1500);
const f0 = await calm.evaluate(() => window.__live.frames);
await calm.mouse.move(600, 300, { steps: 10 });
await calm.waitForTimeout(1000);
const f1 = await calm.evaluate(() => window.__live.frames);
check("reduced motion stops every frame loop", f1 - f0 <= 3, `${f1 - f0} frames in 1s`);

// Live activity from someone else reaches the constellation, and a goal check-in celebrates.
await desk.goto(BASE + "/community");
await desk.getByRole("region", { name: "Group constellation" }).waitFor();
await desk.waitForTimeout(1500);
await desk.evaluate(() => window.addEventListener("cavvie:activity", () => (window.__activity = true)));
await phone.goto(BASE + "/log/weight");
await phone.getByRole("button", { name: "Save weigh-in" }).click();
await desk.waitForFunction(() => window.__activity, null, { timeout: 8000 }).then(() => check("new activity pulses the constellation", true), () => check("new activity pulses the constellation", false));
await desk.getByRole("button", { name: /^Rosa Delgado/ }).click();
await desk.getByRole("link", { name: "Profile", exact: true }).click();
await desk.waitForURL(/\/u\/rosa/);
check("a member opens their profile", true);

// Workout: reorder and remove exercises.
await desk.goto(BASE + "/log/workout");
await desk.getByRole("button", { name: /Push day/ }).click();
const names = () => desk.locator("section > header h2").allTextContents();
await desk.waitForTimeout(500);
const order = await names();
await desk.getByRole("button", { name: `Options for ${order[0]}` }).click();
await desk.getByRole("button", { name: "Move down" }).click();
await desk.waitForTimeout(700);
const moved = await names();
check("exercises reorder", moved[0] === order[1] && moved[1] === order[0], moved.slice(0, 2).join(", "));
await desk.getByRole("button", { name: `Options for ${moved[0]}` }).click();
await desk.getByRole("button", { name: "Remove exercise" }).click();
await desk.waitForTimeout(700);
check("removing an exercise finishes its exit", (await names()).length === order.length - 1);
check("closed sheets leave no open dialog", (await desk.locator("dialog[open]").count()) === 0);

await browser.close();
console.log(problems.length ? `\nProblems:\n${problems.join("\n")}` : "\nNo problems.");
process.exitCode = problems.length ? 1 : 0;
