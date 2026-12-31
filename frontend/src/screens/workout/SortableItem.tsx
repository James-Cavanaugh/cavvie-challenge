import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useDragControls } from "motion/react";
import * as m from "motion/react-m";
import { spring } from "../../motion/tokens";
import s from "./Workout.module.css";

const EDGE = 96;

interface Props {
  /** Swap with the neighbour on that side. */
  onMove: (by: 1 | -1) => void;
  /** While true, the list shows every card folded to its title. */
  onSorting: (on: boolean) => void;
  children: (grip: (e: PointerEvent) => void) => ReactNode;
}

/**
 * One card in a list that can be reordered by its grip. The card follows the pointer and trades
 * places once the pointer passes the middle of a neighbour. Cards fold to their titles meanwhile, so
 * a long workout is a short trip. Near the top or bottom of the screen
 * the page scrolls along. Move up and Move down in the card's menu do the same without dragging.
 */
export function SortableItem({ onMove, onSorting, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const controls = useDragControls();
  const pointerY = useRef(0);
  const frame = useRef(0);
  const held = useRef(false);
  const moved = useRef(0);
  const latest = useRef(onMove);
  latest.current = onMove;

  const stop = () => {
    held.current = false;
    cancelAnimationFrame(frame.current);
  };
  const finish = () => {
    stop();
    flushSync(() => onSorting(false));
    ref.current?.scrollIntoView({ block: "nearest" });
  };
  useEffect(() => stop, []);

  const follow = () => {
    if (!held.current) return;
    const y = pointerY.current;
    if (y < EDGE) window.scrollBy(0, (y - EDGE) / 7);
    else if (y > window.innerHeight - EDGE) window.scrollBy(0, (y - window.innerHeight + EDGE) / 7);
    // Neighbours glide to their new place; give them time before measuring again.
    if (performance.now() - moved.current > 260) {
      for (const [el, by] of [[ref.current?.previousElementSibling, -1], [ref.current?.nextElementSibling, 1]] as const) {
        if (!(el instanceof HTMLElement) || !el.dataset.sortable) continue;
        const r = el.getBoundingClientRect();
        const middle = r.top + r.height / 2;
        if (by === -1 ? y < middle : y > middle) {
          moved.current = performance.now();
          latest.current(by);
          break;
        }
      }
    }
    frame.current = requestAnimationFrame(follow);
  };

  return (
    <m.div
      ref={ref}
      data-sortable="true"
      className={s.sortable}
      layout="position"
      drag="y"
      dragControls={controls}
      dragListener={false}
      dragSnapToOrigin
      dragMomentum={false}
      onDragStart={() => {
        stop();
        held.current = true;
        frame.current = requestAnimationFrame(follow);
      }}
      onDrag={(e) => {
        if ("clientY" in e) pointerY.current = e.clientY;
      }}
      onDragEnd={finish}
      whileDrag={{ zIndex: 5 }}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.16 } }}
      transition={spring.settle}
    >
      {children((e) => {
        if (e.button !== 0) return;
        const y = e.clientY;
        pointerY.current = y;
        moved.current = performance.now();
        flushSync(() => onSorting(true));
        // Folding moved everything: bring this card back under the pointer as far as the page can scroll.
        const r = ref.current!.getBoundingClientRect();
        window.scrollBy(0, r.top + r.height / 2 - y);
        controls.start(e, { snapToCursor: true });
        // Letting go ends the sorting at once. Motion may report its drag end a frame later, after the
        // cards unfold, and measuring them then would undo the move. This also covers a press without a drag.
        const release = () => {
          window.removeEventListener("pointerup", release, true);
          window.removeEventListener("pointercancel", release, true);
          stop();
          window.setTimeout(() => onSorting(false));
        };
        window.addEventListener("pointerup", release, true);
        window.addEventListener("pointercancel", release, true);
      })}
    </m.div>
  );
}
