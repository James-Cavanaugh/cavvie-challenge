import { useId, type ReactNode } from "react";
import { MousePointer2, PartyPopper, RotateCcw, Wind } from "lucide-react";
import { TopBar } from "../components/AppShell";
import { ColorPicker, ThemePicker } from "../components/LookPicker";
import { Button, Toggle } from "../components/ui";
import { DEFAULT_APPEARANCE, setAppearance, useAppearance, useReducedMotionPref } from "../theme/appearance";
import { cx } from "../lib/util";
import s from "./Appearance.module.css";

export default function Appearance() {
  const look = useAppearance();
  const reduced = useReducedMotionPref();
  const still = look.theme === "focus";

  return (
    <div style={{ ["--page-w" as string]: "880px" }}>
      <TopBar title="Appearance" back="/settings" />
      <div className={cx("page", s.page)}>
        <Group title="Theme" intro="Changes show right away and follow your account.">
          <ThemePicker />
        </Group>

        <Group title="Color">
          <div className={s.card}>
            <ColorPicker />
          </div>
        </Group>

        <Group title="Background" intro={still ? "Focus has no background, so these apply to the other themes." : undefined}>
          <div className={s.card}>
            <Slider label="Strength" value={look.intensity} max={100} disabled={still} onChange={(intensity) => setAppearance({ intensity })} />
            <Slider label="Speed" value={look.speed} max={200} disabled={still || reduced} onChange={(speed) => setAppearance({ speed })} />
            <Toggle icon={MousePointer2} label="React to mouse and finger" description="The background moves where you point or touch." checked={look.cursor} disabled={still || reduced} onChange={(cursor) => setAppearance({ cursor })} />
          </div>
        </Group>

        <Group title="Motion">
          <div className={s.card}>
            <Toggle
              icon={Wind}
              label="Reduce motion"
              description={reduced && look.motion === "system" ? "Already on, because your device asks for less motion." : "Holds the background still and swaps movement for simple fades."}
              checked={reduced}
              disabled={reduced && look.motion === "system"}
              onChange={(on) => setAppearance({ motion: on ? "reduced" : "system" })}
            />
            <Toggle icon={PartyPopper} label="Celebrations" description="Confetti for milestones, and ripples when someone posts." checked={look.decor} disabled={reduced} onChange={(decor) => setAppearance({ decor })} />
          </div>
        </Group>

        <Button icon={RotateCcw} className={s.reset} onClick={() => setAppearance(DEFAULT_APPEARANCE)}>
          Back to the original look
        </Button>
      </div>
    </div>
  );
}

function Group({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={s.group}>
      <h2 id={id} className={s.heading}>
        {title}
      </h2>
      {intro && <p className={s.intro}>{intro}</p>}
      {children}
    </section>
  );
}

function Slider({ label, value, max, disabled, onChange }: { label: string; value: number; max: number; disabled?: boolean; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className={s.slider} data-disabled={disabled}>
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id} className="num">
        {value}%
      </output>
      <input id={id} type="range" min={0} max={max} step={5} value={value} disabled={disabled} style={{ ["--fill" as string]: `${(value / max) * 100}%` }} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}
