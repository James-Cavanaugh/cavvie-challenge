import { forwardRef, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes, type SelectHTMLAttributes } from "react";
import { Check, Lock, Minus, Plus, type LucideIcon } from "lucide-react";
import { Link } from "react-router";
import * as m from "motion/react-m";
import type { PostKind, User } from "../data/types";
import { CATEGORY } from "../lib/categories";
import { cx } from "../lib/util";
import { spring } from "../motion/tokens";
import { SlidingInput } from "./SlidingInput";
import s from "./ui.module.css";

/* ---------- Buttons ---------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "md" | "lg" | "sm";
  icon?: LucideIcon;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon: Icon, block, className, children, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(s.button, s[variant], s[`size-${size}`], block && s.block, className)}
      {...rest}
    >
      {Icon && <Icon size={size === "sm" ? 16 : 20} strokeWidth={2.25} aria-hidden />}
      {children}
    </button>
  );
});

/** Looks like a Button, behaves like a link: use it whenever the action is going somewhere. */
export function ButtonLink({ to, icon: Icon, variant = "secondary", children }: { to: string; icon?: LucideIcon; variant?: ButtonVariant; children: ReactNode }) {
  return (
    <Link to={to} className={cx(s.button, s[variant], s["size-md"])}>
      {Icon && <Icon size={20} strokeWidth={2.25} aria-hidden />}
      {children}
    </Link>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string;
  variant?: "ghost" | "secondary" | "primary";
  size?: number;
}

export function IconButton({ icon: Icon, label, variant = "ghost", size = 22, className, type = "button", ...rest }: IconButtonProps) {
  return (
    <button type={type} aria-label={label} data-tip={label} className={cx(s.iconButton, s[`icon-${variant}`], className)} {...rest}>
      <Icon size={size} strokeWidth={2} aria-hidden />
    </button>
  );
}

/* ---------- Chips ---------- */

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  icon?: LucideIcon;
  iconColor?: string;
  leading?: ReactNode;
}

export function Chip({ selected, icon: Icon, iconColor, leading, className, children, type = "button", ...rest }: ChipProps) {
  return (
    <button type={type} aria-pressed={selected} className={cx(s.chip, selected && s.chipSelected, className)} {...rest}>
      {selected ? (
        <Check size={16} strokeWidth={2.5} aria-hidden />
      ) : Icon ? (
        <Icon size={16} strokeWidth={2.25} aria-hidden style={{ color: iconColor }} />
      ) : (
        leading
      )}
      {children}
    </button>
  );
}

export function ChipRow({ children, label, className }: { children: ReactNode; label: string; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cx(s.chipRow, className)}>
      {children}
    </div>
  );
}

/* ---------- Segmented control ---------- */

interface SegmentedProps<T extends string> {
  value: T;
  options: { value: T; label: string; icon?: LucideIcon }[];
  onChange: (v: T) => void;
  label: string;
  size?: "md" | "lg";
}

export function Segmented<T extends string>({ value, options, onChange, label, size = "md" }: SegmentedProps<T>) {
  const pill = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cx(s.segmented, size === "lg" && s.segmentedLg)}>
      {options.map((o) => {
        const Icon = o.icon;
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active || (!options.some((x) => x.value === value) && o === options[0]) ? 0 : -1}
            className={cx(s.segment, active && s.segmentActive)}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
              if (!dir) return;
              e.preventDefault();
              const i = options.findIndex((x) => x.value === o.value);
              const next = options[(i + dir + options.length) % options.length];
              onChange(next.value);
              const btns = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=radio]");
              btns?.[options.indexOf(next)]?.focus();
            }}
          >
            {active && <m.span layoutId={pill} className={s.segmentPill} transition={spring.snap} />}
            <span className={s.segmentLabel}>
              {Icon && <Icon size={size === "lg" ? 20 : 16} strokeWidth={2.25} aria-hidden />}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Fields ---------- */

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  suffix?: string;
}

