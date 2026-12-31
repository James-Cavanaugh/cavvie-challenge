import { useId } from "react";
import type { FoodItem, Macros } from "../data/types";
import { MACROS, caloriesFrom } from "../lib/nutrition";
import { fmt } from "../lib/util";
import { ProgressBar } from "./ui";
import s from "./Macros.module.css";

type Known = Pick<FoodItem, "protein" | "carbs" | "fat">;

/** Protein, carbs and fat of one food. Empty means not known, which is fine. */
export function MacroFields({ value, name, onChange }: { value: Known; name: string; onChange: (patch: Known) => void }) {
  const id = useId();
  return (
    <div className={s.fields} role="group" aria-label={`${name} macros`}>
      {MACROS.map((m) => (
        <label key={m.key} htmlFor={`${id}${m.key}`} className={s.field}>
          <span>{m.label}</span>
          <input
            id={`${id}${m.key}`}
            className="num"
            inputMode="numeric"
            maxLength={4}
            value={value[m.key] == null ? "" : Math.round(value[m.key]!)}
            placeholder="–"
            aria-label={`${name} ${m.label.toLowerCase()} in grams`}
            onChange={(e) => {
              const raw = e.target.value.replace(/\D/g, "");
              onChange({ [m.key]: raw === "" ? null : Math.min(1000, Number(raw)) });
            }}
          />
          <span aria-hidden>g</span>
        </label>
      ))}
    </div>
  );
}

/**
 * New macros for a food. Calories follow along while they are empty or still what the old macros
 * added up to; a number someone typed stays.
 */
export function withMacros<T extends FoodItem>(item: T, patch: Known): T {
  const next = { ...item, ...patch };
  const before = caloriesFrom(item);
  if (!item.calories || item.calories === before) next.calories = caloriesFrom(next) ?? item.calories;
  return next;
}

export function sumMacros(items: Known[]): Macros {
  const sum = (key: keyof Macros) => Math.round(items.reduce((n, i) => n + (i[key] ?? 0), 0));
  return { protein: sum("protein"), carbs: sum("carbs"), fat: sum("fat") };
}

/** "32 g protein · 40 g carbs · 12 g fat", or null when nothing is known. */
export function macroLine(items: Known[]): string | null {
  if (items.every((i) => caloriesFrom(i) === null)) return null;
  const sum = sumMacros(items);
  return MACROS.map((m) => `${fmt(sum[m.key])} g ${m.label.toLowerCase()}`).join(" · ");
}

/** How the day's grams stand against their targets. */
export function MacroBars({ eaten, target }: { eaten: Macros; target: Macros }) {
  return (
    <ul className={s.bars}>
      {MACROS.map((m) => (
        <li key={m.key}>
          <span className={s.barLabel}>{m.label}</span>
          <span className={s.barValue}>
            <strong className="num">{fmt(eaten[m.key])}</strong> <span className="num">/ {fmt(target[m.key])} g</span>
          </span>
          <ProgressBar value={Math.min(eaten[m.key], target[m.key])} max={target[m.key] || 1} label={`${m.label}: ${fmt(eaten[m.key])} of ${fmt(target[m.key])} grams`} color={`var(--macro-${m.key})`} />
        </li>
      ))}
    </ul>
  );
}
