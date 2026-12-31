// Chat replies and reactions, comments in the feed, moving between screens, tooltips, group milestones,
// dragging exercises, typing notices, mention cards and upload progress, with two people signed in.
// Writes data: run it against a copy of the database with FLASK_RATELIMIT_ENABLED=false.
// Usage: node scripts/interactions.mjs [baseUrl] [chromium|firefox|webkit] [password]
import { mkdirSync } from "node:fs";
import * as playwright from "playwright";

const BASE = process.argv[2] ?? "http://127.0.0.1:5055";
const ENGINE = process.argv[3] ?? "chromium";
const PASS = process.argv[4] ?? "demo-pass-2027";
const OUT = `screenshots/interactions/${ENGINE}`;
mkdirSync(OUT, { recursive: true });
const problems = [];
const browser = await playwright[ENGINE].launch(ENGINE === "chromium" ? { channel: "msedge" } : {});

async function signIn(user, viewport = { width: 1280, height: 860 }) {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.on("console", (m) => m.type() === "error" && !/status of 401|websocket|ServiceWorker intercepted/i.test(m.text()) && problems.push(`${user} console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`${user}: ${e.message}`));
  await page.goto(BASE);
  await page.getByLabel("Username").fill(user);
  await page.getByLabel("Password", { exact: true }).fill(PASS);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.locator("article").first().waitFor({ timeout: 20000 });
  return page;
}
const step = async (name, page, fn) => {
  try {
    await fn();
    console.log("ok  ", name);
  } catch (e) {
    problems.push(`${name}: ${e.message.split("\n")[0]}`);
    console.log("FAIL", name, e.message.split("\n").slice(0, 3).join(" | "));
    await page.screenshot({ path: `${OUT}/fail-${name.replace(/\W+/g, "-")}.png` }).catch(() => undefined);
  }
};

const sam = await signIn("sam");
const rosa = await signIn("rosa");

await step("typing shows to others and goes away", sam, async () => {
  await sam.goto(`${BASE}/chat`);
  await rosa.goto(`${BASE}/chat`);
  await sam.waitForTimeout(1500);
  await rosa.getByRole("combobox").pressSequentially("almost there", { delay: 40 });
  await sam.getByText("Rosa is typing…").waitFor({ timeout: 5000 });
  await sam.screenshot({ path: `${OUT}/typing.png` });
  if (await rosa.getByText("is typing").count()) throw new Error("rosa sees herself typing");
  await rosa.keyboard.press("Enter");
  await sam.getByText("almost there").last().waitFor();
  await sam.getByText("Rosa is typing…").waitFor({ state: "detached", timeout: 2000 });
});

await step("reply, jump to the original, react, take back", sam, async () => {
  const note = `Hike at nine ${Date.now()}`;
  await sam.getByRole("combobox").fill(note);
  await sam.keyboard.press("Enter");
  const original = rosa.locator("[id^=message-]", { hasText: note }).first();
  await original.waitFor();
  await original.hover();
  await original.getByRole("button", { name: "Reply to Sam" }).click();
  await rosa.getByText("Replying to Sam").waitFor();
  await rosa.keyboard.press("Escape");
  await rosa.getByText("Replying to Sam").waitFor({ state: "detached" });
  await original.hover();
  await original.getByRole("button", { name: "Reply to Sam" }).click();
  await rosa.keyboard.type("Count me in for nine");
  await rosa.screenshot({ path: `${OUT}/replying.png` });
  await rosa.keyboard.press("Enter");
  const reply = sam.locator("[id^=message-]", { hasText: "Count me in for nine" }).last();
  await reply.locator("button", { hasText: note }).waitFor();
  await rosa.getByText("Replying to Sam").waitFor({ state: "detached", timeout: 2000 });
  await reply.hover();
  await reply.getByRole("button", { name: "React and more" }).click();
  await sam.waitForTimeout(350);
  await sam.screenshot({ path: `${OUT}/message-menu.png` });
  await reply.getByRole("button", { name: "React with 🎉" }).click();
  const seen = rosa.locator("[id^=message-]", { hasText: "Count me in for nine" }).last();
  await seen.getByRole("button", { name: /🎉 1: Sam/ }).waitFor();
  await rosa.waitForTimeout(300);
  await rosa.screenshot({ path: `${OUT}/reacted.png` });
  await reply.getByRole("button", { name: /🎉 1: Sam/ }).click();
  await seen.getByRole("button", { name: /🎉/ }).waitFor({ state: "detached" });
  // Bury the original, then jump back to it from the quote.
  for (let n = 0; n < 14; n++) await sam.evaluate(async (n) => {
    const token = (await (await fetch("/api/auth/session")).json()).csrfToken;
    const r = await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRFToken": token }, body: JSON.stringify({ text: `Filler ${n}\nmore\nmore` }) });
    if (!r.ok) throw new Error(`message ${r.status}`);
  }, n);
  await sam.getByText("Filler 13").last().waitFor();
  await reply.locator("button", { hasText: note }).click();
  await sam.waitForTimeout(900);
  const y = (await sam.locator("[id^=message-]", { hasText: note }).first().boundingBox())?.y ?? -1;
  if (y < 0 || y > 860) throw new Error(`the original is at ${y}`);
  // Deleting it leaves the reply, and says so.
  const mine = sam.locator("[id^=message-]", { hasText: note }).first();
  await mine.hover();
  await mine.getByRole("button", { name: "React and more" }).click();
  await mine.getByRole("button", { name: "Delete your message" }).click();
  await seen.getByText("A message that was deleted").waitFor();
});

await step("comments open in the feed", sam, async () => {
  await sam.goto(BASE);
  const card = sam.locator("article[data-post]").first();
  await card.getByRole("button", { name: /Show comments/ }).click();
  await card.getByPlaceholder("Add a comment…").fill("Right from the feed");
  await sam.keyboard.press("Enter");
  await card.getByText("Right from the feed").first().waitFor();
  await sam.waitForTimeout(400);
  await sam.screenshot({ path: `${OUT}/feed-comments.png` });
  await card.getByRole("button", { name: "Delete comment" }).last().click();
  await card.getByText("Right from the feed").first().waitFor({ state: "detached" });
  await card.getByRole("button", { name: /Hide comments/ }).click();
  await card.getByPlaceholder("Add a comment…").waitFor({ state: "detached" });
});

await step("a card opens into its page, and Back returns to the same place", sam, async () => {
  await sam.goto(BASE);
  const card = sam.locator("article[data-post]").nth(4);
  await card.waitFor();
  await sam.waitForTimeout(600);
  await card.scrollIntoViewIfNeeded();
  await sam.evaluate(() => scrollBy(0, 80));
  await sam.waitForTimeout(150);
  const id = await card.getAttribute("data-post");
  const y = await sam.evaluate(() => scrollY);
  await card.locator("h3 a").evaluate((a) => a.click()); // a real click would scroll to the link first
  await sam.locator(`[data-post-open="${id}"]`).waitFor();
  await sam.waitForTimeout(600);
  if (await sam.evaluate(() => scrollY)) throw new Error("the page didn't open at its top");
  if (await sam.evaluate(() => document.documentElement.dataset.morph)) throw new Error("the move never finished");
  await sam.getByRole("button", { name: "Back" }).click();
  await sam.locator(`[data-post="${id}"]`).waitFor();
  await sam.waitForTimeout(600);
  const now = await sam.evaluate(() => scrollY);
  if (Math.abs(now - y) > 4) throw new Error(`was at ${y}, came back to ${now}`);
  // The browser's own Back and Forward too.
  await sam.goForward();
  await sam.locator(`[data-post-open="${id}"]`).waitFor();
  await sam.goBack();
  await sam.waitForTimeout(300);
  if (Math.abs((await sam.evaluate(() => scrollY)) - y) > 4) throw new Error("the browser's Back lost the place");
});

await step("tooltips: hover, keyboard, inside a sheet, Escape", sam, async () => {
  const tip = sam.locator("[data-tooltip]:popover-open");
  await sam.goto(BASE);
  const options = sam.getByRole("button", { name: "Post options" }).first();
  await options.hover();
  await tip.filter({ hasText: "Post options" }).waitFor({ timeout: 2000 });
  await sam.waitForTimeout(250);
  await sam.screenshot({ path: `${OUT}/tooltip.png` });
  await options.click();
  if (await tip.count()) throw new Error("the tip stayed after a click");
  await sam.locator("dialog[open]").getByRole("button", { name: "Close" }).hover();
  await tip.filter({ hasText: "Close" }).waitFor({ timeout: 2000 });
  await sam.waitForTimeout(250);
  await sam.screenshot({ path: `${OUT}/tooltip-sheet.png` });
  await sam.keyboard.press("Escape");
  await sam.locator("dialog[open]").waitFor({ state: "detached" });
});

await step("the navigation mark slides straight there, however far the page was scrolled", sam, async () => {
  for (const [width, nav, mark] of [[1280, "aside nav", "aside nav > span"], [390, "nav[class*=tabbar]", "nav[class*=tabbar] > span"]]) {
    await sam.setViewportSize({ width, height: 860 });
    await sam.goto(BASE);
    await sam.locator("article[data-post]").nth(3).waitFor();
    await sam.waitForTimeout(700);
    for (const to of ["/chat", "/", "/me", "/progress", "/"]) {
      await sam.evaluate(() => scrollTo(0, 1500));
      await sam.waitForTimeout(120);
      const path = await sam.evaluate(async ([nav, mark, to]) => {
        const spot = () => {
          const r = document.querySelector(mark).getBoundingClientRect();
          return r.left + r.top;
        };
        const seen = [spot()];
        document.querySelector(`${nav} a[href="${to}"]`).click();
        const until = performance.now() + 600;
        while (performance.now() < until) {
          await new Promise(requestAnimationFrame);
          seen.push(spot());
        }
        return seen;
      }, [nav, mark, to]);
      const [a, b] = [path[0], path.at(-1)];
      const stray = path.find((v) => v < Math.min(a, b) - 1 || v > Math.max(a, b) + 1);
      if (a === b) throw new Error(`${width}: the mark didn't move to ${to}`);
      if (stray !== undefined) throw new Error(`${width}: going to ${to} it strayed to ${stray} between ${a} and ${b}`);
    }
  }
  await sam.setViewportSize({ width: 1280, height: 860 });
});

