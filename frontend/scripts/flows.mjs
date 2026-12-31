// Planned workouts, bodyweight sets, custom exercises and stretches, search, weigh-ins, the
// calorie plan and macros, in a real browser. It writes posts and plans: use a test database.
// Usage: node scripts/flows.mjs [baseUrl] [username] [password] [width] [mode]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://127.0.0.1:5055";
const USER = process.argv[3] ?? "sam";
const PASS = process.argv[4] ?? "demo-pass-2027";
const WIDTH = Number(process.argv[5] ?? 390);
const MODE = process.argv[6] ?? "dark";
const OUT = new URL("../screenshots/flows/", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
mkdirSync(OUT, { recursive: true });

const problems = [];
const browser = await chromium.launch({ channel: "msedge" });
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH < 700 ? 844 : 900 }, colorScheme: MODE, reducedMotion: "reduce" });
const page = await ctx.newPage();
page.setDefaultTimeout(8000);
page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
page.on("response", async (r) => {
  if (r.url().includes("/api/") && r.status() >= 400 && r.status() !== 401) problems.push(`HTTP ${r.status()} ${r.request().method()} ${r.url()} ${(await r.text().catch(() => "")).slice(0, 200)}`);
});
// The look is saved with the account, so light mode is put on for the picture.
const light = () => MODE === "light" && page.evaluate(() => void (document.documentElement.dataset.theme = "light"));
const shot = (name, fullPage = false) => page.waitForTimeout(350).then(light).then(() => page.waitForTimeout(250)).then(() => page.screenshot({ path: `${OUT}${name}-${WIDTH}-${MODE}.png`, fullPage }));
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
const button = (name, exact = false) => page.getByRole("button", { name, exact });
const go = async (path) => {
  await page.goto(BASE + path);
  await page.waitForTimeout(500);
  const over = button("Start over");
  if (await over.count()) await over.click();
};
const want = (ok, what) => {
  if (!ok) throw new Error(what);
};
const stamp = Array.from({ length: 6 }, () => "bcdfghjklmnpqrstvwxz"[Math.floor(Math.random() * 20)]).join("");

await page.goto(`${BASE}/`);
await page.getByLabel("Username").fill(USER);
await page.getByLabel("Password", { exact: true }).fill(PASS);
await button("Sign in").click();
await page.locator("article").first().waitFor();
// A rerun starts from the defaults.
await page.goto(`${BASE}/settings`);
for (const name of [/Rest timer/, /Track macros/]) {
  const sw = page.getByRole("switch", { name });
  await sw.waitFor();
  if (await sw.isChecked()) await sw.click({ force: true });
}
await page.waitForTimeout(800);

// Plans left by an earlier run would crowd out the new one.
await page.evaluate(async () => {
  const csrf = (await (await fetch("/api/auth/session")).json().catch(() => ({}))).csrfToken;
  const { items } = await (await fetch("/api/plans/upcoming")).json();
  for (const p of items) if (/^(Flow day|Evening run)/.test(p.title)) await fetch(`/api/plans/${p.planId}`, { method: "DELETE", headers: { "X-CSRFToken": csrf ?? "" } });
});

const addExercise = async (query, name) => {
  await button(/^Add exercises?$/).first().click();
  await page.getByRole("searchbox").last().fill(query);
  await page.getByRole("dialog").getByRole("button", { name }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: /^Add \d/ }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
};

await step("a workout waits to be started", async () => {
  await go("/log/workout");
  await button("Start workout").waitFor();
  await page.getByText("Not started yet").first().waitFor();
  want((await page.getByText("Duration").count()) === 0, "a clock runs before Start");
  want(await button("Schedule").isDisabled(), "an empty workout can be scheduled");
  await shot("workout-empty");
});

await step("search finds other names and typos", async () => {
  await button(/^Add exercises?$/).first().click();
  const box = page.getByRole("searchbox").last();
  const first = async (q) => {
    await box.fill(q);
    await page.waitForTimeout(150);
    return (await page.getByRole("dialog").locator("ul li").first().innerText()).split("\n")[0];
  };
  const got = { rdl: await first("rdl"), "bech pres": await first("bech pres"), "chin up": await first("chin up") };
  console.log("     ", JSON.stringify(got));
  want(/romanian/i.test(got.rdl), `rdl -> ${got.rdl}`);
  want(/bench press/i.test(got["bech pres"]), `bech pres -> ${got["bech pres"]}`);
  await box.fill("rdl");
  await shot("picker-alias");
  await box.fill("pullup");
  await page.getByRole("dialog").locator("ul li button").first().click();
  await page.getByRole("dialog").getByRole("button", { name: /^Add \d/ }).click();
});

await step("bodyweight sets ask for reps alone", async () => {
  const table = page.locator("table").first();
  await table.waitFor();
  want((await table.getByText("lb").count()) === 0, "a pull-up asks for weight");
  want((await table.getByRole("button", { name: /Mark set/ }).count()) === 0, "sets can be checked off before the start");
  await button("Added weight").first().click();
  await table.getByText("+ lb").waitFor();
  await shot("bodyweight-added");
  await button("Bodyweight only").first().click();
  want((await table.getByText("+ lb").count()) === 0, "added weight stays");
});

