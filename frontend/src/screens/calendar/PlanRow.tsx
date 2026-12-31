import { Link } from "react-router";
import { CalendarArrowUp, Check, Pencil, Play, UserRoundCheck, UserRoundPlus } from "lucide-react";
import type { DayPlan } from "../../data/types";
import { useStore } from "../../state/store";
import { Button, IconButton } from "../../components/ui";
import { canJoin } from "../../lib/calendar";
import { cx, plural, timeOfDay } from "../../lib/util";
import { Faces } from "./Faces";
import { logHref, PLAN_KIND } from "./kinds";
import s from "../Calendar.module.css";

/** What can be done with a plan on the calendar. The screen carries it out. */
export interface PlanActions {
  tick: (plan: DayPlan, day: string, done: boolean) => void;
  move: (plan: DayPlan, day: string) => void;
  edit: (plan: DayPlan, day: string) => void;
  join: (plan: DayPlan, day: string) => void;
  leave: (plan: DayPlan, day: string) => void;
}

/** The round button in front of a plan: ticks mine off, and shows the state of anyone else's. */
export function PlanTick({ plan, day, today, onTick }: { plan: DayPlan; day: string; today: string; onTick: PlanActions["tick"] }) {
  const { me } = useStore();
  const { icon: Icon, color } = PLAN_KIND[plan.kind];
  const mine = plan.userId === me.id && plan.kind !== "rest" && day <= today && (!plan.done || plan.ticked);
  const face = plan.done ? <Check size={18} strokeWidth={3} aria-hidden /> : <Icon size={18} aria-hidden style={{ color }} />;
  if (!mine) return <span className={cx(s.tick, plan.done && s.tickDone)}>{face}</span>;
  return (
    <button type="button" role="checkbox" aria-checked={plan.done} aria-label={`${plan.title}, done`} data-tip={plan.done ? "Not done after all" : "Mark as done"} className={cx(s.tick, s.tickable, plan.done && s.tickDone)} onClick={() => onTick(plan, day, !plan.done)}>
      {face}
    </button>
  );
}

export function JoinButton({ plan, day, today, on }: { plan: DayPlan; day: string; today: string; on: PlanActions }) {
  const { me } = useStore();
  if (canJoin(plan, day, me.id, today))
    return (
      <Button size="sm" icon={UserRoundPlus} onClick={() => on.join(plan, day)}>
        I’m in
      </Button>
    );
  if (plan.userId !== me.id && plan.going.includes(me.id) && day >= today)
    return (
      <Button size="sm" variant="ghost" icon={UserRoundCheck} aria-label={`You’re in for ${plan.title}. Leave it`} data-tip="Can’t make it" onClick={() => on.leave(plan, day)}>
        You’re in
      </Button>
    );
  return null;
}

const first = (name: string) => name.split(" ")[0];

/** One plan in the day panel, with everything there is to say and do about it. */
export function PlanRow({ plan, day, today, exercises, named, on }: { plan: DayPlan; day: string; today: string; exercises: number; named: boolean; on: PlanActions }) {
  const { me, userById } = useStore();
  const mine = plan.userId === me.id;
  const href = mine && !plan.done && day <= today ? logHref(plan, day, today) : null;
  const meta = [
    named && (mine ? "You" : first(userById(plan.userId).name)),
    plan.done && "Done",
    plan.startTime && timeOfDay(plan.startTime),
    PLAN_KIND[plan.kind].label,
    exercises > 0 && plural(exercises, "exercise"),
    plan.weekly && "every week",
  ].filter(Boolean);
  const others = plan.going.map((id) => (id === me.id ? "you" : first(userById(id).name)));
  return (
    <li className={cx(s.planItem, plan.done && s.isDone)}>
      <PlanTick plan={plan} day={day} today={today} onTick={on.tick} />
      <div className={s.planBody}>
        <div className={s.itemText}>
          <span className={s.itemTitle}>{plan.title}</span>
          <span className={s.itemMeta}>{meta.join(" · ")}</span>
          {plan.notes && <span className={s.planNotes}>{plan.notes}</span>}
          {others.length > 0 && (
            <span className={s.withWho}>
              <Faces ids={plan.going} size={20} max={4} /> With {others.length > 3 ? `${others.slice(0, 2).join(", ")} and ${others.length - 2} more` : others.join(", ").replace(/, ([^,]*)$/, " and $1")}
            </span>
          )}
        </div>
        <div className={s.planActions}>
          {href && (
            <Link to={href} className={s.startLink}>
              <Play size={14} aria-hidden /> {day === today ? "Start" : "Log it"}
            </Link>
          )}
          <JoinButton plan={plan} day={day} today={today} on={on} />
          {mine && !plan.done && <IconButton icon={CalendarArrowUp} label={`Move ${plan.title}`} size={18} onClick={() => on.move(plan, day)} />}
          {mine && <IconButton icon={Pencil} label={`Edit ${plan.title}`} size={18} onClick={() => on.edit(plan, day)} />}
        </div>
      </div>
    </li>
  );
}