await step("logging: icon travels, steps slide, Back returns", sam, async () => {
  await sam.goto(`${BASE}/log`);
  await sam.getByRole("radio", { name: "Food" }).click();
  await sam.getByRole("link", { name: /^Meal/ }).click();
  await sam.locator("[data-flow-glyph]").waitFor();
  await sam.waitForTimeout(500);
  await sam.getByRole("button", { name: "Back" }).click();
  await sam.locator("[data-hub-glyph=meal]").waitFor(); // back on Food, where you came from
  await sam.waitForTimeout(500);
  if (await sam.evaluate(() => document.documentElement.dataset.morph)) throw new Error("the move never finished");
});

await step("group milestones: shown, and celebrated once", sam, async () => {
  await sam.goto(`${BASE}/community`);
  const together = sam.getByRole("region", { name: "Together" });
  await together.getByText(/activities together/).first().waitFor();
  await together.scrollIntoViewIfNeeded();
  await sam.waitForTimeout(900);
  await sam.screenshot({ path: `${OUT}/together.png` });
  const removed = await sam.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("cavvie:group-seen:"));
    const [first, ...rest] = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify(rest));
    return first;
  });
  await sam.reload();
  await sam.getByRole("button", { name: /Everyone’s logging got the group here/ }).waitFor({ timeout: 6000 });
  await sam.screenshot({ path: `${OUT}/group-moment.png` });
  await sam.reload();
  await together.waitFor();
  await sam.waitForTimeout(1200);
  if (await sam.getByRole("button", { name: /Everyone’s logging/ }).count()) throw new Error(`${removed} was celebrated twice`);
});