await step("make an exercise on the body", async () => {
  await button(/^Add exercises?$/).first().click();
  await page.getByRole("searchbox").last().fill(`zqx sled ${stamp}`);
  await button(/^Create/).click();
  await page.getByLabel("Also called (optional)").fill(`prowler ${stamp}`);
  await page.locator('[data-muscle="quads"]').first().click();
  await page.locator('[data-muscle="glutes"]').first().click();
  await page.locator('[data-muscle="glutes"]').first().click();
  await button("Quads, main muscle").waitFor();
  await button("Glutes, also works").waitFor();
  await shot("custom-exercise");
  await button("Save for everyone").click();
  await page.waitForTimeout(500);
  await shot("custom-saved");
});

await step("it shows who made it", async () => {
  if (!(await page.getByRole("searchbox").count())) await button(/^Add exercises?$/).first().click();
  await page.getByRole("searchbox").last().fill(`prowler ${stamp}`);
  await page.getByText("Made by you").first().waitFor();
  await shot("made-by");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
});

await step("schedule a workout", async () => {
  await page.getByLabel("Workout name").fill(`Flow day ${stamp}`);
  await shot("workout-plan", true);
  await button("Schedule", true).click();
  await button("Tomorrow").click();
  await page.getByLabel("Start time").fill("17:30");
  await shot("schedule");
  await button(/^Schedule for Tomorrow/).click();
  await page.waitForURL(/\/log$/);
  await page.getByText(`Flow day ${stamp}`).first().waitFor();
  await shot("hub-coming-up", true);
});

await step("the plan opens with its exercises, and starts", async () => {
  await page.getByRole("link", { name: new RegExp(`Flow day ${stamp}`) }).click();
  await page.getByText(/Planned for/).waitFor();
  want((await page.locator("[data-sortable]").count()) >= 1, "the exercises are gone");
  await shot("plan-open");
  await button("Start workout").click();
  await page.getByText("Duration").first().waitFor();
  await page.locator("table").first().getByRole("textbox").first().fill("8");
  await button(/^Mark set 1 done/).first().click();
  await page.waitForTimeout(300);
  want((await button("Skip rest").count()) === 0, "a rest countdown came up without asking");
  await shot("live");
});

await step("the rest timer is there for those who want it", async () => {
  await button("Rest timer settings").click();
  const sw = page.getByRole("switch", { name: /Rest timer/ });
  if (!(await sw.isChecked())) await sw.click({ force: true });
  await page.getByRole("dialog").getByRole("button", { name: "2:00" }).or(page.getByRole("dialog").getByRole("button", { name: /^2\s?m/ })).first().click();
  await shot("rest-settings");
  await page.waitForTimeout(700);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.locator("table").first().getByRole("textbox").nth(1).fill("8");
  await button(/^Mark set 2 done/).first().click();
  await button("Skip rest").waitFor();
  await shot("rest-running");
});

await step("finish, and the plan is done", async () => {
  await button("Finish", true).click();
  await page.waitForTimeout(300);
  await shot("finish");
  await button(/^Post workout/).click();
  await page.waitForURL(BASE + "/");
  await go("/log");
  want((await page.getByText(`Flow day ${stamp}`).count()) === 0, "a finished plan is still coming up");
});

await step("log a workout that already happened", async () => {
  await go("/log/workout");
  await button("Log a finished workout").click();
  await addExercise("push up", /push-?ups?/i);
  await page.locator("table").first().getByRole("textbox").first().fill("20");
  want((await page.getByText("Duration").count()) === 0, "it runs a clock");
  want(await button("Finish", true).isEnabled(), "a filled set doesn't count");
  await shot("after");
  const over = button("Discard");
  if (await over.count()) await over.click();
});

await step("calendar plan with a time", async () => {
  await go("/calendar");
  await button("Plan", true).click();
  await page.getByLabel("Name").fill(`Evening run ${stamp}`);
  await page.getByLabel("Start time (optional)").fill("23:58");
  await shot("plan-form");
  await button("Add to calendar").click();
  await page.getByText(`Evening run ${stamp}`).first().waitFor();
  await shot("calendar", true);
});

await step("calendar week: move and undo", async () => {
  await go("/calendar?view=week");
  const plan = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Move / }) }).last();
  const name = (await plan.getByRole("button", { name: /^Move / }).getAttribute("aria-label")).replace("Move ", "");
  await plan.getByRole("button", { name: /^Move / }).click();
  await page.getByRole("dialog").getByRole("group", { name: "Move to" }).getByRole("button").last().click();
  await page.getByText(`${name} moved to`).waitFor();
  await button("Undo").click();
  await page.getByRole("button", { name: `Move ${name}` }).last().waitFor();
  await shot("calendar-week", true);
});

await step("group calendar: join and leave", async () => {
  await go("/calendar?who=all&view=week");
  await button("I’m in").first().click();
  await page.getByText(/^You’re in\./).waitFor();
  await page.getByRole("button", { name: /^You’re in for/ }).first().click();
  await page.getByText(/is off your calendar/).waitFor();
  await shot("calendar-group", true);
});

