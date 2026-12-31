import type { GroupKind, GroupProgress } from "../data/types";
import { fmt } from "./util";

type Reached = Pick<GroupProgress["reached"][number], "kind" | "target">;

export const GROUP_LABEL: Record<GroupKind, string> = { activities: "activities together", miles: "miles together", weeks: "weeks with everyone in" };

export function groupTitle({ kind, target }: Reached): string {
  if (kind === "weeks" && target === 1) return "First week with everyone in";
  return `${fmt(target)} ${GROUP_LABEL[kind]}`;
}

/** Milestones this browser hasn't shown yet. Null `seen` means a first visit: nothing there is news. */
export function unseenMilestones(group: GroupProgress, seen: string[] | null): GroupProgress["reached"] {
  return seen === null ? [] : group.reached.filter((r) => !seen.includes(r.id)).reverse();
}
