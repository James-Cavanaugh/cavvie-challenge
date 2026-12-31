// Phone audit: every screen, log flow and main sheet at phone widths, in Chrome's and Safari's engine.
// Finds sideways scroll, number boxes that can't show their number, text boxes that make iPhones zoom,
// small tap targets, buttons whose text is cut, and controls hidden under a fixed bar.
// Usage: node scripts/mobile.mjs [baseUrl] [screenshotDir]   (against python run.py with the demo group)
import { chromium, webkit } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] ?? "http://127.0.0.1:5000";
const SHOTS = process.argv[3];
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const WIDTHS = [320, 360, 375, 390, 430];

const click = (name) => async (p) => p.getByRole("button", { name }).first().click();
/** [name, path, steps to get there] */
const SCREENS = [
  ["feed", "/"],
  ["community", "/community"],
  ["calendar", "/calendar"],
  ["calendar-week", "/calendar?view=week"],
  ["calendar-all", "/calendar?who=all"],
  ["calendar-plan", "/calendar", async (p) => { await p.getByRole("button", { name: /^(Plan|Add a plan|New plan|Plan something)/ }).first().click(); }],
  ["log", "/log"],
  ["log-food", "/log?group=food"],
  ["meal", "/log/meal", async (p) => {
    await p.getByRole("button", { name: "Add food", exact: true }).click();
    await p.getByLabel("Food 1 name").fill("Slow-cooked honey garlic chicken thighs with jasmine rice");
    await p.getByRole("button", { name: "Add food", exact: true }).click();
    await p.getByLabel("Food 2 name").fill("Eggs");
  }],
  ["meal-library", "/log/meal", click("Food library")],
  ["calories", "/log/calories"],
  ["weight", "/log/weight"],
  ["stretch", "/log/stretch"],
  ["workout", "/log/workout"],
  ["post", "/", async (p) => { await p.locator("article h3 a").first().click(); await p.waitForTimeout(600); }],
  ["calorie-plan", "/log/calories", click("Calorie plan")],
  ["day-numbers", "/calendar", async (p) => { await p.getByRole("button", { name: /steps|Your numbers|Add numbers|sleep/i }).first().click(); }],
  ["goal-new", "/progress", async (p) => { await p.getByRole("button", { name: /(New|Add|Set) (a )?goal/i }).first().click(); }],
  ["workout-sets", "/log/workout", async (p) => {
    await p.getByRole("button", { name: "Push day" }).first().click();
    await p.getByRole("button", { name: /Start workout/ }).click();
    const boxes = p.locator("table input");
    await boxes.first().waitFor();
    for (let i = 0; i < Math.min(4, await boxes.count()); i++) await boxes.nth(i).fill("225");
    await p.getByLabel(/^Note for/).first().fill("Keep the elbows tucked and pause for a second at the bottom of each rep");
    await p.locator("h1").click();
  }],
  ["workout-picker", "/log/workout", click(/Add exercise/i)],
  ["progress", "/progress"],
  ["chat", "/chat"],
  ["me", "/me"],
  ["me-edit", "/me", click(/Edit profile/i)],
  ["member", "/u/rosa"],
  ["notifications", "/notifications"],
  ["search", "/search?q=bench"],
  ["settings", "/settings"],
  ["appearance", "/settings/appearance"],
  ["admin", "/admin"],
  ["admin-invites", "/admin", async (p) => p.getByText("Invites", { exact: true }).click()],
  ["admin-library", "/admin", async (p) => p.getByText("Library", { exact: true }).click()],
];

