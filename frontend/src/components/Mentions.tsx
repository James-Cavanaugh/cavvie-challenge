import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import type { User } from "../data/types";
import { useStore } from "../state/store";
import { Avatar } from "./ui";
import { cx } from "../lib/util";
import s from "./Mentions.module.css";

const HOVER_MS = 280;
const CARD_W = 264;

/** A mention. Resting the mouse on it, or reaching it by keyboard, shows who that is; a tap just opens the profile. */
function MentionLink({ user }: { user: User }) {
  const { state } = useStore();
  const id = useId();
  const timer = useRef(0);
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const left = Math.max(12, Math.min(r.left, window.innerWidth - CARD_W - 12));
    // Above the name when there's room, so it never covers the next line you'd read.
    setAt(r.top > 170 ? { left, bottom: window.innerHeight - r.top + 8 } : { left, top: r.bottom + 8 });
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setAt(null);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!at) return;
    const key = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setAt(null);
    window.addEventListener("scroll", hide, { passive: true, once: true });
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("scroll", hide);
      window.removeEventListener("keydown", key);
    };
  }, [at]);

  const member = state.members[user.id];
  return (
    <>
      <Link
        to={`/u/${user.handle}`}
        className="mention"
        aria-describedby={at ? id : undefined}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          const el = e.currentTarget;
          timer.current = window.setTimeout(() => show(el), HOVER_MS);
        }}
        onPointerLeave={hide}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && show(e.currentTarget)}
        onBlur={hide}
      >
        @{user.name.split(" ")[0]}
      </Link>
      {at &&
        createPortal(
          <span id={id} role="tooltip" className={s.card} style={{ ...at, width: CARD_W }}>
            <Avatar user={user} size={44} />
            <span className={s.cardText}>
              <span className={s.cardName}>{user.name}</span>
              <span className={s.cardMeta}>{[user.relation, user.focus].filter(Boolean).join(" · ") || `@${user.handle}`}</span>
              <span className={s.cardMeta}>
                {member?.checkedIn ? "Checked in today" : "Not checked in yet today"}
                {member && member.streak > 1 ? ` · ${member.streak}-day streak` : ""}
              </span>
            </span>
          </span>,
          document.body,
        )}
    </>
  );
}

/** Renders text with @handles linked to profiles. */
export function MentionText({ text }: { text: string }) {
  const { userByHandle } = useStore();
  const parts = text.split(/(@[a-z0-9_]+)/gi);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("@")) {
          const user = userByHandle(part.slice(1));
          if (user)
            return (
              <MentionLink key={i} user={user} />
            );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

export interface MentionInputHandle {
  focus: () => void;
  insert: (text: string) => void;
}

interface MentionInputProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label: string;
  multiline?: boolean;
  onSubmit?: () => void;
  className?: string;
  placement?: "above" | "below";
  id?: string;
}

/** Text field with an @ member picker. Arrow keys + Enter select, Escape closes. */
export const MentionInput = forwardRef<MentionInputHandle, MentionInputProps>(function MentionInput(
  { value, onChange, placeholder, label, multiline, onSubmit, className, placement = "below", id },
  ref,
) {
  const { state, me } = useStore();
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const matches = useMemo<User[]>(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return state.users
      .filter((u) => u.id !== me.id)
      .filter((u) => u.handle.startsWith(q) || u.name.toLowerCase().split(" ").some((w) => w.startsWith(q)))
      .slice(0, 5);
  }, [query, state.users, me.id]);

  const detect = (text: string, caret: number) => {
    const before = text.slice(0, caret);
    const m = before.match(/(?:^|\s)@([a-z0-9_]*)$/i);
    setQuery(m ? m[1] : null);
    setActive(0);
  };

  const pick = (user: User) => {
    const el = inputRef.current;
    const caret = el?.selectionStart ?? value.length;
    const before = value.slice(0, caret).replace(/@([a-z0-9_]*)$/i, `@${user.handle} `);
    const next = before + value.slice(caret);
    onChange(next);
    setQuery(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    });
  };

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    insert: (text: string) => {
      const el = inputRef.current;
      const caret = el?.selectionStart ?? value.length;
      const pad = caret > 0 && !/\s$/.test(value.slice(0, caret)) ? " " : "";
      const next = value.slice(0, caret) + pad + text + value.slice(caret);
      onChange(next);
      if (text === "@") setQuery("");
      requestAnimationFrame(() => {
        el?.focus();
        const pos = caret + pad.length + text.length;
        el?.setSelectionRange(pos, pos);
      });
    },
  }));

  const onKeyDown = (e: KeyboardEvent) => {
    if (matches.length) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((a) => (a + 1) % matches.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((a) => (a - 1 + matches.length) % matches.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pick(matches[active]);
        return;
      }
      if (e.key === "Escape") {
        e.stopPropagation();
        setQuery(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && onSubmit && !multiline) {
      e.preventDefault();
      onSubmit();
    }
  };

  const listId = `${id ?? label.replace(/\s+/g, "-")}-mentions`;
  const common = {
    ref: inputRef,
    id,
    value,
    placeholder,
    "aria-label": label,
    "aria-autocomplete": "list" as const,
    "aria-controls": matches.length ? listId : undefined,
    "aria-expanded": matches.length > 0,
    "aria-activedescendant": matches.length ? `${listId}-${active}` : undefined,
    role: "combobox",
    onKeyDown,
    onChange: (e: { target: { value: string; selectionStart: number | null } }) => {
      onChange(e.target.value);
      detect(e.target.value, e.target.selectionStart ?? e.target.value.length);
    },
    onBlur: () => window.setTimeout(() => setQuery(null), 150),
    className: cx(s.input, multiline && s.multiline),
  };

  return (
    <div className={cx(s.wrap, className)}>
      {multiline ? <textarea rows={3} {...common} /> : <input type="text" enterKeyHint="send" autoComplete="off" {...common} />}
      {matches.length > 0 && (
        <ul id={listId} role="listbox" aria-label="Mention someone" className={cx(s.list, placement === "above" ? s.above : s.below)}>
          {matches.map((u, i) => (
            <li
              key={u.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cx(s.option, i === active && s.optionActive)}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(u);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <Avatar user={u} size={28} />
              <span className={s.optionName}>{u.name}</span>
              <span className={s.optionHandle}>@{u.handle}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
