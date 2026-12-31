import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Check, Plus, Search } from "lucide-react";
import type { Muscle, Post, StretchData, StretchEntry } from "../../data/types";
import { MUSCLES, STRETCHES, STRETCH_ROUTINES, stretchById } from "../../data/library";
import { useStore } from "../../state/store";
import { errorMessage } from "../../lib/api";
import { EditGate } from "../../components/EditGate";
import { useDraft } from "../../state/useDraft";
import { useToast } from "../../components/Toast";
import { CaptionField, FlowSection, FlowShell, PhotoPicker, WhenPicker } from "../../components/Flow";
import { AliasField } from "../../components/Aliases";
import { MadeBy } from "../../components/MadeBy";
import { StretchPicker } from "../../components/MusclePicker";
import { findStretches, matchedAlias } from "../../lib/search";
import { Button, Chip, ChipRow, Field, Segmented, Stepper, Toggle } from "../../components/ui";
import { LibraryInfoButton } from "../../components/LibraryInfo";
import { Sheet } from "../../components/Sheet";
import { stretchTotalSec } from "../../lib/stats";
import { cx, formatSeconds } from "../../lib/util";
import { BodyTile } from "../../components/BodyMap";
import s from "./Log.module.css";

interface StretchDraft {
  stretches: StretchEntry[];
  feel: NonNullable<StretchData["feel"]> | null;
  when: number | null;
  /** The calendar plan it was started from. */
  planId?: string | null;
  caption: string;
  photo: string | null;
}

const AREAS: { id: string; label: string; areas: Muscle[] }[] = [
  { id: "all", label: "All", areas: [] },
  { id: "picked", label: "Picked", areas: [] },
  { id: "upper", label: "Neck & shoulders", areas: ["neck", "shoulders", "chest"] },
  { id: "arms", label: "Arms", areas: ["biceps", "triceps", "forearms"] },
  { id: "back", label: "Back", areas: ["back"] },
  { id: "core", label: "Core", areas: ["core"] },
  { id: "hips", label: "Hips & glutes", areas: ["hips", "glutes"] },
  { id: "legs", label: "Legs", areas: ["hamstrings", "quads", "calves"] },
];
const PAGE = 30;

export default function StretchLog() {
  return <EditGate kind="stretch">{(post) => <StretchFlow edit={post} />}</EditGate>;
}

