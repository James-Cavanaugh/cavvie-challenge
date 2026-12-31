import { describe, expect, it } from "vitest";
import { groupTitle, unseenMilestones } from "../group";
import type { GroupProgress } from "../../data/types";

const group: GroupProgress = {
  totals: [],
  reached: [
    { id: "miles:500", kind: "miles", target: 500, at: 3 },
    { id: "activities:500", kind: "activities", target: 500, at: 2 },
    { id: "weeks:1", kind: "weeks", target: 1, at: 1 },
  ],
};

describe("group milestones", () => {
  it("names each kind", () => expect(group.reached.map(groupTitle)).toEqual(["500 miles together", "500 activities together", "First week with everyone in"]));
  it("a first visit has no news", () => expect(unseenMilestones(group, null)).toEqual([]));
  it("shows only what's new, oldest first", () => expect(unseenMilestones(group, ["weeks:1"]).map((r) => r.id)).toEqual(["activities:500", "miles:500"]));
});
