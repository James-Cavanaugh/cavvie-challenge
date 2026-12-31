import type { CSSProperties, ReactElement } from "react";
import type { Post } from "../data/types";
import { stretchById } from "../data/library";
import { useStore } from "../state/store";
import { muscleWork, workoutTotals, type MuscleWork } from "../lib/stats";
import { cx } from "../lib/util";
import { BACK, FIGURE_BOX, FRONT, ON_BACK, ON_FRONT, poseFor, type Figure } from "./figures";
import s from "./PostArt.module.css";

/**
 * The picture on a post, drawn from what was logged: the muscles worked, the distance covered, the
 * stretch held. Decorative, because the numbers beside it say the same in text. It never shows more
 * than the post does: private values arrive empty from the server and draw as a blank dial or plate.
 */
export function PostArt({ post }: { post: Post }) {
  const { state } = useStore();
  const art = draw(post, state.customExercises);
  return art && <div className={s.art} style={{ color: `var(--cat-${post.kind})` }} aria-hidden>{art}</div>;
}

function draw(post: Post, custom: Parameters<typeof workoutTotals>[1]): ReactElement | null {
  const d = post.data;
  switch (d.type) {
    case "workout": {
      const t = workoutTotals(d, custom);
      if (t.isCardio && (t.distance > 0 || t.cardioMin > 0)) return <Lanes amount={t.distance || t.cardioMin / 10} />;
      return <Bodies work={muscleWork(d, custom)} />;
    }
    case "stretch": {
      const longest = [...d.stretches].sort((a, b) => b.holdSec * b.rounds - a.holdSec * a.rounds)[0];
      const area = longest && stretchById(longest.stretchId)?.areas[0];
      return <PoseArt {...poseFor(area ?? "full-body")} />;
    }
    case "meal":
      return <Plate parts={d.items.map((i) => (d.caloriesHidden ? 1 : i.calories || 0))} />;
    case "weight":
      return <Dial change={d.value === null ? null : (d.change ?? null)} />;
    case "calories":
      return <Gauge part={d.consumed !== null && d.target ? Math.min(1, d.consumed / d.target) : null} />;
    default:
      return null;
  }
}

/* ---------- Muscles ---------- */

function Bodies({ work }: { work: MuscleWork }) {
  const score = (list: string[]) => Object.entries(work).reduce((n, [muscle, w]) => n + (list.includes(muscle) ? w : 0), 0);
  const front = score(ON_FRONT);
  const back = score(ON_BACK);
  // The side that worked more comes first. A phone has room for that one only.
  const views = back > front ? ([BACK, FRONT] as const) : ([FRONT, BACK] as const);
  return (
    <div className={s.bodies}>
      {views.map((figure, i) => (
        <Body key={i} figure={figure} work={work} second={i === 1} />
      ))}
    </div>
  );
}

function Body({ figure, work, second }: { figure: Figure; work: MuscleWork; second?: boolean }) {
  const half = (
    <>
      <path d={figure.parts.map((p) => p.d).join("")} className={s.rest} />
      {figure.parts.map((p, i) => {
        const w = work[p.muscle];
        return w ? <path key={i} d={p.d} className={s.lit} style={{ opacity: 0.3 + 0.7 * w, "--i": i } as CSSProperties} /> : null;
      })}
    </>
  );
  return (
    <svg viewBox={FIGURE_BOX} className={cx(s.body, second && s.second)}>
      <path d={figure.body} className={s.skin} />
      <path d={figure.detail} className={s.detail} />
      {half}
      <g transform="scale(-1 1)">{half}</g>
    </svg>
  );
}

/* ---------- Distance ---------- */

const STEPS = [1, 2, 5, 10, 25, 50, 100];
const LANE = 11;

/** A running track: every lane is a mile (or 2, 5, 10… when it was far), the last one as far as it got. */
export function lanesFor(amount: number): number[] {
  const step = STEPS.find((n) => amount / n <= 5) ?? Math.ceil(amount / 5);
  const laps = amount / step;
  return Array.from({ length: Math.ceil(laps - 1e-6) }, (_, i) => Math.min(1, laps - i));
}

