import { useEffect } from "react";
import type { Notification } from "../data/types";
import { api } from "../lib/api";
import { DAY } from "../lib/util";
import { useUpcoming } from "../state/queries";
import { useToast } from "./Toast";

/**
 * Says so on screen when a planned workout's time comes. The server checks once a minute and sends
 * a notification; asking for the list at the due time brings it in at once, and is what does the
 * job in the preview, where nothing else is running.
 */
export function StartReminder() {
  const { data } = useUpcoming();
  const toast = useToast();

  useEffect(() => {
    const onLive = (e: Event) => {
      const n = (e as CustomEvent<Notification>).detail;
      if (n.kind === "plan" && n.text?.startsWith("Time for")) toast(n.text);
    };
    window.addEventListener("cavvie:notification", onLive);
    return () => window.removeEventListener("cavvie:notification", onLive);
  }, [toast]);

  useEffect(() => {
    const due = (data?.items ?? [])
      .filter((p) => p.startTime)
      .map((p) => new Date(`${p.day}T${p.startTime}:00`).getTime() - Date.now())
      .filter((ms) => ms > 0 && ms < DAY);
    const timers = due.map((ms) => window.setTimeout(() => api.get("/notifications").catch(() => undefined), ms + 1500));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [data]);

  return null;
}
