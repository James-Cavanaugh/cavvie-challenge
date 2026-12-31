import { useId } from "react";
import { Check, type LucideIcon } from "lucide-react";
import s from "./Setup.module.css";

interface Option<T extends string> {
  value: T;
  label: string;
  hint: string;
  icon?: LucideIcon;
  /** 1 to 4: drawn as rising bars in place of an icon. */
  level?: number;
}

/** One choice out of a few, as rows big enough to read and tap. */
export function OptionCards<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: Option<T>[]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={s.options}>
      {options.map(({ value: v, label: text, hint, icon: Icon, level }) => (
        <label key={v} className={s.option}>
          <input type="radio" name={name} className="sr-only" checked={v === value} onChange={() => onChange(v)} />
          <span className={s.optionIcon} aria-hidden>
            {Icon ? (
              <Icon size={22} />
            ) : (
              <svg viewBox="0 0 24 24" width="24" height="24">
                {[1, 2, 3, 4].map((n) => (
                  <rect key={n} x={n * 5 - 3} y={18 - n * 3.5} width="3.4" height={n * 3.5 + 2} rx="1.4" fill="currentColor" opacity={n <= (level ?? 0) ? 1 : 0.25} />
                ))}
              </svg>
            )}
          </span>
          <span className={s.optionText}>
            <strong>{text}</strong>
            <span>{hint}</span>
          </span>
          <span className={s.tick} aria-hidden>
            <Check size={16} strokeWidth={3} />
          </span>
        </label>
      ))}
    </div>
  );
}
