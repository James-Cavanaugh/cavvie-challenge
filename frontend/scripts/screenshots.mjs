// Captures every major screen at mobile and desktop sizes.
// Usage: dev server running on :5173, then `npm run screenshots [-- filter]`.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../screenshots");
const filter = process.argv[2];

const VIEWPORTS = {
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};

const settle = (page) => page.waitForTimeout(350);

/** Each shot starts from fresh demo data. `full` captures the whole scroll height too. */
const SHOTS = [
  { name: "01-feed", path: "/", full: true },
  { name: "02-feed-filtered", path: "/?type=workout" },
  {
    name: "03-feed-reacting",
    path: "/",
    act: async (page) => {
      await page.getByRole("button", { name: "Add a reaction" }).first().click();
      await settle(page);
    },
  },
  { name: "04-post-detail", path: "/post/p-legday", full: true },
  { name: "05-log-hub", path: "/log" },
  { name: "06-log-hub-food", path: "/log?group=food" },
  {
    name: "07-workout-empty",
    path: "/log/workout",
  },
  {
    name: "08-exercise-picker",
    path: "/log/workout",
    act: async (page) => {
      await page.getByRole("button", { name: "Add exercise" }).first().click();
      await settle(page);
      await page.getByRole("button", { name: /^💪?\s*Bench press/ }).first().click().catch(() => {});
      await page.locator("dialog[open]").getByRole("button", { name: /Incline dumbbell press/ }).click();
      await settle(page);
    },
  },
  {
    name: "09-workout-logging",
    path: "/log/workout?routine=r-push",
    full: true,
    act: async (page) => {
      await page.getByRole("button", { name: "Mark set 1 done" }).first().click();
      await page.getByRole("button", { name: "Mark set 2 done" }).first().click();
      await page.getByLabel("Set 3 weight in pounds").first().fill("195");
      await page.getByLabel("Set 3 reps").first().fill("5");
      await settle(page);
    },
  },
  {
    name: "10-workout-finish",
    path: "/log/workout?routine=r-push",
    act: async (page) => {
      await page.getByRole("button", { name: "Mark set 1 done" }).first().click();
      await page.getByRole("button", { name: "Mark set 2 done" }).first().click();
      await page.getByRole("button", { name: "Finish" }).click();
      await settle(page);
    },
  },
  {
    name: "11-stretch",
    path: "/log/stretch",
    full: true,
    act: async (page) => {
      await page.getByRole("button", { name: "Morning wake-up" }).click();
      await page.getByRole("radio", { name: "Loose" }).click();
      await settle(page);
    },
  },
  { name: "12-weight", path: "/log/weight", full: true },
  { name: "13-meal", path: "/log/meal?saved=sm-1", full: true },
  {
    name: "14-meal-library",
    path: "/log/meal",
    act: async (page) => {
      await page.getByRole("button", { name: "Food library" }).click();
      await settle(page);
    },
  },
  { name: "15-calories", path: "/log/calories", full: true },
  { name: "16-progress", path: "/progress", full: true },
  { name: "17-chat", path: "/chat" },
  {
    name: "18-chat-mention",
    path: "/chat",
    act: async (page) => {
      const input = page.getByRole("combobox", { name: "Message the group" });
      await input.click();
      await input.pressSequentially("Nice one @r");
      await settle(page);
    },
  },
  { name: "19-profile-me", path: "/me", full: true },
  { name: "20-profile-other", path: "/u/rosa" },
  {
    name: "21-profile-edit",
    path: "/me",
    act: async (page) => {
      await page.getByRole("button", { name: "Edit profile" }).click();
      await settle(page);
    },
  },
];

const browser = await chromium.launch({ channel: "msedge" });
const errors = [];
for (const [device, opts] of Object.entries(VIEWPORTS)) {
  await mkdir(path.join(OUT, device), { recursive: true });
  for (const shot of SHOTS) {
    if (filter && !shot.name.includes(filter)) continue;
    const context = await browser.newContext({ ...opts, colorScheme: "dark", reducedMotion: "reduce" });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`${device}/${shot.name}: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && errors.push(`${device}/${shot.name}: console ${m.text()}`));
    await page.goto(BASE + shot.path, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    try {
      if (shot.act) await shot.act(page);
    } catch (e) {
      errors.push(`${device}/${shot.name}: action failed: ${e.message.split("\n")[0]}`);
    }
    await settle(page);
    await page.screenshot({ path: path.join(OUT, device, `${shot.name}.png`) });
    if (shot.full) {
      // Grow the viewport to the document height so sticky bars render where a user sees them.
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: opts.viewport.width, height: Math.min(height, 6000) });
      await settle(page);
      await page.screenshot({ path: path.join(OUT, device, `${shot.name}-full.png`) });
    }
    await context.close();
  }
}
await browser.close();
console.log(`Saved to ${OUT}`);
if (errors.length) {
  console.log("Problems:\n" + errors.join("\n"));
  process.exitCode = 1;
}
