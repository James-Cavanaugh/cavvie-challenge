import { IN_LAB, LAB_EVENT, knobs, type LabKnobs } from "./lab";
import { useSyncExternalStore } from "react";
import { storageKey } from "../preview/mode";
import { PALETTES, paletteVars, type Mode, type PaletteId } from "./palettes";

/** `reacts`: the scene answers the mouse or a finger. */
export const VISUAL_THEMES = [
  { id: "summit", name: "Summit", blurb: "Contour lines drifting over quiet terrain.", reacts: true },
  { id: "flow", name: "Flow", blurb: "Slow light and soft, silky color.", reacts: true },
  { id: "signal", name: "Signal", blurb: "A precise grid with pulses of light.", reacts: true },
  { id: "constellation", name: "Constellation", blurb: "Linked points of light with depth.", reacts: true },
  { id: "eclipse", name: "Eclipse", blurb: "Cinematic beams and deep shadow.", reacts: true },
  { id: "momentum", name: "Momentum", blurb: "Layered shapes that lean into motion.", reacts: true },
  { id: "focus", name: "Focus", blurb: "No background. Only your group.", reacts: false },
] as const;

export type VisualTheme = (typeof VISUAL_THEMES)[number]["id"];

export interface Appearance {
  theme: VisualTheme;
  mode: Mode;
  palette: PaletteId | "custom";
  /** #rrggbb, used when palette is "custom". */
  custom: string;
  /** Background strength, 0 to 100. */
  intensity: number;
  /** Background speed as a percentage, 0 to 200. */
  speed: number;
  motion: "system" | "reduced";
  cursor: boolean;
  decor: boolean;
  /** When the person last changed something (ms). 0 means untouched defaults. */
  updatedAt: number;
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: "summit",
  mode: "dark",
  palette: "lime",
  custom: "#d9e542",
  intensity: 60,
  speed: 100,
  motion: "system",
  cursor: true,
  decor: true,
  updatedAt: 0,
};

const KEY = storageKey("appearance");
const BOOT_KEY = storageKey("appearance-boot");
const OWNER_KEY = storageKey("appearance-owner");
const OLD_MODE_KEY = storageKey("theme");

const range = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v))) : fallback;

/** Storage and the server are both untrusted: anything unknown falls back to its default. */
export function normalize(raw: unknown): Appearance {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_APPEARANCE;
  return {
    theme: VISUAL_THEMES.find((t) => t.id === r.theme)?.id ?? d.theme,
    mode: r.mode === "light" || r.mode === "dark" ? r.mode : d.mode,
    palette: r.palette === "custom" ? "custom" : (PALETTES.find((p) => p.id === r.palette)?.id ?? d.palette),
    custom: typeof r.custom === "string" && /^#[0-9a-f]{6}$/i.test(r.custom) ? r.custom.toLowerCase() : d.custom,
    intensity: range(r.intensity, 0, 100, d.intensity),
    speed: range(r.speed, 0, 200, d.speed),
    motion: r.motion === "reduced" ? "reduced" : "system",
    cursor: typeof r.cursor === "boolean" ? r.cursor : d.cursor,
    decor: typeof r.decor === "boolean" ? r.decor : d.decor,
    updatedAt: range(r.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0),
  };
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  if (IN_LAB) return;
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: the choice lasts for this visit */
  }
}

function load(): Appearance {
  const saved = read(KEY);
  if (saved) {
    try {
      return normalize(JSON.parse(saved));
    } catch {
      /* corrupt value: start from defaults */
    }
  }
  // People who chose light before themes existed keep it.
  return { ...DEFAULT_APPEARANCE, mode: read(OLD_MODE_KEY) === "light" ? "light" : "dark" };
}

const systemReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
let current = load();
let reduced = false;
let applied: string[] = [];
const listeners = new Set<() => void>();

function apply() {
  const root = document.documentElement;
  reduced = current.motion === "reduced" || systemReduce.matches;
  const vars = paletteVars(current.palette, current.custom, current.mode);
  const attrs = { theme: current.mode, visual: current.theme, motion: reduced ? "reduced" : "full" };
  const chrome = current.mode === "dark" ? "#0c0c0c" : "#f4f4f4";
  if (IN_LAB) root.style.removeProperty("--surface");
  for (const name of applied) if (!(name in vars)) root.style.removeProperty(name);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  applied = Object.keys(vars);
  Object.assign(root.dataset, attrs);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", chrome);
  // public/boot.js replays this before first paint, so a reload never flashes the defaults.
  write(BOOT_KEY, JSON.stringify({ vars, attrs, chrome }));
}

function commit(next: Appearance) {
  current = next;
  write(KEY, JSON.stringify(next));
  apply();
  listeners.forEach((fn) => fn());
}

/** Applies saved settings. Call once before React renders. */
export function initAppearance() {
  // boot.js may have set properties for an older palette; claim them so apply() can clear them.
  applied = Array.from(document.documentElement.style).filter((n) => n.startsWith("--"));
  apply();
  systemReduce.addEventListener("change", () => {
    apply();
    listeners.forEach((fn) => fn());
  });
  if (IN_LAB) {
    window.addEventListener(LAB_EVENT, (e) => {
      const { look, knobs: next } = (e as CustomEvent<{ look: Appearance; knobs: LabKnobs }>).detail;
      Object.assign(knobs, next);
      commit(normalize(look));
      const root = document.documentElement;
      root.style.setProperty("--ambient-opacity", String(next.opacity));
      const base = getComputedStyle(root).getPropertyValue("--surface");
      if (next.separation) root.style.setProperty("--surface", `oklch(from ${base} calc(l + ${next.separation / 100}) c h)`);
    });
    return;
  }
  // Another tab changed the look.
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY || !e.newValue) return;
    try {
      current = normalize(JSON.parse(e.newValue));
    } catch {
      return;
    }
    apply();
    listeners.forEach((fn) => fn());
  });
}

export const getAppearance = () => current;
export const isMotionReduced = () => reduced;

export function subscribeAppearance(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function setAppearance(patch: Partial<Appearance>) {
  commit(normalize({ ...current, ...patch, updatedAt: Date.now() }));
}

/**
 * Reconciles this device with the signed-in account. Returns settings the server should save, or null.
 * A device last used by someone else never passes their look on to this account.
 */
export function reconcile(local: Appearance, owner: string | null, userId: string, remote: unknown): { use: Appearance; push: boolean } {
  const saved = remote ? normalize(remote) : null;
  if (owner !== null && owner !== userId) return { use: saved ?? DEFAULT_APPEARANCE, push: false };
  if (saved && saved.updatedAt >= local.updatedAt) return { use: saved, push: false };
  return { use: local, push: local.updatedAt > 0 };
}

export function adoptAccount(userId: string, remote: unknown): Appearance | null {
  if (IN_LAB) return null;
  const { use, push } = reconcile(current, read(OWNER_KEY), userId, remote);
  write(OWNER_KEY, userId);
  if (JSON.stringify(use) !== JSON.stringify(current)) commit(use);
  return push ? use : null;
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribeAppearance, getAppearance);
}

export function useReducedMotionPref(): boolean {
  return useSyncExternalStore(subscribeAppearance, isMotionReduced);
}
