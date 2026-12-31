import { BedDouble, CalendarOff, Droplets, Footprints, Ruler, Utensils, type LucideIcon } from "lucide-react";
import type { NotifySettings, PrivacySettings } from "../data/types";

/* The choices in Settings, shared with the setup questions so the two always say the same. */

export const PRIVACY: { key: keyof PrivacySettings; label: string; icon: LucideIcon; hint: string }[] = [
  { key: "calories", label: "Calorie totals", icon: Utensils, hint: "Daily totals against your target." },
  { key: "height", label: "Height", icon: Ruler, hint: "Shown on your profile." },
  { key: "steps", label: "Steps", icon: Footprints, hint: "Daily steps you log on the calendar." },
  { key: "sleep", label: "Sleep", icon: BedDouble, hint: "Hours you log on the calendar." },
  { key: "restDays", label: "Rest days", icon: CalendarOff, hint: "Marked on your calendar and streak." },
  { key: "water", label: "Water", icon: Droplets, hint: "Glasses per day." },
];

export const NOTIFY: { key: Exclude<keyof NotifySettings, "reminderHour">; label: string; hint: string }[] = [
  { key: "mentions", label: "@mentions", hint: "Someone tags you in a post, comment or chat." },
  { key: "comments", label: "Comments", hint: "Someone comments on your post." },
  { key: "reactions", label: "Reactions and waves", hint: "Someone cheers your post, or says hello after a few quiet days." },
  { key: "reminders", label: "Daily reminder", hint: "A nudge if you haven’t logged anything by the hour below, plus your planned workouts." },
];

export function hourLabel(h: number) {
  const d = new Date();
  d.setHours(h, 0, 0, 0);
  return d.toLocaleTimeString(undefined, { hour: "numeric" });
}

/** Every time zone the browser knows, with the current one always among them. */
export function timeZones(current: string): { value: string; label: string }[] {
  let list: string[] = [];
  try {
    list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    /* an older browser: only the current one */
  }
  return (list.includes(current) ? list : [current, ...list]).map((z) => ({ value: z, label: z.replaceAll("_", " ") }));
}

export const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: hourLabel(h) }));
