import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type RefObject } from "react";
import { cx } from "../lib/util";
import s from "./SlidingInput.module.css";

const HOLD_START = 3000;
const HOLD_END = 1800;
const SPEED = 45; // pixels a second
const FADE = 16; // the soft edge on the right, so the last letter has to clear it

/** Slides `text` left by this many pixels and back, every few seconds. */
function useSlide(text: RefObject<HTMLElement | null>, by: number) {
  useEffect(() => {
    if (!by || !text.current?.animate) return;
    // With reduced motion the text jumps to its end instead of sliding, so it can still be read.
    const slide = document.documentElement.dataset.motion === "reduced" ? 0 : (by / SPEED) * 1000;
    const total = HOLD_START + slide + HOLD_END + slide;
    const home = "translateX(0)";
    const end = `translateX(${-by}px)`;
    const run = text.current.animate(
      [
        { transform: home, offset: 0 },
        { transform: home, offset: HOLD_START / total, easing: "ease-in-out" },
        { transform: end, offset: (HOLD_START + slide) / total },
        { transform: end, offset: (HOLD_START + slide + HOLD_END) / total, easing: "ease-in-out" },
        { transform: home, offset: 1 },
      ],
      { duration: total, iterations: Infinity },
    );
    return () => run.cancel();
  }, [text, by]);
}

/** One line of text that slides when it doesn't fit, for titles people write themselves. */
export function SlidingText({ children }: { children: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [by, setBy] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const over = Math.ceil((text.current?.offsetWidth ?? 0) - el.clientWidth);
      setBy(over > 1 ? over + FADE : 0);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    if (text.current) watch.observe(text.current);
    return () => watch.disconnect();
  }, [children]);
  useSlide(text, by);
  return (
    <span ref={box} className={cx(s.line, by > 0 && s.faded)}>
      <span ref={text} className={s.text}>
        {children}
      </span>
    </span>
  );
}

/**
 * A one-line text box. When what's in it is too long to fit, the text slides to its end and back
 * every few seconds once you're done typing. Tapping it gives the normal text box again.
 */
export function SlidingInput({ wrapClassName, className, value, onFocus, onBlur, ...rest }: InputHTMLAttributes<HTMLInputElement> & { value: string; wrapClassName?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [typing, setTyping] = useState(false);
  const [over, setOver] = useState<{ by: number; style: CSSProperties } | null>(null);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    const measure = () => {
      const by = Math.ceil(el.scrollWidth - el.clientWidth);
      if (typing || by <= 1 || !el.clientWidth) return setOver(null);
      const c = getComputedStyle(el);
      const style = { left: el.offsetLeft + parseFloat(c.paddingLeft), top: el.offsetTop, width: el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), height: el.offsetHeight, font: c.font, letterSpacing: c.letterSpacing, color: c.color };
      setOver((was) => (was && was.by === by + FADE && was.style.width === style.width && was.style.font === style.font ? was : { by: by + FADE, style }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    let here = true;
    void document.fonts?.ready.then(() => here && measure());
    return () => {
      here = false;
      watch.disconnect();
    };
  }, [value, typing]);

  useSlide(text, over?.by ?? 0);

  return (
    <span className={cx(s.wrap, wrapClassName)} data-sliding={over ? "" : undefined}>
      <input
        ref={input}
        type="text"
        value={value}
        className={cx(className, over && s.behind)}
        onFocus={(e) => {
          setTyping(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setTyping(false);
          onBlur?.(e);
        }}
        {...rest}
      />
      {over && (
        <span className={s.window} style={over.style} aria-hidden>
          <span ref={text} className={s.text}>
            {value}
          </span>
        </span>
      )}
    </span>
  );
}
