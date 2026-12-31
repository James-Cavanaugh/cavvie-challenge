import type { Transition, Variants } from "motion/react";

/** The app's motion language. CSS uses the matching --ease-out and --dur-* tokens. */
export const EASE = [0.22, 1, 0.36, 1] as const;

export const spring = {
  /** Selection pills, toggles, small moves. Settles fast with no visible bounce. */
  snap: { type: "spring", stiffness: 520, damping: 42, mass: 0.8 },
  /** Cards, sheets and layout shifts. */
  settle: { type: "spring", stiffness: 340, damping: 36 },
  /** Earned moments only: badges, reactions, records. */
  pop: { type: "spring", stiffness: 460, damping: 20 },
} satisfies Record<string, Transition>;

export const rise: Variants = {
  hidden: { opacity: 0, y: 10 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE } },
  gone: { opacity: 0, transition: { duration: 0.14 } },
};