await step("mention card on hover and by keyboard", sam, async () => {
  await sam.goto(BASE);
  const mention = sam.locator("a.mention").first();
  await mention.scrollIntoViewIfNeeded();
  await mention.hover();
  await sam.getByRole("tooltip").waitFor({ timeout: 2000 });
  await sam.waitForTimeout(250);
  await sam.screenshot({ path: `${OUT}/mention.png` });
  await sam.keyboard.press("Escape");
  await sam.getByRole("tooltip").waitFor({ state: "detached" });
  await sam.mouse.move(5, 5);
});

for (const [label, viewport] of [["desktop", { width: 1280, height: 860 }], ["phone", { width: 390, height: 844 }]]) {
  await step(`drag to reorder, ${label}`, sam, async () => {
    await sam.setViewportSize(viewport);
    await sam.goto(`${BASE}/log/workout`);
    const over = sam.getByRole("button", { name: "Start over" });
    await over.or(sam.getByRole("list", { name: "Routines" })).first().waitFor();
    if (await over.count()) await over.click();
    await sam.getByRole("list", { name: "Routines" }).getByRole("button").first().click();
    const titles = () => sam.locator("[data-sortable] h2").allInnerTexts();
    await sam.locator("[data-sortable]").nth(2).waitFor();
    await sam.waitForTimeout(600);
    const before = await titles();
    const grip = sam.locator("[data-tip='Drag to reorder']").first();
    const box = await grip.boundingBox();
    const x = box.x + box.width / 2;
    await sam.mouse.move(x, box.y + 20);
    await sam.mouse.down();
    await sam.waitForTimeout(350);
    // Folded cards are short: one card height plus a little passes the second one.
    const [first, second] = [await sam.locator("[data-sortable]").nth(0).boundingBox(), await sam.locator("[data-sortable]").nth(1).boundingBox()];
    const to = box.y + 20 + (second.y - first.y) * 1.1;
    for (let i = 1; i <= 24; i++) {
      await sam.mouse.move(x, box.y + 20 + ((to - box.y - 20) * i) / 24);
      await sam.waitForTimeout(16);
      if (i === 14) await sam.screenshot({ path: `${OUT}/drag-${label}.png` });
    }
    await sam.waitForTimeout(400);
    const mid = await titles();
    const now = await grip.count();
    const dragged = sam.locator("[data-sortable]", { has: sam.getByRole("heading", { name: before[0], exact: true }) });
    const held = await dragged.boundingBox();
    if (Math.abs(held.y + held.height / 2 - to) > 30) problems.push(`${label}: card is ${Math.round(held.y + held.height / 2 - to)}px from the pointer (${now})`);
    await sam.mouse.up();
    await sam.waitForTimeout(700);
    const after = await titles();
    if (after[0] !== before[1] || after[1] !== before[0] || after.length !== before.length) throw new Error(`${before} -> ${mid} -> ${after}`);
    const rest = await dragged.evaluate((el) => Math.abs(new DOMMatrix(getComputedStyle(el).transform).f));
    if (rest > 0.5) throw new Error(`left ${rest}px out of place`);
    // To the top again, scrolling if it has to.
    await sam.screenshot({ path: `${OUT}/dropped-${label}.png` });
  });
}

await step("photo upload shows progress", sam, async () => {
  await sam.setViewportSize({ width: 1280, height: 860 });
  await sam.goto(`${BASE}/log/weight`);
  await sam.route("**/api/uploads", async (r) => {
    await new Promise((done) => setTimeout(done, 900));
    await r.continue();
  });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await sam.locator("input[type=file]").last().setInputFiles({ name: "p.png", mimeType: "image/png", buffer: png });
  await sam.getByRole("progressbar", { name: "Photo upload" }).waitFor({ timeout: 3000 });
  await sam.screenshot({ path: `${OUT}/upload.png` });
  await sam.getByRole("button", { name: /^Your photo for this post/ }).waitFor();
});

console.log(problems.length ? `\n${problems.length} problem(s):\n${[...new Set(problems)].join("\n")}` : `\nNo problems (${ENGINE}).`);
await browser.close();
process.exit(problems.length ? 1 : 0);
