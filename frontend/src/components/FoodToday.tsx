import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useFoodDays } from "../state/queries";
import { useStore } from "../state/store";
import { fmt, plural } from "../lib/util";
import { CaloriePlan, MacroSettings } from "./CaloriePlan";
import { MacroBars } from "./Macros";
import { Sheet } from "./Sheet";
import { Button, PrivateNote, ProgressBar } from "./ui";
import s from "./FoodToday.module.css";

/** Today's food against the target. For its owner only. */
export function FoodToday() {
  const { me } = useStore();
  const { data } = useFoodDays();
  const [plan, setPlan] = useState(false);
  const today = data?.days.at(-1);
  const eaten = today ? (today.logged ?? Math.round(today.calories)) : 0;
  const { target, macros } = me.fuel;
  const left = target - eaten;
  const chosen = me.nutrition.adjust !== null;
  return (
    <section className={s.card} aria-labelledby="food-today">
      <div className={s.head}>
        <h2 id="food-today" className={s.title}>
          Today
        </h2>
        <PrivateNote />
        <Button size="sm" icon={SlidersHorizontal} onClick={() => setPlan(true)}>
          {chosen ? "Calorie plan" : "Set up a plan"}
        </Button>
      </div>
      <p className={s.big}>
        <span className="num">{today ? fmt(eaten) : "–"}</span>
        <span className={s.of}>
          of <span className="num">{fmt(target)}</span> cal
        </span>
      </p>
      <ProgressBar value={Math.min(eaten, target)} max={target} label="Calories eaten today against your target" color="var(--cat-meal)" />
      <p className={s.left}>
        {!today?.meals && !eaten ? "Log a meal and it counts toward this." : left >= 0 ? `${fmt(left)} left${today?.meals ? ` after ${plural(today.meals, "meal")}` : ""}` : `${fmt(-left)} past your target. Tomorrow’s a new day.`}
      </p>
      {macros && today && <MacroBars eaten={{ protein: Math.round(today.protein), carbs: Math.round(today.carbs), fat: Math.round(today.fat) }} target={macros} />}
      <PlanSheet open={plan} onClose={() => setPlan(false)} />
    </section>
  );
}

/** The calorie plan and macros in a sheet, for the food screens. */
export function PlanSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Calorie plan" size="tall">
      {open && (
        <>
          <CaloriePlan onSaved={onClose} />
          <MacroSettings />
        </>
      )}
    </Sheet>
  );
}
