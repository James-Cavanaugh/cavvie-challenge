import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { toRgb } from "../theme/color";
import { brandFor } from "../theme/palettes";
import { useAppearance, useReducedMotionPref, type Appearance, type VisualTheme } from "../theme/appearance";
import { AmbientEngine, type SceneFactory, type Settings } from "./engine";
import s from "./AmbientLayer.module.css";

const Momentum = lazy(() => import("./scenes/Momentum"));

/** Each scene is its own chunk: people download only the theme they use. */
const SCENES: Partial<Record<VisualTheme, () => Promise<{ default: SceneFactory }>>> = {
  summit: () => import("./scenes/summit"),
  flow: () => import("./scenes/flow"),
  signal: () => import("./scenes/signal"),
  constellation: () => import("./scenes/constellation"),
  eclipse: () => import("./scenes/eclipse"),
};

function toSettings(look: Appearance, reduced: boolean): Settings {
  const light = look.mode === "light";
  const brand = brandFor(look.palette, look.custom);
  const accent = light ? { ...brand, l: Math.min(brand.l, 0.6) } : brand;
  return {
    light,
    colors: {
      ground: toRgb(light ? { l: 0.965, c: Math.min(0.005, brand.c), h: brand.h } : { l: 0.155, c: Math.min(0.004, brand.c), h: brand.h }),
      accent: toRgb(accent),
      accent2: toRgb({ l: accent.l * 0.74, c: brand.c * 0.9, h: (brand.h + 38) % 360 }),
    },
    intensity: look.intensity / 60,
    speed: look.speed / 100,
    cursor: look.cursor,
    animate: !reduced,
  };
}

/** Everything behind the app. Decorative only, so it is hidden from assistive tech and ignores input. */
export function AmbientLayer() {
  const look = useAppearance();
  const reduced = useReducedMotionPref();
  const settings = useMemo(() => toSettings(look, reduced), [look, reduced]);
  if (look.theme === "focus" || look.intensity === 0) return null;
  return (
    <div className={s.layer} aria-hidden="true" data-ambient={look.theme}>
      {look.theme === "momentum" ? (
        <Suspense fallback={null}>
          <div className={s.fade} style={{ opacity: Math.min(1, settings.intensity * 0.75) }}>
            <Momentum animate={settings.animate} cursor={settings.cursor} speed={settings.speed} />
          </div>
        </Suspense>
      ) : (
        <SceneCanvas key={look.theme} theme={look.theme} settings={settings} />
      )}
    </div>
  );
}

function SceneCanvas({ theme, settings }: { theme: VisualTheme; settings: Settings }) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<AmbientEngine | null>(null);
  const latest = useRef(settings);
  latest.current = settings;
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let live = true;
    // A canvas made here, not in JSX: a disposed WebGL context can't be reused when effects re-run.
    const canvas = document.createElement("canvas");
    SCENES[theme]!()
      .then(({ default: create }) => {
        if (!live) return;
        const scene = create(canvas);
        if (!scene) return setState("failed");
        host.current?.append(canvas);
        engine.current = new AmbientEngine(canvas, scene, latest.current);
        setState("ready");
      })
      .catch(() => live && setState("failed"));
    return () => {
      live = false;
      engine.current?.dispose();
      engine.current = null;
      canvas.remove();
    };
  }, [theme]);

  useEffect(() => engine.current?.update(settings), [settings]);

  return <div ref={host} className={state === "failed" ? s.fallback : s.canvas} data-ready={state === "ready"} />;
}
