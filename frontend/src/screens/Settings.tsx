import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Bell, BellRing, Droplets, Eye, Footprints, KeyRound, LogOut, Palette, Ruler, ShieldCheck, Utensils, Zap, BedDouble, CalendarOff } from "lucide-react";
import { useNavigate } from "react-router";
import type { NotifySettings, PrivacySettings } from "../data/types";
import { useStore } from "../state/store";
import { useAuth } from "../state/auth";
import { api, errorMessage } from "../lib/api";
import { PREVIEW } from "../preview/mode";
import { StartOver } from "../preview/PreviewBar";
import { deviceState, needsInstallFirst, turnOff, turnOn, type DeviceState, type PushStatus } from "../lib/push";
import { TopBar } from "../components/AppShell";
import { CaloriePlan, MacroSettings } from "../components/CaloriePlan";
import { RestTimerSettings } from "../components/RestTimerSettings";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Button, Field, Select, Toggle } from "../components/ui";
import { VISUAL_THEMES, useAppearance } from "../theme/appearance";
import { cx } from "../lib/util";
import s from "./Settings.module.css";

const PRIVACY: { key: keyof PrivacySettings; label: string; icon: typeof Eye; hint: string }[] = [
  { key: "calories", label: "Calorie totals", icon: Utensils, hint: "Daily totals against your target." },
  { key: "height", label: "Height", icon: Ruler, hint: "Shown on your profile." },
  { key: "steps", label: "Steps", icon: Footprints, hint: "Daily steps you log on the calendar." },
  { key: "sleep", label: "Sleep", icon: BedDouble, hint: "Hours you log on the calendar." },
  { key: "restDays", label: "Rest days", icon: CalendarOff, hint: "Marked on your calendar and streak." },
  { key: "water", label: "Water", icon: Droplets, hint: "Glasses per day." },
  { key: "energy", label: "Energy", icon: Zap, hint: "Your 1–5 daily energy check." },
];

const NOTIFY: { key: Exclude<keyof NotifySettings, "reminderHour">; label: string; hint: string }[] = [
  { key: "mentions", label: "@mentions", hint: "Someone tags you in a post, comment or chat." },
  { key: "comments", label: "Comments", hint: "Someone comments on your post." },
  { key: "reactions", label: "Reactions and waves", hint: "Someone cheers your post, or says hello after a few quiet days." },
  { key: "reminders", label: "Daily reminder", hint: "A nudge if you haven’t logged anything by the hour below, plus your planned workouts." },
];

function hourLabel(h: number) {
  const d = new Date();
  d.setHours(h, 0, 0, 0);
  return d.toLocaleTimeString(undefined, { hour: "numeric" });
}

function Section({ id, title, intro, children }: { id: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={s.section}>
      <div className={s.sectionHead}>
        <h2 id={id} className={s.heading}>
          {title}
        </h2>
        {intro && <p className={s.intro}>{intro}</p>}
      </div>
      <div className={s.card}>{children}</div>
    </section>
  );
}

