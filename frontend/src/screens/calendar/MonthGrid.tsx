import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { BedDouble, Check } from "lucide-react";
import type { CalendarDay, PostKind } from "../../data/types";
import { useStore } from "../../state/store";
import { CATEGORY, LOG_CATEGORIES } from "../../lib/categories";
import { addDays, addMonths, isRest, level, monthOf, parseDay, range } from "../../lib/calendar";
import { cx, weekdayIndex } from "../../lib/util";
import { Faces } from "./Faces";
import { PLAN_KIND, POST_KIND } from "./kinds";
import s from "../Calendar.module.css";

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

interface Props {
  days: Record<string, CalendarDay>;
  /** Any day of the month to show. */
  month: string;
  selected: string;
  today: string;
  /** Everyone's month: faces instead of marks. */
  group: boolean;
  busy: boolean;
  /** Which side the month slides in from: -1, 0 or 1. */
  from: number;
  onSelect: (day: string) => void;
}

const longDay = (day: string) => parseDay(day).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

export function MonthGrid({ days, month, selected, today, group, busy, from, onSelect }: Props) {
  const { userById } = useStore();
  const grid = useRef<HTMLDivElement>(null);
  // The new day can be in a month that isn't drawn yet, so focus follows once it is.
  const byKey = useRef(false);
  const at = useRef(selected); // ahead of `selected` when keys come faster than renders
  useLayoutEffect(() => {
    if (byKey.current) grid.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    byKey.current = false;
    at.current = selected;
  }, [selected]);
  const { first, last } = monthOf(month);
  const list = range(first, last);
  const cells: (string | null)[] = [...Array.from({ length: weekdayIndex(first) }, () => null), ...list];
  while (cells.length % 7) cells.push(null);

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const to = step ? addDays(at.current, step) : e.key === "PageUp" ? addMonths(at.current, -1) : e.key === "PageDown" ? addMonths(at.current, 1) : null;
    if (!to) return;
    e.preventDefault();
    onSelect(to);
    byKey.current = true;
    at.current = to;
  };

  const cell = (d: string) => {
    const info = days[d];
    const rest = isRest(info);
    const kinds = [...new Set(info?.posts.map((p) => p.kind) ?? [])];
    const plans = (info?.plans ?? []).filter((p) => p.kind !== "rest");
    const open = plans.filter((p) => !p.done);
    // Done without a post of its kind: nothing else on the day would show it.
    const ticked = plans.filter((p) => p.done && !kinds.includes(POST_KIND[p.kind] as PostKind));
    const people = [...new Set(info?.posts.map((p) => p.userId) ?? [])];
    const coming = [...new Set(open.flatMap((p) => [p.userId, ...p.going]))].filter((id) => !people.includes(id));
    const marks = [
      ...kinds.map((k) => ({ key: k as string, Icon: CATEGORY[k].icon, color: CATEGORY[k].color as string | undefined })),
      ...(ticked.length ? [{ key: "ticked", Icon: Check, color: "var(--volt-text)" }] : []),
      ...open.map((p) => ({ key: p.id, Icon: PLAN_KIND[p.kind].icon, color: undefined })),
    ].map(({ key, Icon, color }) => (
      <span key={key} className={cx(s.mark, !color && s.markPlan)} style={color ? { color } : undefined}>
        <Icon strokeWidth={2.25} />
      </span>
    ));
    const label = [
      longDay(d),
      group ? (people.length ? `${people.map((id) => userById(id).name.split(" ")[0]).join(", ")} logged` : "") : info?.posts.length ? `${info.posts.length} logged` : "",
      open.length ? `${open.length} planned` : "",
      ticked.length ? `${ticked.length} done` : "",
      rest ? "rest day" : "",
    ]
      .filter(Boolean)
      .join(", ");
    return (
      <span role="gridcell" key={d} className={s.slot}>
        <button
          type="button"
          className={cx(s.cell, d === today && s.today, d === selected && s.selected, d > today && s.future)}
          data-level={group ? Math.min(4, Math.ceil(people.length / 2)) : level(info)}
          aria-pressed={d === selected}
          aria-current={d === today ? "date" : undefined}
          aria-label={label}
          tabIndex={d === selected ? 0 : -1}
          onClick={() => onSelect(d)}
        >
          <span className={cx(s.date, "num")}>{Number(d.slice(8))}</span>
          {group ? (
            <span className={s.crowd}>
              {people.length > 0 ? <Faces ids={people} size={17} /> : coming.length > 0 && d >= today && <Faces ids={coming} size={17} className={s.coming} />}
            </span>
          ) : (
            <span className={s.marks} aria-hidden>
              {marks.length > 3 ? marks.slice(0, 2) : marks}
              {marks.length > 3 && <span className={cx(s.moreMarks, "num")}>+{marks.length - 2}</span>}
              {rest && !kinds.length && !open.length && <BedDouble className={s.restMark} strokeWidth={2.25} />}
            </span>
          )}
        </button>
      </span>
    );
  };

  return (
    <div ref={grid} className={s.grid} role="grid" aria-labelledby="period" aria-busy={busy} onKeyDown={onKeyDown}>
      <div role="row" className={s.weekRow}>
        {WEEKDAYS.map((i) => {
          const day = new Date(2024, 0, 1 + i); // a Monday
          return (
            <span role="columnheader" key={i} className={s.weekday} aria-label={day.toLocaleDateString(undefined, { weekday: "long" })}>
              {day.toLocaleDateString(undefined, { weekday: "narrow" })}
            </span>
          );
        })}
      </div>
      <div key={first} role="rowgroup" className={s.month} style={{ ["--from" as string]: `${from * 28}px` }}>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <div role="row" className={s.weekRow} key={r}>
            {cells.slice(r * 7, r * 7 + 7).map((d, i) => (d ? cell(d) : <span role="gridcell" key={`x${i}`} className={s.blank} />))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Names every mark in use this month, so color is never alone. */
export function MonthLegend({ days, group }: { days: Record<string, CalendarDay>; group: boolean }) {
  const cells = Object.values(days);
  const kinds = LOG_CATEGORIES.filter((k) => cells.some((c) => c.posts.some((p) => p.kind === k)));
  const planned = cells.some((c) => c.plans.some((p) => p.kind !== "rest" && !p.done));
  if (group)
    return (
      <ul className={s.legend} aria-label="Legend">
        <li>Faces: who logged something</li>
        {planned && <li>Faded faces: who has a plan ahead</li>}
      </ul>
    );
  return (
    <ul className={s.legend} aria-label="Legend">
      {kinds.map((k) => {
        const Icon = CATEGORY[k].icon;
        return (
          <li key={k}>
            <span className={s.mark} style={{ color: CATEGORY[k].color }} aria-hidden>
              <Icon strokeWidth={2.25} />
            </span>
            {CATEGORY[k].plural}
          </li>
        );
      })}
      {planned && (
        <li>
          <span className={cx(s.mark, s.markPlan)} aria-hidden>
            <PlanIcon strokeWidth={2} />
          </span>
          Planned
        </li>
      )}
      {cells.some(isRest) && (
        <li>
          <BedDouble className={s.restMark} strokeWidth={2.25} aria-hidden /> Rest day
        </li>
      )}
    </ul>
  );
}

const PlanIcon = PLAN_KIND.other.icon;
