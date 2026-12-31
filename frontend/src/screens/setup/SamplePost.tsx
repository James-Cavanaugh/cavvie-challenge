import { useState } from "react";
import { Dumbbell, Flame } from "lucide-react";
import { Avatar, Button, CategoryBadge, ProgressBar } from "../../components/ui";
import { useStore } from "../../state/store";
import { cx } from "../../lib/util";
import s from "./Setup.module.css";

/** A post as it will look with the chosen colors. The button works, so there is something to press. */
export function SamplePost() {
  const { me } = useStore();
  const [cheered, setCheered] = useState(false);
  const sets = cheered ? 5 : 4;
  return (
    <div className={s.stage} role="group" aria-label="Sample post">
      <div className={s.sample}>
        <div className={s.sampleTop}>
          <Avatar user={{ name: me.name, hue: me.hue, handle: me.handle, avatar: me.avatar }} size={40} />
          <span>
            <strong>{me.name}</strong>
            <span>Just now</span>
          </span>
          <CategoryBadge kind="workout" size="sm" />
        </div>
        <p className={s.sampleTitle}>Push day</p>
        <dl className={s.sampleStats}>
          <div>
            <dt>Time</dt>
            <dd className="num">42 min</dd>
          </div>
          <div>
            <dt>Sets</dt>
            <dd className="num">{sets} of 5</dd>
          </div>
          <div>
            <dt>Streak</dt>
            <dd className={cx("num", s.sampleStreak)}>
              <Flame size={18} aria-hidden /> 6
            </dd>
          </div>
        </dl>
        <ProgressBar value={sets} max={5} label="Sets done" />
        <Button variant={cheered ? "secondary" : "primary"} icon={Dumbbell} aria-pressed={cheered} onClick={() => setCheered((v) => !v)}>
          {cheered ? "Last set done" : "Check off the last set"}
        </Button>
      </div>
    </div>
  );
}
