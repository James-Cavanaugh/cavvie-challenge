import { BACK, FIGURE_BOX, FRONT, type Figure } from "../art/figures";
import type { Muscle } from "../data/types";
import { cx } from "../lib/util";
import s from "./BodyMap.module.css";

/** What the two whole-body kinds of work light up. */
const WHOLE: Partial<Record<Muscle, Muscle[]>> = {
  cardio: ["chest", "quads", "calves"],
  "full-body": [...FRONT.parts, ...BACK.parts].map((p) => p.muscle),
};
const spread = (list: Muscle[]) => new Set(list.flatMap((m) => WHOLE[m] ?? [m]));
const shown = (figure: Figure, muscles: Set<Muscle>) => new Set(figure.parts.filter((p) => muscles.has(p.muscle)).map((p) => p.muscle)).size;

/**
 * The body from the post art, small, with the worked muscles lit up. It shows whichever side has more of
 * the main muscles. Small ones leave out the resting muscles, which would only blur.
 */
export function BodyMap({
  primary,
  secondary = [],
  size = 28,
  className,
}: {
  primary: Muscle[];
  secondary?: Muscle[];
  /** Rendered height in px; width follows the figure. */
  size?: number;
  className?: string;
}) {
  const lit = spread(primary);
  const soft = spread(secondary);
  const figure = shown(BACK, lit) > shown(FRONT, lit) ? BACK : FRONT;
  const draw = (test: (m: Muscle) => boolean) =>
    figure.parts
      .filter((p) => test(p.muscle))
      .map((p) => p.d)
      .join("");
  const half = (
    <>
      {size >= 64 && <path d={draw((m) => !lit.has(m) && !soft.has(m))} className={s.rest} />}
      <path d={draw((m) => soft.has(m) && !lit.has(m))} className={s.soft} />
      <path d={draw((m) => lit.has(m))} className={s.lit} />
    </>
  );
  return (
    <svg className={cx(s.map, className)} viewBox={FIGURE_BOX} width={(size * 118) / 222} height={size} aria-hidden="true" focusable="false">
      <path d={figure.body} className={s.skin} />
      {half}
      <g transform="scale(-1 1)">{half}</g>
    </svg>
  );
}

/** The same glyph seated in the 40px tile used by picker and list rows. */
export function BodyTile({ primary, secondary, className }: { primary: Muscle[]; secondary?: Muscle[]; className?: string }) {
  return (
    <span className={cx(s.tile, className)}>
      <BodyMap primary={primary} secondary={secondary} size={36} />
    </span>
  );
}
