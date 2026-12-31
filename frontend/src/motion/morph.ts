import { flushSync } from "react-dom";
import { isMotionReduced } from "../theme/appearance";

/** Longest wait for the next screen. Past it the change simply isn't animated. */
const PATIENCE_MS = 350;

/** The screen is frozen while the next one renders. Past this, moving there plainly feels better. */
const TOO_LONG_MS = 220;

/** Off for the rest of the visit once this device proves slow. Always off in Apple's engine: the
    WebKit build we test with crashes when a page changes inside a transition. */
let off = typeof navigator !== "undefined" && navigator.vendor.startsWith("Apple");

/** Resolves once AppShell has swapped to another route. */
function nextRoute(): Promise<void> {
  const route = () => document.querySelector<HTMLElement>("[data-route]")?.dataset.route;
  const before = route();
  return new Promise((resolve) => {
    const done = () => {
      watch.disconnect();
      window.clearTimeout(timer);
      resolve();
    };
    const watch = new MutationObserver(() => {
      const now = route();
      if (now && now !== before) done();
    });
    const timer = window.setTimeout(done, PATIENCE_MS);
    watch.observe(document.body, { childList: true, subtree: true });
  });
}

const visible = (el: Element | null): el is HTMLElement => {
  if (!(el instanceof HTMLElement)) return false;
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight;
};

interface Morph {
  /** Does the navigation. */
  go: () => void;
  /** What is on screen now. */
  from: Element | null;
  /** Finds the same thing on the next screen. */
  to: string;
  name: "post" | "glyph";
  back?: boolean;
}

/**
 * Goes to another screen while one element travels to its place there: a feed card opening into its
 * page, an activity's icon moving into the header. Uses the browser's View Transitions, so nothing is
 * measured or animated until it's needed. Without them, or with reduced motion, it just navigates.
 */
export function morph({ go, from, to, name, back }: Morph) {
  if (off || typeof document.startViewTransition !== "function" || isMotionReduced() || !visible(from)) return go();
  const root = document.documentElement;
  root.dataset.morph = name;
  from.style.viewTransitionName = name;
  let target: HTMLElement | null = null;
  const transition = document.startViewTransition(async () => {
    const start = performance.now();
    const arrived = nextRoute();
    go();
    await arrived;
    if (performance.now() - start > TOO_LONG_MS) off = true;
    from.style.viewTransitionName = "";
    // The page under a travelling card stays still; under an icon it slides the way you're going.
    // Set on the page itself and left there: taking it away later would play its entrance again.
    const page = document.querySelector<HTMLElement>("[data-route]");
    if (page) page.style.animationName = name === "post" ? "none" : back ? "slide-back" : "slide-forward";
    const el = document.querySelector(to);
    if (visible(el)) {
      target = el;
      target.style.viewTransitionName = name;
    }
  });
  transition.ready.catch(() => undefined); // skipped, for example because another one started
  transition.finished.catch(() => undefined).finally(() => {
    if (target) target.style.viewTransitionName = "";
    delete root.dataset.morph;
  });
}

/** Fades the whole screen from one look to the next, for a change of colors. */
export function crossfade(change: () => void) {
  if (off || typeof document.startViewTransition !== "function" || isMotionReduced()) return change();
  const transition = document.startViewTransition(() => flushSync(change));
  transition.ready.catch(() => undefined); // skipped, for example because another one started
  transition.finished.catch(() => undefined);
}

/** True for a click the app should handle itself: not "open in a new tab" and the like. */
export const plainClick = (e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) =>
  e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
