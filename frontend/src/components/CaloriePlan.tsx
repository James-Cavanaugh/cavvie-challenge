import { useState } from "react";
import { Link } from "react-router";
import { Scale } from "lucide-react";
import type { Activity, MacroSplit, Nutrition, Sex } from "../data/types";
import { errorMessage } from "../lib/api";
import { ACTIVITY, MACROS, SPLITS, caloriesFrom, fuelFor, heightFrom, macroTargets, plausibleBirthYear, weeklyPounds } from "../lib/nutrition";
import { fmt, relativeTime } from "../lib/util";
import { useStore } from "../state/store";
import { useToast } from "./Toast";
import { Button, Chip, Field, Segmented, Select, Stepper, Toggle } from "./ui";
import s from "./CaloriePlan.module.css";

type Aim = "lose" | "keep" | "gain";

const aimOf = (adjust: number | null): Aim => (!adjust ? "keep" : adjust < 0 ? "lose" : "gain");

/**
 * The daily calorie target, worked out from height, the latest weigh-in and a chosen deficit or
 * surplus. It moves with every weigh-in, so there is no number to type in.
 */
export function CaloriePlan({ onSaved }: { onSaved?: () => void }) {
  const { me, updateMe } = useStore();
  const toast = useToast();
  const year = new Date().getFullYear();
  const [plan, setPlan] = useState<Nutrition>(me.nutrition);
  const [feet, setFeet] = useState(me.heightIn ? String(Math.floor(me.heightIn / 12)) : "");
  const [inches, setInches] = useState(me.heightIn ? String(Math.round(me.heightIn % 12)) : "");
  const [born, setBorn] = useState(me.nutrition.birthYear ? String(me.nutrition.birthYear) : "");
  const [busy, setBusy] = useState(false);

  const ft = parseInt(feet, 10);
  const inch = parseInt(inches || "0", 10);
  const heightIn = heightFrom(feet, inches);
  const heightOk = heightIn !== null;
  const bornNum = parseInt(born, 10);
  const bornOk = born === "" || plausibleBirthYear(bornNum, year);
  const next: Nutrition = { ...plan, birthYear: born !== "" && bornOk ? bornNum : null };
  const { weight, weighedAt } = me.fuel;
  const fuel = fuelFor(next, { heightIn, weight, weighedAt, fallback: me.fuel.target }, year);
  const aim = aimOf(next.adjust);
  const amount = Math.abs(next.adjust ?? 0);

  const set = (patch: Partial<Nutrition>) => setPlan((p) => ({ ...p, ...patch }));
  const setAim = (to: Aim) => set({ adjust: to === "keep" ? 0 : (to === "lose" ? -1 : 1) * (amount || (to === "lose" ? 500 : 250)) });

  const heightChanged = heightIn !== null && heightIn !== (me.heightIn ?? null);
  const changed = heightChanged || (["sex", "birthYear", "activity", "adjust"] as const).some((k) => next[k] !== me.nutrition[k]);
  const ready = fuel.maintenance !== null;

  const save = async () => {
    setBusy(true);
    try {
      await updateMe({
        ...(heightChanged ? { heightIn } : {}),
        // Seeing a plan and saving it is choosing it, even when it says "maintain".
        nutrition: { sex: next.sex, birthYear: next.birthYear, activity: next.activity, adjust: next.adjust ?? 0 },
      });
      toast("Calorie plan saved");
      onSaved?.();
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.plan}>
      {ready ? (
        <div className={s.result} aria-live="polite">
          <p className={s.target}>
            <span className="num">{fmt(fuelFor({ ...next, adjust: next.adjust ?? 0 }, { heightIn, weight, weighedAt, fallback: 0 }, year).target)}</span> cal a day
          </p>
          <p className={s.basis}>
            You burn about <strong className="num">{fmt(fuel.maintenance ?? 0)}</strong> a day at <span className="num">{fmt(weight ?? 0, 1)}</span> lb{weighedAt ? ` (weighed ${relativeTime(weighedAt)})` : ""}. This updates with every weigh-in.
          </p>
        </div>
      ) : (
        <p className={s.basis}>
          Your daily calories come from your height and your latest weigh-in. {!heightOk && "Fill in your height below. "}
          {!weight && "Then log a weigh-in."}
        </p>
      )}
      {!weight && (
        <Link to="/log/weight" className={s.weigh}>
          <Scale size={18} aria-hidden /> Log your weight
        </Link>
      )}

      <fieldset className={s.fieldset}>
        <legend className={s.legend}>What are you going for?</legend>
        <Segmented<Aim>
          label="Goal"
          value={aim}
          onChange={setAim}
          options={[...(fuel.canCut ? [{ value: "lose" as const, label: "Lose" }] : []), { value: "keep" as const, label: "Maintain" }, { value: "gain" as const, label: "Gain" }]}
        />
        {!fuel.canCut && <p className={s.note}>For your age or weight, eating enough comes first, so a deficit isn’t offered here.</p>}
        {aim !== "keep" && !(aim === "lose" && !fuel.canCut) && (
          <div className={s.amount}>
            <span className={s.legend}>{aim === "lose" ? "Eat less than you burn by" : "Eat more than you burn by"}</span>
            <Stepper label={aim === "lose" ? "Daily deficit" : "Daily surplus"} value={amount} onChange={(n) => set({ adjust: aim === "lose" ? -n : n })} step={50} min={50} max={1000} unit="cal" />
            <span className={s.pace}>{weeklyPounds(amount)}</span>
          </div>
        )}
        {fuel.floored && <p className={s.note}>That deficit goes lower than is sensible, so your target stops at {fmt(fuel.target)}.</p>}
      </fieldset>

      <div className={s.about}>
        <fieldset className={s.fieldset}>
          <legend className={s.legend}>Height</legend>
          <div className={s.pair}>
            <Field label="Feet" inputMode="numeric" value={feet} maxLength={1} onChange={(e) => setFeet(e.target.value.replace(/\D/g, ""))} error={feet && !(ft >= 3 && ft <= 8) ? "3 to 8" : undefined} />
            <Field label="Inches" inputMode="numeric" value={inches} maxLength={2} onChange={(e) => setInches(e.target.value.replace(/\D/g, ""))} error={inch > 11 ? "0 to 11" : undefined} />
          </div>
        </fieldset>
        <Field label="Birth year (optional)" inputMode="numeric" value={born} maxLength={4} placeholder="e.g. 1990" onChange={(e) => setBorn(e.target.value.replace(/\D/g, ""))} error={born.length === 4 && !bornOk ? "Check the year" : undefined} />
        <Select
          label="Sex (optional)"
          value={next.sex ?? ""}
          onChange={(e) => set({ sex: (e.target.value || null) as Sex | null })}
          options={[
            { value: "", label: "Not set" },
            { value: "female", label: "Female" },
            { value: "male", label: "Male" },
          ]}
        />
        <Select label="Usual activity" value={next.activity} onChange={(e) => set({ activity: e.target.value as Activity })} options={(Object.keys(ACTIVITY) as Activity[]).map((a) => ({ value: a, label: ACTIVITY[a].label }))} hint={ACTIVITY[next.activity].hint} />
      </div>

      <Button variant="primary" block onClick={save} disabled={busy || !bornOk || !heightOk || (!changed && me.nutrition.adjust !== null)}>
        {busy ? "Saving…" : "Save plan"}
      </Button>
      <p className={s.fine}>An estimate, not medical advice. Only you see your plan.</p>
    </div>
  );
}