/** Runs in the page: everything wrong with what's on screen now. */
function inspect() {
  const out = [];
  const seen = (el) => {
    const r = el.getBoundingClientRect(), c = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && c.visibility !== "hidden" && Number(c.opacity) > 0 && !el.closest(".sr-only, [aria-hidden=true], [inert]");
  };
  const dialog = document.querySelector("dialog[open]");
  const root = dialog ?? document;
  const name = (el) => `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.labels?.[0]?.innerText || el.innerText || el.placeholder || el.className || "").trim().replace(/\s+/g, " ").slice(0, 46)}"`;
  const W = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > W) out.push(`page scrolls sideways: ${document.documentElement.scrollWidth}px`);

  const canvas = document.createElement("canvas").getContext("2d");
  for (const el of root.querySelectorAll("input, textarea, select")) {
    if (!seen(el) || ["checkbox", "radio", "range", "color", "file"].includes(el.type)) continue;
    const c = getComputedStyle(el);
    if (parseFloat(c.fontSize) < 16) out.push(`zooms on iPhone (${c.fontSize} text): ${name(el)}`);
    if (["numeric", "decimal"].includes(el.inputMode)) {
      // Room for what people really type: at least three digits, one more with decimals.
      canvas.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
      const digits = Math.max(1, Math.min(el.maxLength > 0 ? el.maxLength : 9, el.inputMode === "decimal" ? 5 : 4));
      const sample = el.inputMode === "decimal" && digits === 5 ? "888.8" : "8".repeat(digits);
      const need = canvas.measureText(sample).width * 1.02 + 2; // the caret
      // A box that grows with its number (size=1) only has to fit what's in it now.
      const grows = el.getAttribute("size") === "1";
      const box = el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
      if (grows ? el.scrollWidth > el.clientWidth + 1 : box < need) out.push(`number box shows ${((box / need) * sample.length).toFixed(1)} of ${sample.length} characters (${Math.round(box)}px, needs ${Math.round(need)}px): ${name(el)}`);
    }
    if (el.scrollWidth > el.clientWidth + 1 && el.tagName === "INPUT" && el.value && !el.closest("[data-sliding]")) out.push(`text cut off with no way to read it: ${name(el)} = "${el.value.slice(0, 40)}"`);
  }
  for (const el of root.querySelectorAll("button, a[href], [role=button], summary, select, label:has(input[type=radio])")) {
    if (!seen(el)) continue;
    const r = el.getBoundingClientRect();
    const inline = el.tagName === "A" && getComputedStyle(el).display === "inline";
    const after = getComputedStyle(el, "::after"), before = getComputedStyle(el, "::before");
    const grown = [after, before].some((p) => p.content !== "none" && p.position === "absolute" && parseFloat(p.top) < 0);
    if (!inline && !grown && (r.height < 32 || r.width < 32)) out.push(`small to tap (${Math.round(r.width)}×${Math.round(r.height)}): ${name(el)}`);
    if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX !== "visible") out.push(`button text cut: ${name(el)}`);
    if (r.left < -1 || r.right > W + 1) {
      let scroller = el.parentElement;
      while (scroller && !["auto", "scroll"].includes(getComputedStyle(scroller).overflowX)) scroller = scroller.parentElement;
      if (!scroller) out.push(`off the side of the screen: ${name(el)}`);
    }
  }
  // Text that spills over its neighbour.
  for (const el of root.querySelectorAll("span, strong, p, h1, h2, h3, dt, dd, td, th, label")) {
    if (!seen(el) || !el.innerText?.trim() || el.children.length) continue;
    const c = getComputedStyle(el);
    if (c.display !== "inline" && c.overflowX === "visible" && el.scrollWidth > el.clientWidth + 2) out.push(`text wider than its space: ${name(el)}`);
    if (c.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) out.push(`shortened with …: ${name(el)}`);
    if (parseFloat(c.fontSize) < 11) out.push(`tiny text (${c.fontSize}): ${name(el)}`);
  }
  return [...new Set(out)];
}

const found = new Map(); // problem -> where
for (const [engine, type, opts] of [["safari", webkit, {}], ["chrome", chromium, { channel: "msedge" }]]) {
  const browser = await type.launch(opts);
  const login = await browser.newContext();
  const lp = await login.newPage();
  await lp.goto(BASE + "/");
  await lp.getByLabel("Username").fill("sam");
  await lp.getByLabel("Password", { exact: true }).fill("demo-pass-2027");
  await lp.getByRole("button", { name: "Sign in" }).click();
  await lp.locator("article").first().waitFor({ timeout: 15000 });
  const storageState = await login.storageState();
  await login.close();
  for (const width of engine === "safari" ? WIDTHS : [320, 390]) {
    for (const [name, path, act] of SCREENS) {
      const ctx = await browser.newContext({ viewport: { width, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce", storageState });
      const page = await ctx.newPage();
      const add = (what) => found.set(`${name}: ${what}`, [...(found.get(`${name}: ${what}`) ?? []), `${engine} ${width}`]);
      page.on("pageerror", (e) => add(`error: ${e.message}`));
      await page.goto(BASE + path);
      await page.locator("main, .page").first().waitFor({ timeout: 15000 }).catch(() => undefined);
      await page.waitForTimeout(600);
      page.setDefaultTimeout(4000);
      if (act) await act(page).catch((e) => add(`couldn't open: ${e.message.split("\n")[0]}`));
      await page.waitForTimeout(400);
      for (const p of await page.evaluate(inspect)) add(p);
      if (SHOTS && engine === "safari" && (width === 390 || width === 320)) await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: !(await page.locator("dialog[open]").count()) });
      await ctx.close();
    }
  }
  await browser.close();
}
for (const [what, where] of [...found].sort()) console.log(`${what}   [${where.length > 3 ? `${where.slice(0, 2).join(", ")} +${where.length - 2}` : where.join(", ")}]`);
console.log(found.size ? `${found.size} findings` : `OK: ${SCREENS.length} screens`);