export function Field({ label, hint, error, suffix, className, id, ...rest }: FieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const box = { id: fieldId, className: s.input, autoComplete: "off", "aria-invalid": Boolean(error), "aria-describedby": hint || error ? `${fieldId}-hint` : undefined, ...rest };
  const picker = rest.type === "date" || rest.type === "time";
  return (
    <div className={cx(s.field, className)}>
      <label htmlFor={fieldId} className={s.label}>
        {label}
      </label>
      <div className={cx(s.inputWrap, error && s.inputError)}>
        {typeof rest.value === "string" && !rest.inputMode && (!rest.type || rest.type === "text") ? <SlidingInput {...box} value={rest.value} /> : <input {...box} />}
        {picker && !rest.value && (
          <span className={s.unset} aria-hidden>
            Tap to set
          </span>
        )}
        {suffix && <span className={s.suffix}>{suffix}</span>}
      </div>
      {(hint || error) && (
        <p key={error ? "error" : "hint"} id={`${fieldId}-hint`} className={cx(s.hint, error && s.hintError)}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  hint?: string;
  options: { value: string; label: string }[];
}

export function Select({ label, hint, options, className, id, ...rest }: SelectProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={cx(s.field, className)}>
      <label htmlFor={fieldId} className={s.label}>
        {label}
      </label>
      <div className={cx(s.inputWrap, s.selectWrap)}>
        <select id={fieldId} className={s.select} aria-describedby={hint ? `${fieldId}-hint` : undefined} {...rest}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      {hint && (
        <p id={`${fieldId}-hint`} className={s.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
}

export function TextArea({ label, id, className, ...rest }: TextAreaProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={cx(s.field, className)}>
      <label htmlFor={fieldId} className={s.label}>
        {label}
      </label>
      <textarea id={fieldId} className={cx(s.inputWrap, s.textarea)} {...rest} />
    </div>
  );
}

/* ---------- Stepper ---------- */

interface StepperProps {
  value: number;
  onChange: (n: number) => void;
  step?: number;
  min?: number;
  max?: number;
  decimals?: number;
  label: string;
  unit?: string;
  size?: "md" | "xl";
}

export function Stepper({ value, onChange, step = 1, min = 0, max = 99999, decimals = 0, label, unit, size = "md" }: StepperProps) {
  const id = useId();
  const [text, setText] = useState<string | null>(null); // non-null while the user is typing
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 10 ** decimals) / 10 ** decimals));
  const shown = text ?? (Number.isFinite(value) ? value.toFixed(decimals) : "");
  return (
    <div className={cx(s.stepper, size === "xl" && s.stepperXl)}>
      <IconButton icon={Minus} label={`Decrease ${label}`} variant="secondary" onClick={() => onChange(clamp(value - step))} disabled={value <= min} />
      <div className={s.stepperValue} style={{ ["--len" as string]: Math.max(3, shown.length) }}>
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <span className={cx(s.stepperSizer, "num")} data-value={shown || "0"}>
        <input
          id={id}
          size={1}
          className={s.stepperInput}
          inputMode={decimals ? "decimal" : "numeric"}
          value={shown}
          onChange={(e) => {
            const raw = e.target.value.replace(/[^0-9.]/g, "");
            setText(raw);
            const n = parseFloat(raw);
            if (Number.isFinite(n)) onChange(clamp(n));
          }}
          onFocus={(e) => e.target.select()}
          onBlur={() => setText(null)}
        />
        </span>
        {unit && <span className={s.stepperUnit}>{unit}</span>}
      </div>
      <IconButton icon={Plus} label={`Increase ${label}`} variant="secondary" onClick={() => onChange(clamp(value + step))} disabled={value >= max} />
    </div>
  );
}

/* ---------- Toggle ---------- */

interface ToggleProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  disabled?: boolean;
}

export function Toggle({ checked, onChange, label, description, icon: Icon, disabled }: ToggleProps) {
  const id = useId();
  return (
    <label htmlFor={id} className={s.toggleRow}>
      {Icon && <Icon size={20} className={s.toggleIcon} aria-hidden />}
      <span className={s.toggleText}>
        <span className={s.toggleLabel}>{label}</span>
        {description && <span className={s.toggleDesc}>{description}</span>}
      </span>
      <input id={id} type="checkbox" role="switch" className={s.switch} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/* ---------- Avatar ---------- */

interface AvatarProps {
  user: Pick<User, "name" | "hue" | "handle"> & { avatar?: string | null };
  size?: number;
  link?: boolean;
  ring?: boolean;
  className?: string;
}

export function Avatar({ user, size = 40, link, ring, className }: AvatarProps) {
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
  const el = (
    <span
      className={cx(s.avatar, ring && s.avatarRing, className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
        background: `oklch(0.78 0.11 ${user.hue})`,
        color: `oklch(0.22 0.05 ${user.hue})`,
      }}
      aria-hidden={link ? undefined : true}
    >
      {user.avatar ? <img src={user.avatar} alt="" width={size} height={size} className={s.avatarImg} loading="lazy" decoding="async" /> : initials}
    </span>
  );
  if (!link) return el;
  return (
    <Link to={`/u/${user.handle}`} aria-label={`${user.name}'s profile`} className={s.avatarLink}>
      {el}
    </Link>
  );
}

/* ---------- Category badge ---------- */

export function CategoryBadge({ kind, size = "md" }: { kind: PostKind; size?: "sm" | "md" }) {
  const meta = CATEGORY[kind];
  const Icon = meta.icon;
  return (
    <span className={cx(s.badge, size === "sm" && s.badgeSm)} style={{ background: `var(--badge-ground, ${meta.soft})`, color: meta.color }}>
      <Icon size={size === "sm" ? 13 : 14} strokeWidth={2.5} aria-hidden />
      {meta.label}
    </span>
  );
}

export function CategoryGlyph({ kind, size = 40 }: { kind: PostKind; size?: number }) {
  const meta = CATEGORY[kind];
  const Icon = meta.icon;
  return (
    <span className={s.glyph} style={{ width: size, height: size, background: meta.soft, color: meta.color }} aria-hidden>
      <Icon size={Math.round(size * 0.5)} strokeWidth={2.25} />
    </span>
  );
}

/* ---------- Progress ---------- */

export function ProgressBar({ value, max, label, color }: { value: number; max: number; label: string; color?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className={s.progress} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <div className={s.progressFill} style={{ transform: `scaleX(${pct / 100})`, background: color }} />
    </div>
  );
}

/* ---------- Misc ---------- */

export function PrivateNote({ children = "Only you" }: { children?: ReactNode }) {
  return (
    <span className={s.private}>
      <Lock size={13} strokeWidth={2.5} aria-hidden />
      {children}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={s.empty}>
      <Icon size={28} strokeWidth={1.75} aria-hidden />
      <p className={s.emptyTitle}>{title}</p>
      {children && <p className={s.emptyBody}>{children}</p>}
      {action}
    </div>
  );
}

export function SectionHeader({ title, action, id }: { title: string; action?: ReactNode; id?: string }) {
  return (
    <div className={s.sectionHeader}>
      <h2 id={id} className={s.sectionTitle}>
        {title}
      </h2>
      {action}
    </div>
  );
}