/** The optional part: protein, carbs and fat. */
export function MacroSettings() {
  const { me, updateMe } = useStore();
  const toast = useToast();
  const [plan, setPlan] = useState<Nutrition>(me.nutrition);
  const [grams, setGrams] = useState(plan.grams ?? macroTargets(me.fuel.target, plan));
  const shown = plan.split === "custom" ? grams : macroTargets(me.fuel.target, plan);
  const unsaved = plan.split === "custom" && (me.nutrition.split !== "custom" || MACROS.some((m) => grams[m.key] !== me.nutrition.grams?.[m.key]));

  const save = (patch: Partial<Nutrition>, message?: string) => {
    const before = plan;
    setPlan({ ...plan, ...patch });
    updateMe({ nutrition: patch })
      .then(() => message && toast(message))
      .catch((err) => {
        setPlan(before);
        toast(errorMessage(err));
      });
  };
  const choose = (split: MacroSplit) => {
    if (split !== "custom") return save({ split });
    setGrams(shown);
    setPlan({ ...plan, split });
  };

  return (
    <div className={s.macros}>
      <Toggle checked={plan.macros} onChange={(macros) => save({ macros })} label="Track macros" description="Add protein, carbs and fat to your foods. Library foods fill them in for you." />
      {plan.macros && (
        <div className={s.split}>
          <div className={s.chips} role="group" aria-label="How to split your calories">
            {(Object.keys(SPLITS) as (keyof typeof SPLITS)[]).map((k) => (
              <Chip key={k} selected={plan.split === k} onClick={() => choose(k)}>
                {SPLITS[k].label}
              </Chip>
            ))}
            <Chip selected={plan.split === "custom"} onClick={() => choose("custom")}>
              My own
            </Chip>
          </div>
          <dl className={s.grams}>
            {MACROS.map((m) => (
              <div key={m.key}>
                <dt>{m.label}</dt>
                <dd>{plan.split === "custom" ? <Stepper label={`${m.label} grams a day`} value={grams[m.key]} onChange={(n) => setGrams((g) => ({ ...g, [m.key]: n }))} step={5} max={1000} unit="g" /> : <span className="num">{fmt(shown[m.key])} g</span>}</dd>
              </div>
            ))}
          </dl>
          {plan.split === "custom" ? (
            <>
              <p className={s.note}>
                Adds up to <span className="num">{fmt(caloriesFrom(grams) ?? 0)}</span> cal. Your target is <span className="num">{fmt(me.fuel.target)}</span>.
              </p>
              {unsaved && (
                <Button size="sm" variant="primary" onClick={() => save({ split: "custom", grams }, "Macro targets saved")}>
                  Save my grams
                </Button>
              )}
            </>
          ) : (
            <p className={s.note}>These follow your calorie target.</p>
          )}
        </div>
      )}
    </div>
  );
}
