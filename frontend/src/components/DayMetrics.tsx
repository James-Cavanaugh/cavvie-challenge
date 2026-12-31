import { useState } from "react";
import { BedDouble } from "lucide-react";
import type { DailyMetric } from "../data/types";
import { api, errorMessage } from "../lib/api";
import { useToast } from "./Toast";
import { Button, Field, Stepper, Toggle } from "./ui";
import s from "../screens/Calendar.module.css";

/** Steps, sleep, water and the rest-day switch for one day. Used on the
 *  calendar and from the log hub's quick list. */
export function DayMetrics({ day, metric, onSaved, heading = true }: { day: string; metric?: DailyMetric; onSaved: () => void; heading?: boolean }) {
  const toast = useToast();
  const [steps, setSteps] = useState(metric?.steps != null ? String(metric.steps) : "");
  const [sleep, setSleep] = useState(metric?.sleepHours ?? 0);
  const [water, setWater] = useState(metric?.waterGlasses ?? 0);
  const [rest, setRest] = useState(Boolean(metric?.restDay));
  const [busy, setBusy] = useState(false);

  const save = (patch: Record<string, unknown>, message = "Saved") => {
    setBusy(true);
    api
      .put("/metrics", { day, ...patch })
      .then(() => {
        toast(message);
        onSaved();
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  return (
    <div className={s.block}>
      {heading && <h3 className={s.blockTitle}>Day stats</h3>}
      <Toggle
        icon={BedDouble}
        checked={rest}
        onChange={(v) => {
          setRest(v);
          save({ restDay: v }, v ? "Rest day marked. Your streak is safe." : "Rest day cleared");
        }}
        label="Rest day"
        description="Planned rest keeps your streak going."
      />
      <form
        className={s.metricForm}
        onSubmit={(e) => {
          e.preventDefault();
          const n = steps.trim() ? parseInt(steps.replace(/\D/g, ""), 10) : null;
          save({ steps: Number.isFinite(n as number) ? n : null, sleepHours: sleep || null, waterGlasses: water || null }, "Day stats saved");
        }}
      >
        <Field label="Steps" inputMode="numeric" value={steps} onChange={(e) => setSteps(e.target.value.replace(/[^\d,]/g, ""))} placeholder="0" suffix="steps" />
        <div className={s.stepperRow}>
          <span className={s.stepperLabel}>Sleep</span>
          <Stepper label="Hours of sleep" value={sleep} onChange={setSleep} step={0.5} decimals={1} min={0} max={24} unit="h" />
        </div>
        <div className={s.stepperRow}>
          <span className={s.stepperLabel}>Water</span>
          <Stepper label="Glasses of water" value={water} onChange={setWater} step={1} min={0} max={50} unit="glasses" />
        </div>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Saving…" : "Save day stats"}
        </Button>
      </form>
    </div>
  );
}
