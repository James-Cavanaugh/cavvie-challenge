import { useLayoutEffect, useRef } from "react";
import { isMotionReduced } from "../theme/appearance";

/**
 * Counts to a new value. Screen readers and first paint always get the real number,
 * and an interrupted count continues from what is on screen.
 */
export function Ticker({ value, format, className, still }: {
  value: number;
  format: (n: number) => string;
  className?: string;
  /** Start at the value and only count later changes. */
  still?: boolean;
}) {
  const el = useRef<HTMLSpanElement>(null);
  const shown = useRef(still ? value : 0);
  const fmt = useRef(format);
  fmt.current = format;

  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    const from = shown.current;
    if (from === value || isMotionReduced() || document.hidden) {
      shown.current = value;
      node.textContent = fmt.current(value);
      return;
    }
    let raf = 0;
    node.textContent = fmt.current(from);
    const start = performance.now();
    const whole = Number.isInteger(value);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 650);
      const at = from + (value - from) * (1 - (1 - t) ** 4);
      shown.current = t === 1 ? value : at;
      node.textContent = fmt.current(t === 1 ? value : whole ? Math.round(at) : at);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <span className={className}>
      <span ref={el} aria-hidden>
        {format(value)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
