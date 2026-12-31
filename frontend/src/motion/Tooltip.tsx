import { useEffect, useRef } from "react";
import s from "./Tooltip.module.css";

const WAIT_MS = 420;
/** Moving on to the next control within this time shows its tip at once. */
const WARM_MS = 350;

/**
 * The app's one tooltip, for anything with a `data-tip`. It repeats what a control's accessible name
 * already says, so it is hidden from assistive tech. Mouse and keyboard only: touch has no hover.
 * A popover, so it also shows above open sheets, which live in the browser's top layer.
 */
export function TooltipLayer() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tip = ref.current;
    if (!tip || typeof tip.showPopover !== "function") return;
    let target: HTMLElement | null = null;
    let timer = 0;
    let hiddenAt = -Infinity;
    let keyboard = false; // a sheet opened by mouse also moves the focus: no tip for that

    const hide = () => {
      window.clearTimeout(timer);
      if (tip.matches(":popover-open")) {
        tip.hidePopover();
        hiddenAt = performance.now();
      }
      target = null;
    };
    // A pending tip survives a scroll: it takes its place when it appears.
    const scrolled = () => tip.matches(":popover-open") && hide();
    const show = () => {
      const text = target?.dataset.tip;
      if (!target?.isConnected || !text) return;
      tip.textContent = text;
      if (!tip.matches(":popover-open")) tip.showPopover();
      const r = target.getBoundingClientRect();
      const { offsetWidth: w, offsetHeight: h } = tip;
      const above = r.top > h + 14;
      tip.dataset.side = above ? "top" : "bottom";
      tip.style.left = `${Math.round(Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8)))}px`;
      tip.style.top = `${Math.round(above ? r.top - h - 8 : r.bottom + 8)}px`;
    };
    const aim = (el: HTMLElement | null, now = false) => {
      if (el === target) return;
      const warm = tip.matches(":popover-open") || performance.now() - hiddenAt < WARM_MS;
      if (el && tip.matches(":popover-open")) {
        target = el; // slide straight over
        return show();
      }
      hide();
      if (!el) return;
      target = el;
      timer = window.setTimeout(show, now || warm ? 0 : WAIT_MS);
    };
    const find = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>("[data-tip]") : null);

    const over = (e: PointerEvent) => e.pointerType === "mouse" && aim(find(e));
    const focus = (e: FocusEvent) => {
      const el = find(e);
      if (keyboard && el?.matches(":focus-visible")) aim(el, true);
    };
    const down = () => {
      keyboard = false;
      hide();
    };
    const key = (e: KeyboardEvent) => {
      keyboard = true;
      if (e.key === "Escape") hide();
    };
    const on = { capture: true, passive: true };
    document.addEventListener("pointerover", over, on);
    document.addEventListener("pointerdown", down, on);
    document.addEventListener("focusin", focus, on);
    document.addEventListener("focusout", hide, on);
    document.addEventListener("scroll", scrolled, on);
    document.addEventListener("keydown", key, on);
    document.documentElement.addEventListener("pointerleave", hide);
    return () => {
      hide();
      document.removeEventListener("pointerover", over, on);
      document.removeEventListener("pointerdown", down, on);
      document.removeEventListener("focusin", focus, on);
      document.removeEventListener("focusout", hide, on);
      document.removeEventListener("scroll", scrolled, on);
      document.removeEventListener("keydown", key, on);
      document.documentElement.removeEventListener("pointerleave", hide);
    };
  }, []);
  return <div ref={ref} popover="manual" className={s.tip} aria-hidden data-tooltip />;
}
