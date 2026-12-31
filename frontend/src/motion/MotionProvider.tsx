import type { ReactNode } from "react";
import { LazyMotion, MotionConfig } from "motion/react";
import { useReducedMotionPref } from "../theme/appearance";
import { spring } from "./tokens";

const features = () => import("./features").then((m) => m.default);

/** Loads Motion after first render. Content must be usable before it arrives. */
export function MotionProvider({ children }: { children: ReactNode }) {
  const reduced = useReducedMotionPref();
  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion={reduced ? "always" : "never"} transition={spring.settle}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