function Lanes({ amount }: { amount: number }) {
  const lanes = lanesFor(amount);
  const straight = 74;
  const track = (i: number) => {
    const r = 60 - i * LANE;
    return `M${100 - straight / 2} ${66 + r}H${100 + straight / 2}A${r} ${r} 0 0 0 ${100 + straight / 2} ${66 - r}H${100 - straight / 2}A${r} ${r} 0 0 0 ${100 - straight / 2} ${66 + r}Z`;
  };
  return (
    <svg viewBox="0 0 200 132" className={s.wide}>
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} d={track(i)} className={s.lane} />
      ))}
      {lanes.map((part, i) => (
        <path key={i} d={track(i)} pathLength={100} className={s.run} style={{ "--part": part * 100, "--i": i } as CSSProperties} />
      ))}
    </svg>
  );
}

/* ---------- Stretch ---------- */

function PoseArt({ head, limbs, lit }: ReturnType<typeof poseFor>) {
  const order = Object.entries(limbs).sort(([a], [b]) => Number(lit.includes(a)) - Number(lit.includes(b)));
  return (
    <svg viewBox="0 0 120 108" className={s.wide}>
      <circle cx={head[0]} cy={head[1]} r={8.5} className={s.rest} />
      {order.map(([name, d]) => (
        <path key={name} d={d} pathLength={100} className={cx(s.limb, name === "wall" && s.wall, lit.includes(name) && s.held)} />
      ))}
    </svg>
  );
}

/* ---------- Food, weight, calories ---------- */

function Plate({ parts }: { parts: number[] }) {
  const known = parts.filter((n) => n > 0);
  const slices = known.length > 0 ? known : parts.map(() => 1);
  const total = slices.reduce((a, b) => a + b, 0) || 1;
  const gap = slices.length > 1 ? 2.2 : 0;
  let from = 0;
  return (
    <svg viewBox="0 0 120 120" className={s.square}>
      <circle cx={60} cy={60} r={57} className={s.plate} />
      <g transform="rotate(-90 60 60)">
        {slices.map((n, i) => {
          const share = (n / total) * 100;
          const at = from;
          from += share;
          return <circle key={i} cx={60} cy={60} r={33} pathLength={100} className={s.slice} strokeDasharray={`${Math.max(0.6, share - gap)} 100`} strokeDashoffset={-at} style={{ opacity: 1 - (i % 4) * 0.2 }} />;
        })}
      </g>
    </svg>
  );
}

/** A scale's dial. The needle is today, the open mark is the weigh-in before. */
function Dial({ change }: { change: number | null }) {
  const spot = (deg: number, r: number) => [80 + r * Math.sin((deg * Math.PI) / 180), 88 - r * Math.cos((deg * Math.PI) / 180)];
  const tick = (deg: number, a: number, b: number) => `M${spot(deg, a).join(" ")}L${spot(deg, b).join(" ")}`;
  const before = change ? Math.max(-72, Math.min(72, -change * 9)) : null;
  return (
    <svg viewBox="0 0 160 96" className={s.wide}>
      {Array.from({ length: 33 }, (_, i) => (i - 16) * 5).map((deg) => (
        <path key={deg} d={tick(deg, deg % 20 === 0 ? 62 : 68, 76)} className={s.tick} />
      ))}
      {before !== null && <path d={tick(before, 54, 76)} className={s.before} />}
      <path d={tick(0, 12, 76)} className={s.needle} style={{ "--from": `${before ?? 0}deg` } as CSSProperties} />
      <circle cx={80} cy={88} r={7} className={s.hub} />
    </svg>
  );
}

function Gauge({ part }: { part: number | null }) {
  const d = "M24 104A52 52 0 1 1 96 104";
  return (
    <svg viewBox="0 0 120 116" className={s.square}>
      <path d={d} className={s.gauge} />
      {part !== null && part > 0 && <path d={d} pathLength={100} className={cx(s.gauge, s.gaugeOn)} style={{ "--part": part * 100 } as CSSProperties} />}
    </svg>
  );
}
