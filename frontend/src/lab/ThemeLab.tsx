import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Segmented, Select, Toggle } from "../components/ui";
import type { Moment } from "../motion/Celebration";
import { DEFAULT_APPEARANCE, VISUAL_THEMES, normalize, type Appearance } from "../theme/appearance";
import { contrast, type Oklch } from "../theme/color";
import { LAB_EVENT, LAB_FRAME, type LabKnobs } from "../theme/lab";
import { PALETTES } from "../theme/palettes";
import s from "./ThemeLab.module.css";

/**
 * Development-only bench at /theme-lab. It drives the real app inside frames whose look is never
 * saved or synced, so nothing here can touch a person's own settings. See theme/lab.ts for the gate.
 */

const ROUTES: [string, string][] = [
  ["/", "Feed"], ["/progress", "Progress"], ["/community", "Your group"], ["/log", "Log"], ["/log/workout", "Workout"], ["/log/meal", "Meal"],
  ["/calendar", "Calendar"], ["/chat", "Chat"], ["/me", "Profile"], ["/settings/appearance", "Appearance"], ["/settings", "Settings"], ["/admin", "Admin"],
];
const SIZES: Record<string, [number, number]> = { "390": [390, 844], "768": [768, 1024], "1280": [1280, 800], "1920": [1920, 1080] };
const MOMENTS: Moment[] = [
  { icon: "pr", title: "New squat best: 245 lb", detail: "Up 10 lb from last time" },
  { icon: "achievement", title: "Sample badge", detail: "Theme Lab preview" },
  { icon: "group", title: "Everyone checked in today", detail: "Theme Lab preview" },
];
const PAIRS: [string, string][] = [
  ["--ink", "--ground"], ["--ink-muted", "--ground"], ["--ink-muted", "--surface"], ["--ink-muted", "--surface-raised"], ["--volt-text", "--ground"],
  ["--volt-text", "--surface"], ["--on-volt", "--volt"], ["--ember", "--surface"], ["--cat-workout", "--surface"], ["--cat-meal", "--surface"],
];
const KNOBS: LabKnobs = { opacity: 1, cursor: 1, separation: 0 };