function StretchFlow({ edit }: { edit: Post | null }) {
  const { addPost, updatePost, addStretch } = useStore();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [adding, setAdding] = useState(false);
  const editData = edit?.data.type === "stretch" ? edit.data : null;
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  const [area, setArea] = useState("all");
  const fromPlan = useSearchParams()[0].get("plan");
  const draft = useDraft<StretchDraft>(
    "stretch",
    () =>
      editData && edit
        ? { stretches: editData.stretches, feel: editData.feel ?? null, when: edit.createdAt, caption: edit.caption ?? "", photo: edit.photo ?? null }
        : { stretches: [], feel: null, when: null, caption: "", photo: null, planId: fromPlan },
    !edit,
  );
  const d = draft.value;
  const set = (patch: Partial<StretchDraft>) => draft.update((prev) => ({ ...prev, ...patch }));

  const filter = AREAS.find((a) => a.id === area)!;
  const { items: list, closest } = findStretches(
    STRETCHES.filter((st) => !st.archived && (area === "picked" ? d.stretches.some((x) => x.stretchId === st.id) : !filter.areas.length || st.areas.some((a) => filter.areas.includes(a)))),
    query,
  );
  const none = list.length === 0 || closest;
  const shown = list.slice(0, limit);
  const total = stretchTotalSec({ type: "stretch", stretches: d.stretches }, (id) => stretchById(id)?.perSide ?? false);

  const toggle = (id: string) => {
    const st = stretchById(id)!;
    set({
      stretches: d.stretches.some((x) => x.stretchId === id) ? d.stretches.filter((x) => x.stretchId !== id) : [...d.stretches, { stretchId: id, holdSec: st.holdSec, rounds: 2 }],
    });
  };
  const patch = (id: string, p: Partial<StretchEntry>) => set({ stretches: d.stretches.map((x) => (x.stretchId === id ? { ...x, ...p } : x)) });

  const post = async () => {
    const names = d.stretches.map((x) => stretchById(x.stretchId)?.name).filter(Boolean);
    const routine = STRETCH_ROUTINES.find((r) => r.stretchIds.length === d.stretches.length && r.stretchIds.every((id) => d.stretches.some((x) => x.stretchId === id)));
    const payload = {
      kind: "stretch" as const,
      title: routine?.name ?? (names.length <= 2 ? names.join(" + ") : `${names.length} stretches`),
      caption: d.caption.trim(),
      photo: d.photo,
      createdAt: d.when ?? undefined,
      planId: edit ? null : (d.planId ?? fromPlan),
      data: { type: "stretch" as const, stretches: d.stretches, feel: d.feel ?? undefined },
    };
    setBusy(true);
    try {
      if (edit) {
        await updatePost(edit.id, payload);
        toast("Stretch session updated");
        navigate(`/post/${edit.id}`, { replace: true });
        return;
      }
      const created = await addPost(payload);
      draft.finish();
      toast("Stretch session posted");
      navigate("/", { state: { fresh: created.id } });
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FlowShell
      kind="stretch"
      title={edit ? "Edit stretching" : "Log stretching"}
      restoredAt={draft.restoredAt}
      onDiscard={edit ? undefined : draft.discard}
      onDismissRestored={draft.dismissRestored}
      actionNote={
        d.stretches.length ? (
          <span>
            <strong className="num">{d.stretches.length}</strong> {d.stretches.length === 1 ? "stretch" : "stretches"} · <span className="num">{formatSeconds(total)}</span>
          </span>
        ) : (
          "Pick the stretches you did."
        )
      }
      action={
        <Button variant="primary" size="lg" disabled={d.stretches.length === 0 || busy} onClick={post}>
          {busy ? "Saving…" : edit ? "Save changes" : "Post stretching"}
        </Button>
      }
    >
      <FlowSection title="Quick routines">
        <ChipRow label="Stretch routines">
          {STRETCH_ROUTINES.map((r) => {
            const on = r.stretchIds.every((id) => d.stretches.some((x) => x.stretchId === id));
            return (
              <Chip
                key={r.id}
                selected={on}
                onClick={() =>
                  set({
                    stretches: on
                      ? d.stretches.filter((x) => !r.stretchIds.includes(x.stretchId))
                      : [...d.stretches.filter((x) => !r.stretchIds.includes(x.stretchId)), ...r.stretchIds.map((id) => ({ stretchId: id, holdSec: stretchById(id)!.holdSec, rounds: 2 }))],
                  })
                }
              >
                {r.name}
              </Chip>
            );
          })}
        </ChipRow>
      </FlowSection>

      <FlowSection title="Stretches">
        <label className={cx(s.searchWrap, s.searchInline)}>
          <Search size={18} aria-hidden className={s.searchIcon} />
          <input
            type="search"
            className={s.search}
            placeholder={`Search ${STRETCHES.filter((x) => !x.archived).length} stretches…`}
            aria-label="Search stretches"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
              if (area === "picked") setArea("all");
            }}
          />
        </label>
        <ChipRow label="Filter by body area">
          {AREAS.filter((a) => a.id !== "picked" || d.stretches.length > 0).map((a) => (
            <Chip
              key={a.id}
              selected={area === a.id}
              onClick={() => {
                setArea(a.id);
                setLimit(PAGE);
              }}
            >
              {a.id === "picked" ? `Picked (${d.stretches.length})` : a.label}
            </Chip>
          ))}
        </ChipRow>
        {closest && (
          <p className={s.closest} role="status">
            Nothing called “{query.trim()}”{area !== "all" ? " in this area" : ""}. Closest names:
          </p>
        )}
        <ul className={s.pickList}>
          {shown.map((st) => {
            const alias = query ? matchedAlias(st, query) : null;
            const entry = d.stretches.find((x) => x.stretchId === st.id);
            return (
              <li key={st.id} className={cx(s.pickItem, entry && s.pickItemOn)}>
                <div className={s.pickHead}>
                  <button type="button" className={s.pickRow} aria-pressed={Boolean(entry)} onClick={() => toggle(st.id)}>
                    <BodyTile primary={st.areas} className={s.pickGlyph} />
                    <span className={s.pickText}>
                      <span className={s.pickName}>
                        {st.name} <MadeBy item={st} />
                      </span>
                      <span className={s.pickMeta}>
                        {alias && `Also called ${alias} · `}
                        {st.areas.map((a) => MUSCLES[a].label).join(", ")} · {formatSeconds(st.holdSec)} hold{st.perSide ? ", each side" : ""}
                      </span>
                    </span>
                    <span className={cx(s.pickCheck, entry && s.pickCheckOn)} aria-hidden>
                      {entry && <Check size={16} strokeWidth={3} />}
                    </span>
                  </button>
                  <LibraryInfoButton kind="stretch" item={st} />
                </div>
                {entry && (
                  <div className={s.pickDetail}>
                    <div className={s.pickStepper}>
                      <span className={s.pickStepperLabel}>Hold</span>
                      <Stepper label={`${st.name} hold in seconds`} value={entry.holdSec} onChange={(v) => patch(st.id, { holdSec: v })} step={15} min={15} max={300} unit="sec" />
                    </div>
                    <div className={s.pickStepper}>
                      <span className={s.pickStepperLabel}>Rounds</span>
                      <Stepper label={`${st.name} rounds`} value={entry.rounds} onChange={(v) => patch(st.id, { rounds: v })} min={1} max={10} />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {list.length > shown.length && (
          <Button variant="ghost" block onClick={() => setLimit((l) => l + PAGE * 2)}>
            Show more ({list.length - shown.length} left)
          </Button>
        )}
        {list.length === 0 && <p className={s.emptyNote}>No stretches match{query ? ` “${query}”` : ""}.</p>}
        <Button icon={Plus} block onClick={() => setAdding(true)}>
          {query && none ? `Add “${query.trim()}” as a stretch` : "Add your own stretch"}
        </Button>
        {adding && (
          <NewStretchSheet
            initialName={query}
            onClose={() => setAdding(false)}
            onSave={async (input) => {
              const st = await addStretch(input);
              setQuery("");
              setArea("picked"); // so it's in view, checked
              if (!d.stretches.some((x) => x.stretchId === st.id)) set({ stretches: [...d.stretches, { stretchId: st.id, holdSec: st.holdSec, rounds: 2 }] });
              setAdding(false);
              toast(`${st.name} added to the library`);
            }}
          />
        )}
      </FlowSection>

      <FlowSection title="How do you feel?">
        <Segmented<NonNullable<StretchDraft["feel"]>>
          label="How do you feel"
          value={d.feel ?? ("" as never)}
          onChange={(feel) => set({ feel })}
          options={[
            { value: "tight", label: "Still tight" },
            { value: "okay", label: "Okay" },
            { value: "loose", label: "Loose" },
          ]}
        />
      </FlowSection>

      <FlowSection title="When">
        <WhenPicker value={d.when} onChange={(when) => set({ when })} />
      </FlowSection>
      <FlowSection title="Photo">
        <PhotoPicker value={d.photo} onChange={(photo) => set({ photo })} />
      </FlowSection>
      <CaptionField value={d.caption} onChange={(caption) => set({ caption })} />
    </FlowShell>
  );
}

function NewStretchSheet({
  initialName,
  onClose,
  onSave,
}: {
  initialName: string;
  onClose: () => void;
  onSave: (input: { name: string; aliases: string[]; areas: Muscle[]; holdSec: number; perSide: boolean }) => Promise<void>;
}) {
  const toast = useToast();
  const [name, setName] = useState(initialName);
  const [areas, setAreas] = useState<Muscle[]>([]);
  const [aliases, setAliases] = useState<string[]>([]);
  const [holdSec, setHoldSec] = useState(30);
  const [perSide, setPerSide] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const nameError = touched && name.trim().length < 2 ? "Give it a name" : undefined;

  return (
    <Sheet open onClose={onClose} title="New stretch" size="tall">
      <form
        className={s.sheetForm}
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (name.trim().length < 2 || areas.length === 0) return;
          setBusy(true);
          onSave({ name: name.trim(), aliases, areas, holdSec, perSide })
            .catch((err) => toast(errorMessage(err)))
            .finally(() => setBusy(false));
        }}
      >
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Doorframe lat lean" autoFocus maxLength={80} error={nameError} />
        <AliasField value={aliases} onChange={setAliases} placeholder="e.g. Side lean" />
        <StretchPicker areas={areas} onChange={setAreas} error={touched && areas.length === 0 ? "Pick at least one area" : undefined} />
        <div className={s.pickStepper}>
          <span className={s.pickStepperLabel}>Usual hold</span>
          <Stepper label="Usual hold in seconds" value={holdSec} onChange={setHoldSec} step={15} min={15} max={300} unit="sec" />
        </div>
        <Toggle checked={perSide} onChange={setPerSide} label="Done on each side" description="Hold time counts twice, once per side." />
        <Button variant="primary" size="lg" block type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save for everyone"}
        </Button>
      </form>
    </Sheet>
  );
}
