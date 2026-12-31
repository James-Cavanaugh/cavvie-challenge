import { useState } from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import type { Reaction, UserId } from "../data/types";
import { REACTIONS } from "../data/types";
import { useStore } from "../state/store";
import { cx } from "../lib/util";
import { spring } from "../motion/tokens";
import { getAppearance, isMotionReduced } from "../theme/appearance";
import s from "./PostCard.module.css";

type Reactions = Partial<Record<Reaction, UserId[]>>;

export const myReactions = (reactions: Reactions, me: UserId) => REACTIONS.filter((k) => reactions[k]?.includes(me));

/** Remembers which emoji was just picked, for the little burst. */
export function usePopped(): [Reaction | null, (emoji: Reaction) => void] {
  const [popped, setPopped] = useState<Reaction | null>(null);
  return [
    popped,
    (emoji) => {
      setPopped(emoji);
      window.setTimeout(() => setPopped((now) => (now === emoji ? null : now)), 700);
    },
  ];
}

/** Counted reactions, most used first. Shared by posts and chat messages. */
export function ReactionPills({ reactions, popped, onChoose }: { reactions: Reactions; popped: Reaction | null; onChoose: (emoji: Reaction) => void }) {
  const { me, userById } = useStore();
  const entries = (Object.entries(reactions) as [Reaction, string[]][]).filter(([, list]) => list.length > 0).sort((a, b) => b[1].length - a[1].length);
  return (
    <div className={s.reactionPills}>
      <AnimatePresence initial={false} mode="popLayout">
        {entries.map(([emoji, list]) => {
          const names = list.map((id) => userById(id).name.split(" ")[0]);
          const isMine = list.includes(me.id);
          return (
            <m.button
              key={emoji}
              layout="position"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.12 } }}
              transition={spring.snap}
              type="button"
              className={cx(s.pill, isMine && s.pillMine, popped === emoji && s.popped)}
              aria-pressed={isMine}
              aria-label={`${emoji} ${list.length}: ${names.join(", ")}. ${isMine ? "Remove your reaction" : "React with " + emoji}`}
              data-tip={names.join(", ")}
              onClick={() => onChoose(emoji)}
            >
              <span aria-hidden>{emoji}</span>
              <span key={list.length} className={cx("num", s.pillCount)}>
                {list.length}
              </span>
              {popped === emoji && isMine && getAppearance().decor && !isMotionReduced() && (
                <span className={s.burst} aria-hidden>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span key={i} style={{ ["--a" as string]: `${i * 32 - 64}deg` }}>
                      {emoji}
                    </span>
                  ))}
                </span>
              )}
            </m.button>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export function ReactionChoices({ mine, onChoose }: { mine: Reaction[]; onChoose: (emoji: Reaction) => void }) {
  return REACTIONS.map((emoji) => (
    <button
      key={emoji}
      type="button"
      className={cx(s.pickerEmoji, mine.includes(emoji) && s.pickerMine)}
      aria-label={mine.includes(emoji) ? `Remove ${emoji}` : `React with ${emoji}`}
      aria-pressed={mine.includes(emoji)}
      onClick={() => onChoose(emoji)}
    >
      {emoji}
    </button>
  ));
}
