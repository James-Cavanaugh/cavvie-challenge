// End-to-end smoke test against the running Flask server (python run.py).
// Usage: node scripts/e2e.mjs [baseUrl] [username] [password]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://127.0.0.1:5000";
const USER = process.argv[3] ?? "sam";
const PASS = process.argv[4] ?? "demo-pass-2027";
const OUT = new URL("../screenshots/e2e/", import.meta.url);
mkdirSync(OUT, { recursive: true });

const problems = [];
const browser = await chromium.launch({ channel: "msedge" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
// The wrong-password step expects one 401.
page.on("console", (m) => m.type() === "error" && !/status of 401/.test(m.text()) && problems.push(`console: ${m.text()}`));
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
page.on("response", (r) => {
  if (r.url().includes("/api/") && r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()}`);
  if (r.url().includes("/api/") && (r.status() === 401 || r.status() === 429)) console.log(`     ${r.status()} ${r.request().method()} ${r.url()}`);
});

const shot = (name) => page.screenshot({ path: new URL(`${name}.png`, OUT).pathname.replace(/^\/([A-Z]:)/, "$1"), fullPage: false });
const step = async (name, fn) => {
  try {
    await fn();
    console.log("ok  ", name);
  } catch (e) {
    problems.push(`${name}: ${e.message.split("\n")[0]}`);
    console.log("FAIL", name, e.message.split("\n").slice(0, 4).join(" | "));
    await shot(`fail-${name.replace(/\W+/g, "-")}`).catch(() => undefined);
  }
};

await step("login screen", async () => {
  await page.goto(BASE + "/");
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  await shot("01-login");
});

await step("wrong password rejected", async () => {
  // A made-up account, so the real one's per-username login budget isn't spent.
  await page.getByLabel("Username").fill("no_such_member");
  await page.getByLabel("Password", { exact: true }).fill("definitely-wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("alert").filter({ hasText: /./ }).waitFor();
});

await step("sign in", async () => {
  await page.getByLabel("Username").fill(USER);
  await page.getByLabel("Password", { exact: true }).fill(PASS);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.locator("article").first().waitFor({ timeout: 15000 });
  await shot("02-feed");
});

await step("feed loads more on scroll", async () => {
  const before = await page.locator("article").count();
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(400);
  }
  const after = await page.locator("article").count();
  if (after <= before) throw new Error(`still ${after} posts after scrolling`);
});

await step("react to a post", async () => {
  await page.goto(BASE + "/");
  await page.locator("article").first().waitFor();
  const react = page.locator("article").first().getByRole("button", { name: /^(Add a reaction|Change your reaction)/ });
  await react.click();
  await page.getByRole("group", { name: "Pick reactions" }).getByRole("button").first().click();
});

await step("log a weigh-in", async () => {
  await page.goto(BASE + "/log/weight");
  await page.getByRole("button", { name: /Save weigh-in/ }).waitFor();
  await page.waitForTimeout(600);
  await shot("03-weight");
  await page.getByRole("button", { name: /Save weigh-in/ }).click();
  await page.waitForURL(BASE + "/");
});

let postUrl = "";
await step("open own post and comment", async () => {
  // The newest post you can edit: a badge celebration may sit above the weigh-in.
  await page.locator("article").filter({ has: page.getByRole("button", { name: "Post options" }) }).first().locator("h3 a").click();
  await page.waitForURL(/\/post\//);
  postUrl = page.url();
  await page.locator("#comment").fill("Steady progress @rosa");
  await page.getByRole("button", { name: "Post comment" }).click();
  await page.getByText("Steady progress").first().waitFor();
  await shot("04-post");
});

await step("edit the weigh-in", async () => {
  await page.getByRole("button", { name: "Post options" }).first().click();
  await page.getByRole("button", { name: "Edit post" }).click();
  await page.waitForURL(/edit=/);
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.waitForURL(/\/post\//);
  await page.getByText("edited").first().waitFor();
});

await step("progress dashboard", async () => {
  await page.goto(BASE + "/progress");
  await page.getByRole("heading", { name: "Weekly report" }).waitFor({ timeout: 15000 });
  await shot("05-progress");
});

await step("calendar + day stats", async () => {
  await page.goto(BASE + "/calendar");
  await page.getByRole("heading", { name: "Today" }).waitFor();
  await page.getByRole("button", { name: /^Day stats/ }).click();
  await page.getByLabel("Steps").fill("9100");
  await page.getByRole("button", { name: "Save day stats" }).click();
  await page.getByText("Day stats saved").waitFor();
  await shot("06-calendar");
});

await step("plan a day", async () => {
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByLabel("Name").fill("Leg day");
  await page.getByRole("button", { name: "Add to calendar" }).click();
  await page.getByText("Added to your calendar").waitFor();
  await page.getByText("Leg day").first().waitFor();
});

await step("chat send + delete", async () => {
  await page.goto(BASE + "/chat");
  await page.getByRole("log").waitFor();
  await page.getByLabel("Message the group").fill("e2e hello from the test");
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByText("e2e hello from the test").waitFor();
  await shot("07-chat");
  await page.getByText("e2e hello from the test").hover();
  await page.getByRole("button", { name: "React and more" }).last().click();
  await page.getByRole("button", { name: "Delete your message" }).last().click();
  await page.getByText("e2e hello from the test").waitFor({ state: "detached" });
});

await step("search", async () => {
  await page.goto(BASE + "/search?q=bench");
  await page.getByRole("heading", { name: /Posts|Library/ }).first().waitFor({ timeout: 10000 });
  await shot("08-search");
});

await step("notifications", async () => {
  await page.goto(BASE + "/notifications");
  await page.getByRole("heading", { name: "Notifications" }).waitFor();
  await page.waitForTimeout(800);
  await shot("09-notifications");
});

await step("profile + other profile", async () => {
  await page.goto(BASE + "/me");
  await page.waitForTimeout(800);
  await shot("10-me");
  await page.goto(BASE + "/u/rosa");
  await page.waitForTimeout(800);
  await shot("11-rosa");
});

await step("settings toggle", async () => {
  await page.goto(BASE + "/settings");
  const t = page.getByRole("switch", { name: /Share steps/ });
  const was = await t.isChecked();
  await t.click({ force: true });
  await page.waitForTimeout(600);
  await page.reload();
  const now = await page.getByRole("switch", { name: /Share steps/ }).isChecked();
  if (now === was) throw new Error("privacy toggle did not persist");
  await page.getByRole("switch", { name: /Share steps/ }).click({ force: true });
  await shot("12-settings");
});

let inviteCode = "";
await step("admin: create invite", async () => {
  await page.goto(BASE + "/admin");
  await page.getByRole("radio", { name: "Invites" }).click();
  await page.getByRole("button", { name: "Create invite" }).click();
  const code = page.getByLabel("Invite code", { exact: true });
  await code.waitFor();
  inviteCode = (await code.textContent()).trim();
  await shot("13-admin");
});

await step("goal: create and check in", async () => {
  const goalName = `No soda e2e ${Date.now().toString(36).slice(-5)}`;
  await page.goto(BASE + "/progress");
  await page.getByRole("button", { name: "New goal" }).click();
  await page.getByLabel("What are you tracking?").selectOption("checkin");
  await page.getByLabel(/Aim for/).fill("5");
  await page.getByLabel("Name").fill(goalName);
  await page.getByRole("button", { name: "Add goal" }).click();
  const row = page.locator("li", { hasText: goalName });
  await row.waitFor();
  await row.getByRole("button", { name: "Check in for today" }).click();
  await row.getByRole("button", { name: "Checked in today" }).waitFor();
  // Clean up every test goal, including ones left by an interrupted run.
  for (const name of await page.locator("li").filter({ hasText: /No soda (e2e|dbg)/ }).locator("span", { hasText: /^No soda (e2e|dbg)( \w+)?$/ }).allTextContents()) {
    await page.getByRole("button", { name: `Manage ${name}` }).first().click();
    await page.getByRole("button", { name: "Delete goal…" }).click();
    await page.getByRole("button", { name: "Delete goal", exact: true }).click();
    await page.getByText("Goal deleted").first().waitFor();
  }
  await page.getByText(/No soda (e2e|dbg)/).first().waitFor({ state: "detached" });
});

await step("desktop layout", async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(BASE + "/");
  await page.locator("article").first().waitFor();
  await shot("14-desktop-feed");
  await page.goto(BASE + "/progress");
  await page.getByRole("heading", { name: "Weekly report" }).waitFor();
  await shot("15-desktop-progress");
  await page.goto(BASE + "/calendar");
  await page.waitForTimeout(800);
  await shot("16-desktop-calendar");
  await page.setViewportSize({ width: 390, height: 844 });
});

await step("sign out", async () => {
  await page.goto(BASE + "/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
});

await step("sign up with invite", async () => {
  if (!inviteCode) throw new Error("no invite code from admin step");
  await page.goto(`${BASE}/join#${inviteCode}`);
  const handle = `e2e${Date.now().toString(36).slice(-6)}`;
  if ((await page.getByLabel("Invite code").inputValue()) !== inviteCode) throw new Error("the invite link did not fill in the code");
  await page.getByLabel("Your name").fill("Test Member");
  await page.getByLabel("Username").fill(handle);
  await page.getByLabel("Phone number").fill("(312) 555-0142");
  await page.getByLabel("Password", { exact: true }).fill("a long test phrase here");
  await page.getByLabel("Password again").fill("a long test phrase here");
  await shot("17-signup");
  await page.getByRole("button", { name: "Create account" }).click();
  const next = page.getByRole("button", { name: "Continue" });
  const heading = (name) => page.getByRole("heading", { level: 1, name }).waitFor({ timeout: 15000 });
  await heading(/^Welcome, /);
  await page.getByRole("button", { name: "Get started" }).click();
  await heading("A little about you");
  await page.getByLabel("Feet").fill("9");
  await next.click();
  await page.getByText("Check your height").waitFor();
  await page.getByLabel("Feet").fill("5");
  await page.getByLabel("Inches").fill("8");
  await page.getByLabel("Birth year").fill("1990");
  await page.getByRole("radio", { name: "Female" }).click();
  await next.click();
  await heading("How active are you?");
  await page.getByText("On your feet, or exercise").click();
  await next.click();
  await heading("What’s your eating goal?");
  await page.getByText("Lose weight", { exact: true }).click();
  await next.click();
  await heading("What should we tell you about?");
  await next.click();
  await heading("Make it yours");
  await page.goBack();
  await heading("What should we tell you about?");
  await page.reload();
  await heading("What should we tell you about?");
  await next.click();
  await heading("Make it yours");
  await page.getByRole("button", { name: "Continue" }).click();
  await heading("Put Cavvie on your phone");
  await next.click();
  await heading("You’re all set");
  await page.getByRole("button", { name: "Open the app" }).click();
  await page.locator("article").first().waitFor({ timeout: 15000 });
  const me = await page.evaluate(() => fetch("/api/me").then((r) => r.json()));
  const got = JSON.stringify([me.setupDone, me.heightIn, me.nutrition.birthYear, me.nutrition.sex, me.nutrition.activity, me.nutrition.adjust, me.privacy.calories]);
  if (got !== '[true,68,1990,"female","active",-500,true]') throw new Error(`setup saved ${got}`);
  await page.reload();
  await page.locator("article").first().waitFor({ timeout: 15000 });
  console.log("     signed up as", handle);
});

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}` : "\nNo problems.");
process.exit(problems.length ? 1 : 0);
