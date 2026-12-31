import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import type { Category } from "../data/types";
import { pastDay } from "../lib/util";
import { useStore } from "./store";

/**
 * Local state for a logging flow that autosaves to the store (and so to
 * localStorage) on every change. Closing the tab never loses progress.
 * `?day=2027-01-31` in the address dates the entry, on a restored draft too.
 */
export function useDraft<T extends { when: number | null; planId?: string | null }>(kind: Category, initial: () => T, persist = true) {
  const { state, saveDraft, clearDraft } = useStore();
  // Editing a posted entry never touches (or restores) the new-post draft.
  const existing = persist ? state.drafts[kind] : undefined;
  const [restoredAt] = useState<number | null>(existing ? existing.savedAt : null);
  const [params] = useSearchParams();
  const [value, setValue] = useState<T>(() => {
    const start = existing ? (existing.value as T) : initial();
    const when = persist ? pastDay(params.get("day")) : null;
    const plan = params.get("plan");
    // A draft of something else, opened from a plan, keeps its own date.
    return when === null || (existing && plan && start.planId !== plan) ? start : { ...start, when };
  });
  const [showRestored, setShowRestored] = useState(Boolean(existing));
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current || !persist) return;
    const t = window.setTimeout(() => saveDraft(kind, value), 200);
    return () => window.clearTimeout(t);
    // saveDraft is stable enough for this purpose; avoid re-saving on store changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, kind, persist]);

  const update = (next: T | ((prev: T) => T)) => {
    dirty.current = true;
    setValue(next);
  };

  const discard = () => {
    dirty.current = false;
    if (persist) clearDraft(kind);
    setValue(initial());
    setShowRestored(false);
  };

  const finish = () => {
    dirty.current = false;
    if (persist) clearDraft(kind);
  };

  return { value, update, restoredAt: showRestored ? restoredAt : null, dismissRestored: () => setShowRestored(false), discard, finish };
}
