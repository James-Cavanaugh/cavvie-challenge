import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { TrendingDown, TrendingUp, Users } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import type { Me, Post } from "../../data/types";
import { useStore } from "../../state/store";
import { useDashboard } from "../../state/queries";
import { api, errorMessage } from "../../lib/api";
import { EditGate } from "../../components/EditGate";
import { useDraft } from "../../state/useDraft";
import { useToast } from "../../components/Toast";
import { CaptionField, FlowSection, FlowShell, PhotoPicker, WhenPicker } from "../../components/Flow";
import { Button, PrivateNote, Stepper } from "../../components/ui";
import { fmt } from "../../lib/util";
import s from "./Log.module.css";

interface WeightDraft {
  value: number;
  when: number | null;
  caption: string;
  photo: string | null;
}

export default function WeightLog() {
  return <EditGate kind="weight">{(post) => <WeightFlow edit={post} />}</EditGate>;
}

function WeightFlow({ edit }: { edit: Post | null }) {
  const { me, addPost, updatePost } = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: dash } = useDashboard(me.handle);
  const editData = edit?.data.type === "weight" ? edit.data : null;
  // Points before the one being edited, so "since last" stays honest in edit mode.
  const history = (dash?.weight ?? []).filter((p) => !edit || p.t < edit.createdAt);
  const last = history[history.length - 1];
  const draft = useDraft<WeightDraft>(
    "weight",
    () =>
      editData && edit
        ? { value: editData.value ?? 0, when: edit.createdAt, caption: edit.caption ?? "", photo: edit.photo ?? null }
        : { value: 0, when: null, caption: "", photo: null },
    !edit,
  );
  const d = draft.value;
  const set = (patch: Partial<WeightDraft>) => draft.update((prev) => ({ ...prev, ...patch }));
  const [busy, setBusy] = useState(false);

  // A fresh weigh-in starts from the last one once the history arrives.
  useEffect(() => {
    if (!edit && d.value === 0 && dash) set({ value: last?.value ?? 180 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dash]);

  const change = last ? Math.round((d.value - last.value) * 10) / 10 : null;
  const start = history[0]?.value;
  const recent = history.slice(-30).map((p) => ({ v: p.value }));
  const Trend = (change ?? 0) <= 0 ? TrendingDown : TrendingUp;
  const sinceLabel = history[0] ? new Date(history[0].t).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";

  // Logged back when a weigh-in could be private. It stays that way.
  const hidden = editData?.shareNumber === false;

  const post = async () => {
    if (!(d.value > 0)) return;
    setBusy(true);
    const payload = {
      kind: "weight" as const,
      title: "Weigh-in",
      caption: d.caption.trim(),
      photo: d.photo ?? null,
      createdAt: d.when ?? undefined,
      data: { type: "weight" as const, value: d.value, change, shareNumber: !hidden },
    };
    try {
      if (edit) {
        await updatePost(edit.id, payload);
        toast("Weigh-in updated");
        navigate(`/post/${edit.id}`, { replace: true });
        return;
      }
      const created = await addPost(payload);
      draft.finish();
      toast("Weigh-in posted");
      // The daily calorie target follows your weight.
      if (me.nutrition.adjust !== null) {
        const before = me.calorieTarget;
        api
          .get<Me>("/me")
          .then((next) => next.calorieTarget !== before && toast(`Your daily calorie target is now ${fmt(next.calorieTarget)}`))
          .catch(() => undefined);
      }
      navigate("/", { state: { fresh: created.id } });
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FlowShell
      kind="weight"
      title={edit ? "Edit weigh-in" : "Log weight"}
      restoredAt={draft.restoredAt}
      onDiscard={edit ? undefined : draft.discard}
      onDismissRestored={draft.dismissRestored}
      action={
        <Button variant="primary" size="lg" onClick={post} disabled={busy || !(d.value > 0)}>
          {busy ? "Saving…" : edit ? "Save changes" : "Save weigh-in"}
        </Button>
      }
    >
      <section className={s.hero} aria-label="Weight">
        <Stepper label="Weight in pounds" value={d.value} onChange={(value) => set({ value })} step={0.2} decimals={1} min={50} max={700} unit="lb" size="xl" />
        <p className={s.heroMeta}>
          {change === null ? (
            <>Your first weigh-in. The trend starts here.</>
          ) : change === 0 ? (
            <>Same as your last weigh-in</>
          ) : (
            <>
              <Trend size={16} aria-hidden />
              <span className="num">
                {change > 0 ? "+" : "−"}
                {fmt(Math.abs(change), 1)} lb
              </span>
              since last weigh-in ({fmt(last!.value, 1)})
            </>
          )}
        </p>
      </section>

      {recent.length > 1 && start !== undefined && (
      <section className={s.trendPanel} aria-label="Recent weigh-ins">
        <div className={s.trendHead}>
          <span className={s.trendTitle}>Last {recent.length} weigh-ins</span>
          <span className={s.trendTotal}>
            <span className="num">{d.value - start < 0 ? "−" : "+"}{fmt(Math.abs(d.value - start), 1)} lb</span> since {sinceLabel}
          </span>
        </div>
        <div className={s.spark} aria-hidden>
          <ResponsiveContainer width="100%" height={64}>
            <LineChart data={recent} margin={{ top: 6, right: 4, bottom: 6, left: 4 }}>
              <YAxis hide domain={["dataMin - 1", "dataMax + 1"]} />
              <Line type="monotone" dataKey="v" stroke="var(--cat-weight)" strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
      )}

      {hidden ? (
        <p className={s.sharedNote}>
          <PrivateNote>Only you see this number</PrivateNote>
        </p>
      ) : (
        <p className={s.sharedNote}>
          <Users size={16} aria-hidden /> Weigh-ins show in the feed with the number.
        </p>
      )}

      <FlowSection title="When">
        <WhenPicker value={d.when} onChange={(when) => set({ when })} />
      </FlowSection>
      <FlowSection title="Photo">
        <PhotoPicker value={d.photo ?? null} onChange={(photo) => set({ photo })} />
      </FlowSection>
      <CaptionField value={d.caption} onChange={(caption) => set({ caption })} placeholder="Anything to add? Type @ to mention someone…" />
    </FlowShell>
  );
}
