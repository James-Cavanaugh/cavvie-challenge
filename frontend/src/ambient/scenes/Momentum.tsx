import { useEffect } from "react";
import { useAnimationControls, useMotionValue, useSpring, useTransform, type MotionValue } from "motion/react";
import * as m from "motion/react-m";
import { cx } from "../../lib/util";
import s from "./Momentum.module.css";

interface MomentumProps {
  animate: boolean;
  cursor: boolean;
  speed: number;
}

const LANES = [
  { className: s.laneA, depth: 14, drift: 46, seconds: 19 },
  { className: s.laneB, depth: 30, drift: -64, seconds: 14 },
  { className: s.laneC, depth: 52, drift: 88, seconds: 11 },
];

/** Running lanes that lean toward the pointer. Moves are springs over a slow mirrored drift. */
export default function Momentum({ animate, cursor, speed }: MomentumProps) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const leanX = useSpring(x, { stiffness: 60, damping: 18 });
  const leanY = useSpring(y, { stiffness: 60, damping: 18 });
  const lightX = useTransform(leanX, (v) => `${50 + v * 50}vw`);
  const lightY = useTransform(leanY, (v) => `${50 + v * 50}vh`);
  const kick = useAnimationControls();

  useEffect(() => {
    if (!animate) {
      x.set(0);
      y.set(0);
      return;
    }
    const lean = (at: { clientX: number; clientY: number }) => {
      x.set((at.clientX / window.innerWidth) * 2 - 1);
      y.set((at.clientY / window.innerHeight) * 2 - 1);
    };
    const move = (e: PointerEvent) => e.pointerType !== "touch" && lean(e);
    // Pointer events stop as soon as a finger starts to scroll.
    const touch = (e: TouchEvent) => e.touches[0] && lean(e.touches[0]);
    const surge = () => void kick.start({ x: [0, 46, 0], transition: { duration: 1.1, ease: [0.22, 1, 0.36, 1] } });
    if (cursor) {
      window.addEventListener("pointermove", move, { passive: true });
      window.addEventListener("touchmove", touch, { passive: true });
    }
    window.addEventListener("cavvie:pulse", surge);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("touchmove", touch);
      window.removeEventListener("cavvie:pulse", surge);
    };
  }, [animate, cursor, x, y, kick]);

  return (
    <div className={s.scene}>
      <m.div className={s.light} style={{ x: lightX, y: lightY }} />
      <m.div className={s.lanes} animate={kick}>
        {LANES.map((lane) => (
          <Lane key={lane.className} {...lane} leanX={leanX} leanY={leanY} speed={animate ? speed : 0} />
        ))}
      </m.div>
    </div>
  );
}

function Lane({ className, depth, drift, seconds, leanX, leanY, speed }: (typeof LANES)[number] & { leanX: MotionValue<number>; leanY: MotionValue<number>; speed: number }) {
  const x = useTransform(leanX, (v) => v * depth);
  const y = useTransform(leanY, (v) => v * depth * 0.4);
  return (
    <m.div className={s.parallax} style={{ x, y }}>
      {/* The endless drift is CSS so the compositor runs it; springs above only run when something moves. */}
      <div className={cx(s.drift, className)} style={{ ["--drift" as string]: `${drift}px`, animationDuration: speed > 0 ? `${seconds / speed}s` : undefined, animationName: speed > 0 ? undefined : "none" }} />
    </m.div>
  );
}
