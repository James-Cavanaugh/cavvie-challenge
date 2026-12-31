import { useState } from "react";
import { useNavigate } from "react-router";
import { Eye, SlidersHorizontal, Utensils } from "lucide-react";
import type { Post } from "../../data/types";
import { useFoodDays } from "../../state/queries";
import { useStore } from "../../state/store";
import { errorMessage } from "../../lib/api";
import { EditGate } from "../../components/EditGate";
import { useDraft } from "../../state/useDraft";
import { useToast } from "../../components/Toast";
import { CaptionField, FlowSection, FlowShell, PhotoPicker, WhenPicker } from "../../components/Flow";
import { Button, PrivateNote, ProgressBar, Stepper, Toggle } from "../../components/ui";
import { PlanSheet } from "../../components/FoodToday";
import { cx, fmt, isoDate } from "../../lib/util";
import s from "./Log.module.css";

interface CaloriesDraft {
  /** Null until it's touched: it follows the day's meals. */
  consumed: number | null;
  target: number;
  burned: number;
  shareNumber: boolean;
  when: number | null;
  caption: string;
  photo: string | null;
}

export default function CaloriesLog() {
  return <EditGate kind="calories">{(post) => <CaloriesFlow edit={post} />}</EditGate>;
}

function CaloriesFlow({ edit }: { edit: Post | null }) {
  const { me, addPost, updatePost } = useStore();
  const editData = edit?.data.type === "calories" ? edit.data : null;
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  const [plan, setPlan] = useState(false);
  const food = useFoodDays();

  const draft = useDraft<CaloriesDraft>(
    "calories",
    () =>
      editData && edit
        ? {
            consumed: editData.consumed ?? 0,
            target: editData.target ?? me.calorieTarget,
            burned: editData.burned ?? 0,
            shareNumber: editData.shareNumber,
            when: edit.createdAt,
            caption: edit.caption ?? "",
            photo: edit.photo ?? null,
          }
        : {
            consumed: null,
            target: me.calorieTarget,
            burned: 0,
            shareNumber: me.privacy.calories,
            when: null,
            caption: "",
            photo: null,
          },
    !edit,
  );
  const d = draft.value;
  const set = (patch: Partial<CaloriesDraft>) => draft.update((prev) => ({ ...prev, ...patch }));
  // The plan decides the target. An older post keeps the one it was logged with.
  const target = edit ? d.target : me.calorieTarget;
  const day = isoDate(d.when ? new Date(d.when) : new Date());
  const isToday = day === isoDate(new Date());
  const eatenThatDay = food.data?.days.find((x) => x.day === day);
  const fromMeals = Math.round(eatenThatDay?.calories ?? 0);
  const consumed = d.consumed ?? (fromMeals || target);
  const budget = target + d.burned;
  const diff = budget - consumed;

  const post = async () => {
    const payload = {
      kind: "calories" as const,
      title: "Daily calories",
      caption: d.caption.trim(),
      photo: d.photo ?? null,
      createdAt: d.when ?? undefined,
      data: { type: "calories" as const, consumed, target, burned: d.burned || null, shareNumber: d.shareNumber },
    };
    setBusy(true);
    try {
      if (edit) {
        await updatePost(edit.id, payload);
        toast("Calories updated");
        navigate(`/post/${edit.id}`, { replace: true });
        return;
      }
      const created = await addPost(payload);
      draft.finish();
      toast("Calories logged");
      navigate("/", { state: { fresh: created.id } });
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FlowShell
      kind="calories"
      title={edit ? "Edit calories" : "Daily calories"}
      restoredAt={draft.restoredAt}
      onDiscard={edit ? undefined : draft.discard}
      onDismissRestored={draft.dismissRestored}
      action={
        <Button variant="primary" size="lg" onClick={post} disabled={busy || food.loading}>
          {busy ? "Saving…" : edit ? "Save changes" : isToday ? "Save today’s total" : "Save total"}
        </Button>
      }
    >
      <section className={s.hero} aria-label="Calories eaten">
        <p className={s.heroLabel}>{isToday ? "Eaten today" : "Eaten that day"}</p>
        <Stepper label="Calories eaten" value={consumed} onChange={(consumed) => set({ consumed })} step={50} max={10000} unit="cal" size="xl" />
        {fromMeals > 0 && fromMeals !== consumed && (
          <Button size="sm" icon={Utensils} onClick={() => set({ consumed: fromMeals })}>
            Use {fmt(fromMeals)} from {isToday ? "today’s" : "that day’s"} {eatenThatDay?.meals === 1 ? "meal" : "meals"}
          </Button>
        )}
      </section>

      <section className={s.budget} aria-label="Against your target">
        <div className={s.budgetTop}>
          <span className={cx(s.budgetResult, diff >= 0 && s.budgetUnder)}>
            <span className="num">{fmt(Math.abs(diff))}</span> {diff >= 0 ? "under" : "over"} your target
          </span>
          <span className={cx(s.budgetOf, "num")}>
            {fmt(consumed)} / {fmt(budget)}
          </span>
        </div>
        <ProgressBar value={Math.min(consumed, budget)} max={budget} label="Calories eaten against target" color={diff >= 0 ? undefined : "var(--ink-secondary)"} />
        {diff < 0 && <p className={s.budgetNote}>Tomorrow’s a new day. Logging it honestly is the win.</p>}
      </section>

      {!edit && (
        <div className={s.targetRow}>
          <span>
            {me.nutrition.adjust === null || me.fuel.maintenance === null
              ? "Get a target from your height and weight."
              : me.nutrition.adjust === 0
                ? "Your target keeps your weight where it is."
                : `Your target is ${fmt(Math.abs(target - me.fuel.maintenance))} ${target < me.fuel.maintenance ? "below" : "above"} what you burn.`}
          </span>
          <Button size="sm" icon={SlidersHorizontal} onClick={() => setPlan(true)}>
            Calorie plan
          </Button>
        </div>
      )}

      <FlowSection title="Extra exercise">
        <Stepper label="Calories burned exercising" value={d.burned} onChange={(burned) => set({ burned })} step={25} max={4000} unit="cal" />
        <p className={s.budgetNote}>Only for more than your usual. Your target already counts regular training.</p>
      </FlowSection>

      <FlowSection title="Who sees the numbers">
        <div className={s.privacyBox}>
          <Toggle
            icon={Eye}
            checked={d.shareNumber}
            onChange={(shareNumber) => set({ shareNumber })}
            label="Show my calories to the group"
            description={d.shareNumber ? "Everyone sees what you ate against your target." : "The group sees you logged your day, not the numbers."}
          />
          {!d.shareNumber && (
            <p className={s.privacyNote}>
              <PrivateNote>Only you see these numbers</PrivateNote>
            </p>
          )}
        </div>
      </FlowSection>

      <FlowSection title="Which day">
        <WhenPicker value={d.when} onChange={(when) => set({ when })} />
      </FlowSection>
      <FlowSection title="Photo">
        <PhotoPicker value={d.photo ?? null} onChange={(photo) => set({ photo })} />
      </FlowSection>
      <CaptionField value={d.caption} onChange={(caption) => set({ caption })} placeholder="How did today go…" />
      <PlanSheet open={plan} onClose={() => setPlan(false)} />
    </FlowShell>
  );
}
