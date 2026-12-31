export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

let counter = 0;
export function uid(prefix = "id"): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
}

/** Deterministic PRNG so mock data is stable between reloads. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = now - ts;
  if (diff < MIN) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MIN)}m ago`;
  const today = startOfDay(now);
  if (ts >= today) return `${Math.floor(diff / HOUR)}h ago`;
  if (ts >= today - DAY) return `Yesterday, ${clock(ts)}`;
  if (diff < 7 * DAY) return `${weekday(ts)}, ${clock(ts)}`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** "17:30" as people read it: "5:30 PM". */
export function timeOfDay(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return clock(new Date(2027, 0, 4, h, m).getTime());
}

/** `dayAhead` for the middle of a sentence: "today", but still "Friday". */
export const onDay = (day: string) => dayAhead(day).replace(/^To(?=day|morrow)/, "to");

/** "Today", "Tomorrow", "Thursday" for the days just ahead. */
export function dayAhead(day: string, today = isoDate(new Date())): string {
  const at = (s: string) => new Date(`${s}T12:00:00`).getTime();
  const n = Math.round((at(day) - at(today)) / DAY);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  return n > 1 && n < 7 ? weekday(at(day), "long") : new Date(at(day)).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

/** Noon of a day in the last year, or null for today, a day ahead, or anything else. */
export function pastDay(day: string | null, now = Date.now()): number | null {
  const at = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T12:00:00`).getTime() : NaN;
  return at < startOfDay(now) && at > now - 365 * DAY ? at : null;
}

/** 0 = Monday, as the calendar keeps it. */
export function weekdayIndex(day: string): number {
  return (new Date(`${day}T12:00:00`).getDay() + 6) % 7;
}

export function weekday(ts: number, style: "long" | "short" | "narrow" = "short"): string {
  return new Date(ts).toLocaleDateString(undefined, { weekday: style });
}

export function dayLabel(ts: number, now = Date.now()): string {
  const today = startOfDay(now);
  if (ts >= today) return "Today";
  if (ts >= today - DAY) return "Yesterday";
  return new Date(ts).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

export function fmt(n: number, digits = 0): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function formatDuration(min: number): string {
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatSeconds(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m}m ${s}s` : `${m} min`;
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${fmt(n)} ${n === 1 ? one : many}`;
}

/** Epley estimated one-rep max. */
export function est1RM(weight: number, reps: number): number {
  if (reps <= 1) return weight;
  return weight * (1 + reps / 30);
}

export function mealTypeForHour(h: number): "breakfast" | "lunch" | "dinner" | "snack" {
  if (h < 10.5) return "breakfast";
  if (h < 14.5) return "lunch";
  if (h >= 17 && h < 21) return "dinner";
  return "snack";
}

/** Downscale an uploaded photo to keep local storage small. Strips EXIF by re-encoding. */
export async function readPhoto(file: File, max = 1080): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
