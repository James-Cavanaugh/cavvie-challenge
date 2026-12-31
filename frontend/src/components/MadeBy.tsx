import type { UserId } from "../data/types";
import { useStore } from "../state/store";
import s from "./MadeBy.module.css";

/** Marks something a member added to the library, with who it was. */
export function MadeBy({ item }: { item: { custom?: boolean; createdBy?: UserId | null } }) {
  const { state, me } = useStore();
  if (!item.custom) return null;
  const who = item.createdBy === me.id ? "you" : state.users.find((u) => u.id === item.createdBy)?.name.split(" ")[0];
  return <span className={s.tag}>Made by {who ?? "a former member"}</span>;
}
