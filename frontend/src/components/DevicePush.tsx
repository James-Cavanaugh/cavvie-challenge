import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { deviceState, needsInstallFirst, turnOff, turnOn, type DeviceState, type PushStatus } from "../lib/push";
import { useToast } from "./Toast";
import { Toggle } from "./ui";

const DEVICE_HINT: Record<DeviceState, string> = {
  on: "Mentions, comments, reactions and reminders arrive on this device, even with the app closed.",
  off: "Get mentions, comments, reactions and reminders here, even with the app closed.",
  blocked: "Notifications are blocked for this site. Allow them in your browser’s site settings, then come back.",
  unsupported: "This browser can’t show notifications from the app.",
  "server-off": "Phone notifications aren’t set up on the server yet. Your admin can turn them on.",
};

/** Web Push for the device in hand. The toggles below choose which kinds arrive. */
export function DevicePush() {
  const toast = useToast();
  const [state, setState] = useState<DeviceState | null>(null);
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .get<PushStatus>("/push")
      .then(async (st) => {
        const ds = await deviceState(st);
        if (live) {
          setStatus(st);
          setState(ds);
        }
      })
      .catch(() => live && setState("unsupported"));
    return () => {
      live = false;
    };
  }, []);

  if (state === null || status === null) return null;
  const installFirst = state === "off" && needsInstallFirst();
  const change = async (on: boolean) => {
    setBusy(true);
    try {
      const next = on ? await turnOn(status) : await turnOff();
      setState(next);
      if (on && next === "on") toast("Notifications are on for this device");
      if (on && next === "blocked") toast("Notifications are blocked for this site");
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const usable = state === "on" || state === "off";
  return (
    <Toggle
      icon={BellRing}
      checked={state === "on"}
      disabled={!usable || busy || installFirst}
      onChange={(v) => void change(v)}
      label="Notifications on this device"
      description={installFirst ? "On iPhone and iPad, add the app to your Home Screen first (Share, then Add to Home Screen), then turn this on there." : DEVICE_HINT[state]}
    />
  );
}
