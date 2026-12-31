import { useRef, useState, type PointerEvent } from "react";
import { Link } from "react-router";
import { useDragControls } from "motion/react";
import * as m from "motion/react-m";
import { CalendarArrowUp, Pencil, Play, Plus } from "lucide-react";
import type { CalendarDay, DayPlan } from "../../data/types";
import { useStore } from "../../state/store";
import { Avatar, CategoryGlyph, IconButton } from "../../components/ui";
import { isRest, parseDay, worthShowing } from "../../lib/calendar";
import { spring } from "../../motion/tokens";
import { clock, cx, timeOfDay } from "../../lib/util";
import { Faces } from "./Faces";
import { logHref, PLAN_KIND } from "./kinds";
import { JoinButton, PlanTick, type PlanActions } from "./PlanRow";
import s from "../Calendar.module.css";

interface Props {
  days: Record<string, CalendarDay>;
  list: string[];
  today: string;
  group: boolean;
  /** Plans can be added and moved here. */
  editable: boolean;
  busy: boolean;
  from: number;
  on: PlanActions;
  onDrop: (plan: DayPlan, day: string, to: string) => void;
  onPlan: (day: string) => void;
  onOpenDay: (day: string) => void;
}

/** The day column under the pointer. */
function dayAt(x: number, y: number): string | null {
  // The dragged card sits inside its own column, so only a column itself counts, not what is in one.
  for (const el of document.elementsFromPoint(x, y)) if (el instanceof HTMLElement && el.dataset.day) return el.dataset.day;
  return null;
}