export default function ThemeLab() {
  const [look, setLook] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [knobs, setKnobs] = useState<LabKnobs>(KNOBS);
  const [route, setRoute] = useState("/");
  const [size, setSize] = useState("1280");
  const [view, setView] = useState<"one" | "all">("one");
  const [ratios, setRatios] = useState<{ pair: string; ratio: number }[]>([]);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const patch = (p: Partial<Appearance>) => setLook((l) => normalize({ ...l, ...p }));

  const send = useCallback(
    (id: string) => {
      const win = frames.current.get(id)?.contentWindow;
      if (!win) return;
      const theme = id === "one" ? look.theme : (id as Appearance["theme"]);
      win.dispatchEvent(new CustomEvent(LAB_EVENT, { detail: { look: { ...look, theme }, knobs } }));
      if (id !== "one") return;
      const css = win.getComputedStyle(win.document.documentElement);
      const color = (name: string): Oklch | null => {
        const v = css.getPropertyValue(name).match(/oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/);
        return v ? { l: Number(v[1]) / (v[2] ? 100 : 1), c: Number(v[3]), h: Number(v[4]) } : null;
      };
      setRatios(
        PAIRS.flatMap(([a, b]) => {
          const [x, y] = [color(a), color(b)];
          return x && y ? [{ pair: `${a.slice(2)} on ${b.slice(2)}`, ratio: contrast(x, y) }] : [];
        }),
      );
    },
    [look, knobs],
  );

  useEffect(() => {
    for (const id of frames.current.keys()) send(id);
  }, [send, view]);

  const fire = (name: string, detail?: unknown) => {
    for (const f of frames.current.values()) f.contentWindow?.dispatchEvent(new CustomEvent(name, { detail }));
  };

  const frame = (id: string, scale: number) => {
    const [w, h] = SIZES[size];
    return (
      <div className={s.frame} style={{ width: w * scale, height: h * scale }}>
        <iframe
          // The name tells the app inside that it is a preview.
          name={LAB_FRAME}
          title={id === "one" ? "Preview" : `Preview: ${id}`}
          src={route}
          style={{ width: w, height: h, scale: String(scale) }}
          onLoad={() => send(id)}
          ref={(el) => {
            if (el) frames.current.set(id, el);
            else frames.current.delete(id);
          }}
        />
      </div>
    );
  };

  return (
    <div className={s.lab}>
      <aside className={s.panel}>
        <h1 className={s.title}>Theme Lab</h1>
        <p className={s.note}>Development only. Previews use your dev data and never save a look. Actions inside a preview are real.</p>
        <Segmented<"one" | "all"> label="View" value={view} onChange={setView} options={[{ value: "one", label: "One theme" }, { value: "all", label: "Compare all" }]} />
        <Select label="Screen" value={route} onChange={(e) => setRoute(e.target.value)} options={ROUTES.map(([value, label]) => ({ value, label }))} />
        <Select label="Size" value={size} onChange={(e) => setSize(e.target.value)} options={Object.entries(SIZES).map(([value, [w, h]]) => ({ value, label: `${w} × ${h}` }))} />
        <Select label="Theme" value={look.theme} disabled={view === "all"} onChange={(e) => patch({ theme: e.target.value as Appearance["theme"] })} options={VISUAL_THEMES.map((t) => ({ value: t.id, label: t.name }))} />
        <Select label="Palette" value={look.palette} onChange={(e) => patch({ palette: e.target.value as Appearance["palette"] })} options={[...PALETTES.map((p) => ({ value: p.id as string, label: p.name })), { value: "custom", label: "Custom" }]} />
        <label className={s.row}>
          Custom accent
          <input type="color" value={look.custom} onChange={(e) => patch({ custom: e.target.value, palette: "custom" })} />
        </label>
        <Segmented<"dark" | "light"> label="Brightness" value={look.mode} onChange={(mode) => patch({ mode })} options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }]} />

        <Group title="Background">
          <Range label="Intensity" value={look.intensity} max={100} onChange={(intensity) => patch({ intensity })} />
          <Range label="Speed" value={look.speed} max={200} onChange={(speed) => patch({ speed })} />
          <Range label="Opacity" value={knobs.opacity * 100} max={100} onChange={(v) => setKnobs({ ...knobs, opacity: v / 100 })} />
          <Range label="Cursor sensitivity" value={knobs.cursor * 100} max={200} onChange={(v) => setKnobs({ ...knobs, cursor: v / 100 })} />
          <Range label="Surface separation" value={knobs.separation} min={-4} max={8} onChange={(separation) => setKnobs({ ...knobs, separation })} />
        </Group>
        <Toggle label="Reduced motion" checked={look.motion === "reduced"} onChange={(on) => patch({ motion: on ? "reduced" : "system" })} />
        <Toggle label="Cursor effects" checked={look.cursor} onChange={(cursor) => patch({ cursor })} />
        <Toggle label="Decorative animation" checked={look.decor} onChange={(decor) => patch({ decor })} />

        <Group title="Play an event">
          <div className={s.buttons}>
            <Button size="sm" onClick={() => fire("cavvie:pulse")}>Activity pulse</Button>
            {MOMENTS.map((x) => (
              <Button key={x.icon} size="sm" onClick={() => fire("cavvie:celebrate", [x])}>{x.icon === "pr" ? "Personal best" : x.icon === "group" ? "Group moment" : "Achievement"}</Button>
            ))}
          </div>
        </Group>

        {view === "one" && (
          <Group title="Contrast">
            <ul className={s.ratios}>
              {ratios.map((r) => (
                <li key={r.pair} data-low={r.ratio < 4.5}>
                  {r.pair} <span className="num">{r.ratio.toFixed(1)}</span>
                </li>
              ))}
            </ul>
          </Group>
        )}
        <Button onClick={() => { setLook(DEFAULT_APPEARANCE); setKnobs(KNOBS); }}>Reset</Button>
      </aside>
      <main className={s.stage}>
        {view === "one"
          ? frame("one", size === "1920" ? 0.7 : 1)
          : VISUAL_THEMES.map((t) => (
              <figure key={t.id}>
                <figcaption>{t.name}</figcaption>
                {frame(t.id, size === "390" ? 0.6 : 0.36)}
              </figure>
            ))}
      </main>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={s.group}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Range({ label, value, min = 0, max, onChange }: { label: string; value: number; min?: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className={s.range}>
      <span>
        {label} <span className="num">{Math.round(value)}</span>
      </span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