await step("a stretch with several areas", async () => {
  await go("/log/stretch");
  await page.getByRole("searchbox").fill("hamstring streched");
  await page.waitForTimeout(200);
  await shot("stretch-search");
  await page.getByRole("searchbox").fill(stamp);
  await button(new RegExp(`^Add “${stamp}`)).click();
  await page.locator('[data-muscle="hamstrings"]').first().click();
  await page.locator('[data-muscle="calves"]').first().click();
  await shot("custom-stretch");
  await button("Save for everyone").click();
  await page.getByText("Made by you").first().waitFor();
  await shot("stretch-saved");
});

await step("weigh-ins have no private switch", async () => {
  await go("/log/weight");
  await button(/Save weigh-in/).waitFor();
  want((await page.getByRole("switch").count()) === 0, "a switch is left");
  await shot("weight", true);
});

await step("calorie plan by deficit", async () => {
  await go("/settings");
  await page.getByRole("heading", { name: "Calories and macros" }).scrollIntoViewIfNeeded();
  want((await page.getByRole("switch", { name: /Share weight/ }).count()) === 0, "weight can still be hidden");
  await page.getByRole("radio", { name: "Gain" }).click();
  await page.getByRole("textbox", { name: "Daily surplus" }).waitFor();
  await page.getByRole("radio", { name: "Lose" }).click();
  await page.getByRole("textbox", { name: "Daily deficit" }).fill(String(300 + 10 * Math.floor(Math.random() * 40)));
  await page.waitForTimeout(200);
  await shot("calorie-plan", true);
  const wide = await page.evaluate(() => [...document.querySelectorAll("main input")].filter((el) => el.getBoundingClientRect().right > innerWidth).length);
  want(wide === 0, `${wide} inputs run off the screen`);
  await button("Save plan").click();
  await page.getByText("Calorie plan saved").waitFor();
});

await step("macros on a meal", async () => {
  await page.goto(`${BASE}/settings`);
  const sw = page.getByRole("switch", { name: /Track macros/ });
  await sw.waitFor();
  if (!(await sw.isChecked())) await sw.click({ force: true });
  await page.waitForTimeout(400);
  await go("/log/meal");
  await button("Add food").click();
  await page.getByLabel("Food 1 name").pressSequentially("chiken bre");
  await page.getByRole("list", { name: "Matching foods" }).waitFor();
  await shot("food-suggest");
  await page.getByRole("list", { name: "Matching foods" }).getByRole("button").first().click();
  await button("Add food").click();
  await page.getByLabel("Food 2 name").fill("Mystery stew");
  await page.getByLabel("Mystery stew protein in grams").fill("20");
  await page.getByLabel("Mystery stew fat in grams").fill("10");
  want((await page.getByLabel("Mystery stew calories").inputValue()) === "170", `calories are ${await page.getByLabel("Mystery stew calories").inputValue()}`);
  await shot("meal-macros", true);
  await button("Post meal").click();
  await page.waitForURL(BASE + "/");
  await shot("meal-posted");
});

await step("food library search", async () => {
  await go("/log/meal");
  await button("Food library").click();
  await page.getByRole("searchbox").last().fill("yogrt");
  await page.waitForTimeout(200);
  await shot("food-library");
  await page.keyboard.press("Escape");
});

await step("today's food, and the week", async () => {
  await go("/log?group=food");
  await page.getByRole("heading", { name: "Today", exact: true }).waitFor();
  await page.waitForTimeout(500);
  await shot("hub-food", true);
  await go("/log/calories");
  await shot("calories", true);
  await go("/progress");
  await page.getByRole("heading", { name: "Macros this week" }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await page.getByRole("heading", { name: "Macros this week" }).locator("xpath=ancestor::section").screenshot({ path: `${OUT}food-week-${WIDTH}-${MODE}.png` });
});

await step("search everything", async () => {
  for (const [q, name] of [["rdl", /romanian/i], ["roza", /rosa/i], ["benchpress", /bench/i]]) {
    await page.goto(`${BASE}/search?q=${encodeURIComponent(q)}`);
    await page.getByText(name).first().waitFor({ timeout: 5000 });
  }
  await page.goto(`${BASE}/search?q=rdl`);
  await page.waitForTimeout(900);
  await shot("search");
});

await step("goal lift picker and admin form", async () => {
  await page.goto(`${BASE}/progress`);
  await button("New goal").click();
  await page.getByLabel("What are you tracking?").selectOption("lift");
  await page.getByRole("searchbox", { name: "Exercise" }).fill("dedlift");
  await shot("goal-lift");
  await page.goto(`${BASE}/admin`);
  await page.getByRole("radio", { name: "Library" }).click();
  await page.getByLabel("Filter").fill(`prowler ${stamp}`);
  await button(new RegExp(`^Edit .*${stamp}`)).click();
  await shot("admin-edit");
  await button("Save changes").click();
  await page.getByText(/updated$/).first().waitFor();
});

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n- ${[...new Set(problems)].join("\n- ")}` : "\nNo problems.");
process.exit(problems.length ? 1 : 0);