/** Seven days with everything on them written out. Columns on a wide screen, a list on a phone. */
export function WeekBoard({ days, list, today, group, editable, busy, from, on, onDrop, onPlan, onOpenDay }: Props) {
  const { me, userById } = useStore();
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  return (
    <ol key={list[0]} className={cx(s.week, dragging && s.weekDragging)} aria-busy={busy} style={{ ["--from" as string]: `${from * 28}px` }}>
      {list.map((day) => {
        const cell = days[day];
        const plans = (cell?.plans ?? []).filter((p) => p.kind !== "rest" && (!group || worthShowing(p, day, me.id, today)));
        const posts = cell?.posts ?? [];
        const date = parseDay(day);
        return (
          <li key={day} data-day={day} className={cx(s.weekDay, day === today && s.weekToday, day < today && s.weekPast, over === day && s.weekOver)}>
            <div className={s.weekHead}>
              <button type="button" className={s.weekDate} onClick={() => onOpenDay(day)} aria-label={`Open ${date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}`}>
                <span className={s.weekName}>{date.toLocaleDateString(undefined, { weekday: "short" })}</span>
                <span className={cx(s.weekNum, "num")}>{date.getDate()}</span>
              </button>
              {editable && day >= today && <IconButton icon={Plus} label={`Plan something for ${date.toLocaleDateString(undefined, { weekday: "long" })}`} size={18} onClick={() => onPlan(day)} />}
            </div>
            <ul className={s.weekItems}>
              {isRest(cell) && !group && (
                <li className={s.weekRest}>
                  <PLAN_KIND.rest.icon size={16} aria-hidden /> Rest day
                </li>
              )}
              {plans.map((p) => (
                <WeekPlan
                  key={p.id}
                  plan={p}
                  day={day}
                  today={today}
                  group={group}
                  movable={p.userId === me.id && !p.done}
                  on={on}
                  onOver={setOver}
                  onDragging={setDragging}
                  onDrop={(to) => to !== day && onDrop(p, day, to)}
                />
              ))}
              {posts.map((p) => (
                <li key={p.id}>
                  <Link to={`/post/${p.id}`} className={s.weekPost}>
                    <span className={s.postGlyph}>
                      <CategoryGlyph kind={p.kind} size={28} />
                      {group && <Avatar user={userById(p.userId)} size={18} className={s.postFace} />}
                    </span>
                    <span className={s.itemText}>
                      <span className={s.weekTitle}>{p.title}</span>
                      <span className={s.weekMeta}>{group && `${userById(p.userId).name.split(" ")[0]} · `}<span className={s.weekTime}>{clock(p.at)}</span></span>
                    </span>
                  </Link>
                </li>
              ))}
              {!plans.length && !posts.length && !(isRest(cell) && !group) && <li className={s.weekEmpty}>{day < today ? "Nothing logged" : "Open"}</li>}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

interface WeekPlanProps {
  plan: DayPlan;
  day: string;
  today: string;
  group: boolean;
  movable: boolean;
  on: PlanActions;
  onOver: (day: string | null) => void;
  onDragging: (on: boolean) => void;
  onDrop: (to: string) => void;
}

/** A plan's card. A mouse drags it to another day; the Move button does the same for touch and keyboards. */
function WeekPlan({ plan, day, today, group, movable, on, onOver, onDragging, onDrop }: WeekPlanProps) {
  const { me } = useStore();
  const controls = useDragControls();
  const target = useRef<string | null>(null);
  const href = plan.userId === me.id && !plan.done && day <= today ? logHref(plan, day, today) : null;
  const grab = (e: PointerEvent) => {
    if (!movable || e.pointerType !== "mouse" || e.button !== 0 || (e.target as Element).closest("a, button")) return;
    e.preventDefault(); // no text selection while dragging
    controls.start(e);
  };
  return (
    <m.li
      className={cx(s.weekPlan, plan.done && s.isDone, movable && s.movable)}
      style={{ ["--tint" as string]: PLAN_KIND[plan.kind].color }}
      layout="position"
      // A weekly plan can be here on several days: each needs an id of its own.
      layoutId={plan.weekly ? `plan-${plan.id}-${day}` : `plan-${plan.id}`}
      transition={spring.settle}
      drag={movable}
      dragControls={controls}
      dragListener={false}
      dragSnapToOrigin
      dragMomentum={false}
      onPointerDown={grab}
      onDragStart={() => onDragging(true)}
      onDrag={(e) => {
        if (!("clientX" in e)) return;
        target.current = dayAt(e.clientX, e.clientY);
        onOver(target.current === day ? null : target.current);
      }}
      onDragEnd={() => {
        onDragging(false);
        onOver(null);
        if (target.current) onDrop(target.current);
        target.current = null;
      }}
      whileDrag={{ scale: 1.03, zIndex: 5 }}
    >
      <div className={s.weekPlanTop}>
        <PlanTick plan={plan} day={day} today={today} onTick={on.tick} />
        <span className={s.itemText}>
          <span className={s.weekTitle}>{plan.title}</span>
          <span className={s.weekMeta}>{plan.startTime ? timeOfDay(plan.startTime) : PLAN_KIND[plan.kind].label}</span>
        </span>
      </div>
      {plan.notes && <p className={s.weekNotes}>{plan.notes}</p>}
      <div className={s.weekActions}>
        {(group || plan.going.length > 0) && <Faces ids={group ? [plan.userId, ...plan.going] : plan.going} size={22} className={s.weekFaces} />}
        <span className={s.push} />
        {href && (
          <Link to={href} className={s.weekStart} aria-label={`${day === today ? "Start" : "Log"} ${plan.title}`} data-tip={day === today ? "Start" : "Log it"}>
            <Play size={16} aria-hidden />
          </Link>
        )}
        <JoinButton plan={plan} day={day} today={today} on={on} />
        {movable && <IconButton icon={CalendarArrowUp} label={`Move ${plan.title}`} size={16} onClick={() => on.move(plan, day)} />}
        {plan.userId === me.id && <IconButton icon={Pencil} label={`Edit ${plan.title}`} size={16} onClick={() => on.edit(plan, day)} />}
      </div>
    </m.li>
  );
}
