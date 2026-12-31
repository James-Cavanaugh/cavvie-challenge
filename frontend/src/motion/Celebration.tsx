import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { Award, Flame, Target, Trophy, Users, type LucideIcon } from "lucide-react";
import type { Post } from "../data/types";
import { badgeSummary } from "../lib/badges";
import { getAppearance, isMotionReduced } from "../theme/appearance";
import { pulseAmbient } from "../ambient/engine";
import { spring } from "./tokens";
import s from "./Celebration.module.css";

export interface Moment {
  icon: "goal" | "streak" | "pr" | "achievement" | "group";
  title: string;
  detail: string;
}

const ICON: Record<Moment["icon"], LucideIcon> = { goal: Target, streak: Flame, pr: Trophy, achievement: Award, group: Users };
const EVENT = "cavvie:celebrate";
const SHOW_MS = 4200;

/** Shows a short, non-blocking celebration. Several at once play one after another. */
export function celebrate(...moments: Moment[]) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: moments }));
}

/** The person's own milestones, as returned by the server. */
export function celebratePosts(posts: Post[]) {
  celebrate(
    ...posts.flatMap(({ data: d }): Moment[] => {
      if (d.type !== "milestone" || d.variant === "announcement") return [];
      // A badge added to an earlier post: celebrate the new one, not the whole stack again.
      const news = d.badges && d.added && d.added < d.badges.length ? badgeSummary(d.badges.slice(-d.added)) : d;
      return [{ icon: d.variant, title: news.headline, detail: news.detail }];
    }),
  );
}

export function CelebrationLayer() {
  const [queue, setQueue] = useState<(Moment & { id: number })[]>([]);
  const next = useRef(0);
  const now = queue[0];

  useEffect(() => {
    const add = (e: Event) => {
      const items = (e as CustomEvent<Moment[]>).detail.map((x) => ({ ...x, id: next.current++ }));
      setQueue((q) => [...q, ...items].slice(0, 4));
    };
    window.addEventListener(EVENT, add);
    return () => window.removeEventListener(EVENT, add);
  }, []);

  useEffect(() => {
    if (!now) return;
    if (getAppearance().decor) pulseAmbient();
    const t = window.setTimeout(() => setQueue((q) => q.slice(1)), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [now?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const Icon = now ? ICON[now.icon] : null;
  return (
    <>
      {now && <Confetti key={`c${now.id}`} />}
      <div className={s.region} role="status" aria-live="polite">
        <AnimatePresence mode="wait">
          {now && Icon && (
            <m.button
              key={now.id}
              type="button"
              className={s.card}
              aria-label={`${now.title}. ${now.detail}. Dismiss`}
              onClick={() => setQueue((q) => q.slice(1))}
              initial={{ opacity: 0, y: -28, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, transition: { duration: 0.16 } }}
              transition={spring.settle}
            >
              <m.span className={s.medal} initial={{ scale: 0.3, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...spring.pop, delay: 0.08 }}>
                <Icon size={26} aria-hidden />
              </m.span>
              <span className={s.text}>
                <span className={s.title}>{now.title}</span>
                <span className={s.detail}>{now.detail}</span>
              </span>
            </m.button>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}

/** One burst on a throwaway canvas that stops its own loop. */
function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || isMotionReduced() || !getAppearance().decor) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.scale(ratio, ratio);
    const css = getComputedStyle(document.documentElement);
    const colors = ["--volt", "--volt", "--ink", "--cat-stretch", "--cat-meal"].map((n) => css.getPropertyValue(n));
    const bits = Array.from({ length: w < 768 ? 44 : 80 }, (_, i) => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.5;
      const v = 240 + Math.random() * 420;
      return { x: w / 2, y: 76, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.55, r: Math.random() * 6.3, spin: (Math.random() - 0.5) * 14, size: 5 + Math.random() * 5, color: colors[i % colors.length] };
    });
    let raf = 0;
    let last = performance.now();
    let age = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      age += dt;
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = Math.min(1, Math.max(0, (2 - age) / 0.6));
      for (const b of bits) {
        b.vy += 780 * dt;
        b.vx *= 1 - 1.5 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.r += b.spin * dt;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.fillStyle = b.color;
        ctx.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
        ctx.restore();
      }
      if (age < 2) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className={s.confetti} aria-hidden />;
}
