import { useId, useState, type ReactNode } from "react";
import { Check, Moon, MousePointer2, PartyPopper, Pipette, RotateCcw, Sun, Wind } from "lucide-react";
import * as m from "motion/react-m";
import { TopBar } from "../components/AppShell";
import { ThemeArt } from "../components/ThemeArt";
import { Button, Segmented, Toggle } from "../components/ui";
import { DEFAULT_APPEARANCE, VISUAL_THEMES, setAppearance, useAppearance, useReducedMotionPref } from "../theme/appearance";
import { css } from "../theme/color";
import { PALETTES } from "../theme/palettes";
import { spring } from "../motion/tokens";
import { cx } from "../lib/util";
import s from "./Appearance.module.css";

export default function Appearance() {
  const look = useAppearance();
  const reduced = useReducedMotionPref();
  const still = look.theme === "focus";
  const [hex, setHex] = useState<string | null>(null); // non-null while typing

  return (
    <div style={{ ["--page-w" as string]: "880px" }}>
      <TopBar title="Appearance" back="/settings" />
      <div className={cx("page", s.page)}>
        <Group title="Theme" intro="Changes show right away and follow your account.">
          <div role="radiogroup" aria-label="Theme" className={s.themes}>
            {VISUAL_THEMES.map((t) => (
              <label key={t.id} className={s.theme}>
                <input type="radio" name="theme" className="sr-only" checked={look.theme === t.id} onChange={() => setAppearance({ theme: t.id })} />
                <span className={s.art}>
                  <ThemeArt theme={t.id} />
                  {look.theme === t.id && (
                    <m.span layoutId="theme-ring" className={s.ring} transition={spring.settle}>
                      <span className={s.tick}>
                        <Check size={14} strokeWidth={3} aria-hidden />
                      </span>
                    </m.span>
                  )}
                </span>
                <span className={s.themeName}>{t.name}</span>
                <span className={s.themeBlurb}>{t.blurb}</span>
              </label>
            ))}
          </div>
        </Group>

        <Group title="Color">
          <div className={s.card}>
            <Segmented<"dark" | "light">
              label="Brightness"
              value={look.mode}
              onChange={(mode) => setAppearance({ mode })}
              options={[
                { value: "dark", label: "Dark", icon: Moon },
                { value: "light", label: "Light", icon: Sun },
              ]}
            />
            <div role="radiogroup" aria-label="Color palette" className={s.palettes}>
              {PALETTES.map((p) => (
                <label key={p.id} className={s.palette}>
                  <input type="radio" name="palette" className="sr-only" checked={look.palette === p.id} onChange={() => setAppearance({ palette: p.id })} />
                  <span className={s.swatch} style={{ background: css(p.brand) }}>
                    {look.palette === p.id && <Check size={18} strokeWidth={3} aria-hidden />}
                  </span>
                  <span>{p.name}</span>
                </label>
              ))}
              <label className={s.palette}>
                <input type="radio" name="palette" className="sr-only" checked={look.palette === "custom"} onChange={() => setAppearance({ palette: "custom" })} />
                <span className={s.swatch} style={{ background: look.custom }}>
                  {look.palette === "custom" ? <Check size={18} strokeWidth={3} aria-hidden /> : <Pipette size={16} aria-hidden />}
                </span>
                <span>Your own</span>
              </label>
            </div>
            {look.palette === "custom" && (
              <div className={s.custom}>
                <input type="color" aria-label="Pick your accent color" className={s.picker} value={look.custom} onChange={(e) => setAppearance({ custom: e.target.value })} />
                <input
                  aria-label="Accent color as a hex code"
                  className={cx(s.hex, "num")}
                  value={hex ?? look.custom}
                  maxLength={7}
                  spellCheck={false}
                  onChange={(e) => {
                    setHex(e.target.value);
                    if (/^#[0-9a-f]{6}$/i.test(e.target.value)) setAppearance({ custom: e.target.value });
                  }}
                  onBlur={() => setHex(null)}
                />
                <p className={s.note}>Very dark or pale picks are adjusted so text stays readable.</p>
              </div>
            )}
          </div>
        </Group>

        <Group title="Background" intro={still ? "Focus has no background, so these apply to the other themes." : undefined}>
          <div className={s.card}>
            <Slider label="Strength" value={look.intensity} max={100} disabled={still} onChange={(intensity) => setAppearance({ intensity })} />
            <Slider label="Speed" value={look.speed} max={200} disabled={still || reduced} onChange={(speed) => setAppearance({ speed })} />
            <Toggle icon={MousePointer2} label="Follow the cursor" description="The background leans toward your mouse." checked={look.cursor} disabled={still || reduced} onChange={(cursor) => setAppearance({ cursor })} />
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
