import { describe, expect, it } from "vitest";
import { est1RM, formatClock, formatDuration, formatSeconds, mealTypeForHour, plural, relativeTime } from "../util";

describe("time and number formatting", () => {
  it("formats durations", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(60)).toBe("1h");
    expect(formatDuration(95)).toBe("1h 35m");
  });

  it("formats a running clock", () => {
    expect(formatClock(5)).toBe("0:05");
    expect(formatClock(754)).toBe("12:34");
    expect(formatClock(3723)).toBe("1:02:03");
    expect(formatClock(-4)).toBe("0:00");
  });

  it("formats holds", () => {
    expect(formatSeconds(30)).toBe("30s");
    expect(formatSeconds(60)).toBe("1 min");
    expect(formatSeconds(90)).toBe("1m 30s");
  });

  it("pluralises", () => {
    expect(plural(1, "set")).toBe("1 set");
    expect(plural(3, "set")).toBe("3 sets");
    expect(plural(2, "more stretch", "more stretches")).toBe("2 more stretches");
  });

  it("says how long ago", () => {
    const now = Date.UTC(2026, 5, 1, 12);
    expect(relativeTime(now - 20_000, now)).toMatch(/now/i);
    expect(relativeTime(now - 5 * 60_000, now)).toMatch(/5/);
  });
});

describe("training math", () => {
  it("estimates a one-rep max (Epley)", () => {
    expect(est1RM(200, 1)).toBe(200);
    expect(est1RM(200, 5)).toBeCloseTo(233.3, 1);
  });

  it("guesses the meal from the hour", () => {
    expect(mealTypeForHour(7)).toBe("breakfast");
    expect(mealTypeForHour(12)).toBe("lunch");
    expect(mealTypeForHour(18.5)).toBe("dinner");
    expect(mealTypeForHour(15.5)).toBe("snack");
    expect(mealTypeForHour(22)).toBe("snack");
  });
});