export default function Settings() {
  const { me, updateMe } = useStore();
  const look = useAppearance();
  const { logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [privacy, setPrivacy] = useState<PrivacySettings>(me.privacy);
  const [notify, setNotify] = useState<NotifySettings>(me.notify);
  const [timezone, setTimezone] = useState(me.timezone);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const zones = useMemo(() => {
    try {
      const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
      return list.includes(me.timezone) ? list : [me.timezone, ...list];
    } catch {
      return [me.timezone];
    }
  }, [me.timezone]);
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const save = (patch: Record<string, unknown>, rollback: () => void, message?: string) =>
    updateMe(patch)
      .then(() => message && toast(message))
      .catch((err) => {
        rollback();
        toast(errorMessage(err));
      });

  const setPriv = (key: keyof PrivacySettings, value: boolean) => {
    const prev = privacy;
    setPrivacy({ ...privacy, [key]: value });
    save({ privacy: { [key]: value } }, () => setPrivacy(prev));
  };
  const setNot = (patch: Partial<NotifySettings>) => {
    const prev = notify;
    setNotify({ ...notify, ...patch });
    save({ notify: patch }, () => setNotify(prev));
  };

  return (
    <>
      <TopBar title="Settings" back="/me" />
      <div className={cx("page", s.page)}>
        <Section id="privacy" title="Who sees what" intro="Everyone in the group is someone you invited. Turn a number off and they see that you logged it, not the number. Weigh-ins are always shared.">
          {PRIVACY.map(({ key, label, icon, hint }) => (
            <Toggle key={key} icon={icon} checked={privacy[key]} onChange={(v) => setPriv(key, v)} label={`Share ${label.toLowerCase()}`} description={hint} />
          ))}
        </Section>

        <Section id="notify" title="Notifications">
          {!PREVIEW && <DevicePush />}
          {NOTIFY.map(({ key, label, hint }) => (
            <Toggle key={key} icon={key === "reminders" ? Bell : undefined} checked={notify[key]} onChange={(v) => setNot({ [key]: v })} label={label} description={hint} />
          ))}
          {notify.reminders && (
            <div className={s.row}>
              <Select
                label="Remind me at"
                value={String(notify.reminderHour)}
                onChange={(e) => setNot({ reminderHour: Number(e.target.value) })}
                options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: hourLabel(h) }))}
              />
            </div>
          )}
        </Section>

        <Section id="food" title="Calories and macros" intro="Pick how fast you want to lose or gain. Your daily target follows from your height and latest weigh-in.">
          <CaloriePlan />
          <MacroSettings />
        </Section>

        <Section id="workouts" title="Workouts">
          <RestTimerSettings />
        </Section>

        <Section id="time" title="Time zone">
          <div className={s.row}>
            <Select
              label="Time zone"
              value={timezone}
              onChange={(e) => {
                const prev = timezone;
                setTimezone(e.target.value);
                save({ timezone: e.target.value }, () => setTimezone(prev), "Time zone saved");
              }}
              options={zones.map((z) => ({ value: z, label: z.replaceAll("_", " ") }))}
              hint="Streaks, “today” and reminders follow this."
            />
            {browserZone && browserZone !== timezone && (
              <Button
                size="sm"
                onClick={() => {
                  const prev = timezone;
                  setTimezone(browserZone);
                  save({ timezone: browserZone }, () => setTimezone(prev), "Time zone saved");
                }}
              >
                Use this device’s ({browserZone.replaceAll("_", " ")})
              </Button>
            )}
          </div>
        </Section>

        <Section id="appearance" title="Appearance">
          <div className={s.row}>
            <span className={s.rowLabel}>
              <Palette size={20} aria-hidden /> {VISUAL_THEMES.find((t) => t.id === look.theme)?.name} theme
            </span>
            <Button icon={Palette} onClick={() => navigate("/settings/appearance")}>
              Themes and colors
            </Button>
          </div>
        </Section>

        <Section id="account" title="Account" intro={PREVIEW ? "You’re looking around as Sam. There’s no account behind this." : <>Signed in as <strong>@{me.handle}</strong>.</>}>
          <div className={s.actions}>
            {PREVIEW && <StartOver />}
            {!PREVIEW && (
              <Button icon={KeyRound} onClick={() => setPasswordOpen(true)}>
                Change password
              </Button>
            )}
            {me.isAdmin && (
              <Button icon={ShieldCheck} onClick={() => navigate("/admin")}>
                Admin
              </Button>
            )}
            <Button icon={LogOut} variant="danger" onClick={() => logout()}>
              {PREVIEW ? "Leave preview" : "Sign out"}
            </Button>
          </div>
        </Section>
      </div>
      <PasswordSheet open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </>
  );
}

function PasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { changePassword } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next.length < 10) return setError("Use at least 10 characters.");
    if (next !== confirm) return setError("The two new passwords don’t match.");
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next, confirm);
      toast("Password changed. Other devices are signed out.");
      setCurrent("");
      setNext("");
      setConfirm("");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Change password">
      <form className={s.passwordForm} onSubmit={submit} noValidate>
        <Field label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} maxLength={256} />
        <Field label="New password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} hint="At least 10 characters." maxLength={256} />
        <Field label="New password again" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={256} />
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" block disabled={busy || !current || !next}>
          {busy ? "Saving…" : "Save new password"}
        </Button>
      </form>
    </Sheet>
  );
}

const DEVICE_HINT: Record<DeviceState, string> = {
  on: "Mentions, comments, reactions and reminders arrive on this device, even with the app closed.",
  off: "Get mentions, comments, reactions and reminders here, even with the app closed.",
  blocked: "Notifications are blocked for this site. Allow them in your browser’s site settings, then come back.",
  unsupported: "This browser can’t show notifications from the app.",
  "server-off": "Phone notifications aren’t set up on the server yet. Your admin can turn them on.",
};

/** Web Push for the device in hand. The toggles below choose which kinds arrive. */
function DevicePush() {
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
