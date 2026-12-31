import { describe, expect, it } from "vitest";
import { badgeSummary } from "../badges";

const badge = (name: string) => ({ name, description: `About ${name}` });

describe("badgeSummary", () => {
  it("names a single badge and says what it was for", () => {
    expect(badgeSummary([badge("First step")])).toEqual({ headline: "First step", detail: "About First step" });
  });
  it("counts several and lists the first four", () => {
    expect(badgeSummary(["A", "B"].map(badge))).toEqual({ headline: "Earned 2 badges", detail: "A, B" });
    expect(badgeSummary(["A", "B", "C", "D", "E", "F"].map(badge)).detail).toBe("A, B, C, D and 2 more");
  });
});
