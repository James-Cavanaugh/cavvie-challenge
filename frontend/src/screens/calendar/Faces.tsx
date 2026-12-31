import type { UserId } from "../../data/types";
import { useStore } from "../../state/store";
import { Avatar } from "../../components/ui";
import { cx } from "../../lib/util";
import s from "../Calendar.module.css";

/** A few overlapping faces, and a count for the rest. */
export function Faces({ ids, max = 3, size = 22, className }: { ids: UserId[]; max?: number; size?: number; className?: string }) {
  const { userById } = useStore();
  const shown = ids.length > max ? ids.slice(0, max - 1) : ids;
  return (
    <span className={cx(s.faces, className)} aria-hidden>
      {shown.map((id) => (
        <Avatar key={id} user={userById(id)} size={size} className={s.face} />
      ))}
      {ids.length > shown.length && (
        <span className={cx(s.face, s.more, "num")} style={{ width: size, height: size, fontSize: Math.round(size * 0.45) }}>
          +{ids.length - shown.length}
        </span>
      )}
    </span>
  );
}
