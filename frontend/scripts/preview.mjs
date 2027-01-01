// The public preview, end to end. Safe against any server: preview never writes to one, and this proves it.
// Usage: node scripts/preview.mjs [baseUrl] [chromium|firefox|webkit]
import { mkdirSync } from "node:fs";
import * as playwright from "playwright";

const BASE = process.argv[2] ?? "http://127.0.0.1:5000";
const ENGINE = process.argv[3] ?? "chromium";
const OUT = `screenshots/preview/${ENGINE}`;
mkdirSync(OUT, { recursive: true });

const problems = [];
const browser = await playwright[ENGINE].launch(ENGINE === "chromium" ? { channel: "msedge" } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const page = await ctx.newPage();
let inside = false;
const watch = (p) => {
  // Firefox reports a background fetch cut short by the next page load as a service worker error.
  p.on("console", (m) => m.type() === "error" && !/ServiceWorker intercepted/.test(m.text()) && problems.push(`console: ${m.text()}`));
  p.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  p.on("request", (r) => inside && /\/(api|socket\.io)\//.test(new URL(r.url()).pathname) && problems.push(`preview called the server: ${r.method()} ${r.url()}`));
};
watch(page);
const step = async (name, fn) => {
  try {
    await fn();
    console.log("ok  ", name);
  } catch (e) {
    problems.push(`${name}: ${e.message.split("\n")[0]}`);
    console.log("FAIL", name, e.message.split("\n").slice(0, 4).join(" | "));
    await page.screenshot({ path: `${OUT}/fail-${name.replace(/\W+/g, "-")}.png` }).catch(() => undefined);
  }
};
const go = async (path) => {
  await page.goto(BASE + path);
  await page.locator("main h1").first().waitFor();
};
const bar = page.getByRole("region", { name: "Preview" });

await step("login offers a preview", async () => {
  await page.goto(BASE);
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  for (const [w, h] of [[1280, 860], [390, 844], [320, 640]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.screenshot({ path: `${OUT}/login-${w}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 860 });
});
await step("opens as Sam without an account", async () => {
  inside = true;
  await page.getByRole("link", { name: /Preview the app/ }).click();
  const title = page.locator("main h1");
  await title.waitFor();
  for (const [i, button] of ["Get started", "Continue", "Continue", "Continue", "Continue", "Continue", "Continue", "Open the app"].entries()) {
    if (i === 0) await page.getByRole("heading", { name: "Welcome, Sam" }).waitFor();
    const now = await title.innerText();
    for (const w of [1280, 390, 320]) {
      await page.setViewportSize({ width: w, height: w === 320 ? 640 : 860 });
      await page.waitForTimeout(450);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 0) problems.push(`setup "${now}" at ${w}: ${over}px sideways`);
      await page.screenshot({ path: `${OUT}/setup-${i}-${w}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.getByRole("button", { name: button }).click();
    if (button !== "Open the app") await page.waitForFunction((was) => document.querySelector("main h1")?.textContent !== was, now);
  }
  await page.locator("article").nth(3).waitFor();
  await bar.waitFor();
  if (new URL(page.url()).pathname !== "/") throw new Error(`url ${page.url()}`);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/feed-1280.png` });
});
await step("setup can be skipped, and asked for again", async () => {
  await page.goto(`${BASE}/preview`);
  await page.getByRole("button", { name: "Skip setup" }).click();
  await page.locator("article").first().waitFor();
  await go("/settings");
  await page.getByRole("button", { name: "Go through setup again" }).click();
  await page.getByRole("heading", { name: "Welcome, Sam" }).waitFor();
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByRole("button", { name: "Skip setup" }).click();
  await page.getByRole("heading", { level: 1, name: "Settings" }).waitFor();
});
await step("every page opens", async () => {
  for (const path of ["/", "/log", "/log/workout", "/log/stretch", "/log/weight", "/log/meal", "/log/calories", "/progress", "/community", "/calendar", "/chat", "/me", "/u/dee", "/notifications", "/search", "/settings", "/settings/appearance", "/admin"]) {
    await go(path);
    for (const w of [1280, 390]) {
      await page.setViewportSize({ width: w, height: 860 });
      await page.waitForTimeout(450);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 0) problems.push(`${path} at ${w}: ${over}px sideways`);
      await page.screenshot({ path: `${OUT}/page${path.replaceAll("/", "-")}-${w}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 860 });
  }
});
await step("chat, reaction, comment", async () => {
  await go("/chat");
  await page.getByRole("combobox").fill("Hello from the preview");
  await page.keyboard.press("Enter");
  await page.getByText("Hello from the preview").waitFor();
  const message = page.locator("[id^=message-]", { hasText: "Hello from the preview" }).last();
  await message.hover();
  await message.getByRole("button", { name: "Reply to yourself" }).click();
  await page.keyboard.type("And a reply");
  await page.keyboard.press("Enter");
  await page.locator("[id^=message-]", { hasText: "And a reply" }).locator("button", { hasText: "Hello from the preview" }).waitFor();
  await message.hover();
  await message.getByRole("button", { name: "React and more" }).click();
  await message.getByRole("button", { name: "React with 🔥" }).click();
  await message.getByRole("button", { name: /🔥 1: Sam/ }).waitFor();
  await go("/");
  await page.locator("article").first().locator("a[href^='/post/']").first().click();
  await page.waitForURL(/\/post\//);
  await page.getByRole("combobox").fill("Great work");
  await page.keyboard.press("Enter");
  await page.getByText("Great work").waitFor();
});
await step("several reactions on one post, and a wave", async () => {
  await go("/");
  const card = page.locator("article").nth(2);
  await card.getByRole("button", { name: /^(Add a reaction|Change your reactions)/ }).click();
  const picker = card.getByRole("group", { name: "Pick reactions" });
  for (const emoji of ["💪", "🎉"]) await picker.getByRole("button", { name: `React with ${emoji}` }).click();
  for (const emoji of ["💪", "🎉"]) await picker.getByRole("button", { name: `Remove ${emoji}` }).waitFor(); // still open, both on
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/reactions.png` });
  await page.keyboard.press("Escape");
  await picker.waitFor({ state: "detached" });
  await page.getByRole("button", { name: /^Wave at/ }).first().click();
  await page.getByRole("button", { name: /^You waved at/ }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: /^You waved at/ }).waitFor();
});
await step("log a weight with a photo", async () => {
  await go("/log/weight");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.locator("input[type=file]").last().setInputFiles({ name: "p.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: /^Your photo for this post/ }).waitFor();
  await page.getByRole("combobox").fill("Preview weigh-in");
  await page.getByRole("button", { name: /^(Post|Log|Save|Share)/ }).last().click();
  await page.getByText("Preview weigh-in").first().waitFor();
});
await step("changes and photo survive a reload", async () => {
  await page.waitForTimeout(300);
  await go("/");
  await page.getByText("Preview weigh-in").first().waitFor();
  const ok = await page.locator("article img[src^='blob:']").first().evaluate((i) => i.decode().then(() => i.naturalWidth > 0));
  if (!ok) throw new Error("photo is broken");
  await go("/chat");
  await page.locator("[id^=message-]", { hasText: "And a reply" }).getByText("Hello from the preview").waitFor();
  await page.getByRole("button", { name: /🔥 1: Sam/ }).waitFor();
});
await step("theme choice stays inside the preview", async () => {
  await go("/settings/appearance");
  await page.getByText("Eclipse", { exact: true }).first().click();
  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.visual === "eclipse");
});
await step("leaving locks everything again", async () => {
  await go("/");
  inside = false; // the sign-in page asks the server who is signed in
  await bar.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  if ((await page.evaluate(() => document.documentElement.dataset.visual)) === "eclipse") throw new Error("preview theme leaked");
  await page.goto(`${BASE}/progress`);
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  const statuses = await page.evaluate(async () => Promise.all(["/api/bootstrap", "/api/posts", "/api/messages", "/api/users/sam", "/api/preview"].map((u) => fetch(u).then((r) => r.status))));
  if (statuses.some((s) => s !== 401 && s !== 404)) throw new Error(`server answered ${statuses}`);
  problems.splice(0, problems.length, ...problems.filter((p) => !/status of 40[14]/.test(p)));
});
await step("coming back finds the changes; start over clears them", async () => {
  await page.goto(BASE);
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  inside = true;
  await page.getByRole("link", { name: /Preview the app/ }).click();
  await page.getByRole("button", { name: "Skip setup" }).click();
  await page.getByText("Preview weigh-in").first().waitFor();
  await bar.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("button", { name: "Erase my changes" }).click();
  await page.getByRole("button", { name: "Skip setup" }).click();
  await page.waitForFunction(() => !document.body.innerText.includes("Preview weigh-in") && document.querySelectorAll("article").length > 3);
});

console.log(problems.length ? `\n${problems.length} problem(s):\n${[...new Set(problems)].join("\n")}` : `\nNo problems (${ENGINE}).`);
await browser.close();
process.exit(problems.length ? 1 : 0);
