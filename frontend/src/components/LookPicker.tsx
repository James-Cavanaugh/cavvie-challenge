import { useState } from "react";
import { Ban, Check, Moon, Pipette, Pointer, Sun } from "lucide-react";
import * as m from "motion/react-m";
import { VISUAL_THEMES, setAppearance, useAppearance } from "../theme/appearance";
import { css } from "../theme/color";
import { PALETTES } from "../theme/palettes";
import { crossfade } from "../motion/morph";
import { spring } from "../motion/tokens";
import { cx } from "../lib/util";
import { ThemeArt } from "./ThemeArt";
import { Segmented } from "./ui";
import s from "../screens/Appearance.module.css";

/** A mouse or trackpad, not a touch screen. */
const HOVERS = window.matchMedia("(hover: hover)").matches;

/** The background scenes as pictures. A choice shows right away. */
export function ThemePicker() {
  const look = useAppearance();
  return (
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
          <span className={s.reacts} data-on={t.reacts}>
            {t.reacts ? <Pointer size={14} strokeWidth={2.5} aria-hidden /> : <Ban size={14} strokeWidth={2.5} aria-hidden />}
            {t.reacts ? `Moves with your ${HOVERS ? "mouse" : "finger"}` : "Doesn’t move"}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Brightness, the ready-made palettes and a color of your own. */
export function ColorPicker() {
  const look = useAppearance();
  const [hex, setHex] = useState<string | null>(null); // non-null while typing
  return (
    <>
      <Segmented<"dark" | "light">
        label="Brightness"
        value={look.mode}
        onChange={(mode) => crossfade(() => setAppearance({ mode }))}
        options={[
          { value: "dark", label: "Dark", icon: Moon },
          { value: "light", label: "Light", icon: Sun },
        ]}
      />
      <div role="radiogroup" aria-label="Color palette" className={s.palettes}>
        {PALETTES.map((p) => (
          <label key={p.id} className={s.palette}>
            <input type="radio" name="palette" className="sr-only" checked={look.palette === p.id} onChange={() => crossfade(() => setAppearance({ palette: p.id }))} />
            <span className={s.swatch} style={{ background: css(p.brand) }}>
              {look.palette === p.id && <Check size={18} strokeWidth={3} aria-hidden />}
            </span>
            <span>{p.name}</span>
          </label>
        ))}
        <label className={s.palette}>
          <input type="radio" name="palette" className="sr-only" checked={look.palette === "custom"} onChange={() => crossfade(() => setAppearance({ palette: "custom" }))} />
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
    </>
  );
}
