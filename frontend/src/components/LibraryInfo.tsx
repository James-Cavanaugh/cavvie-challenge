import { useState } from "react";
import { Info } from "lucide-react";
import type { Exercise, Stretch } from "../data/types";
import { CATEGORIES, EQUIPMENT, LEVELS, METRIC_LABELS, MUSCLES } from "../data/library";
import { useApi } from "../state/queries";
import { formatSeconds } from "../lib/util";
import { BodyMap } from "./BodyMap";
import { MadeBy } from "./MadeBy";
import { Sheet } from "./Sheet";
import { IconButton } from "./ui";
import s from "./LibraryInfo.module.css";

type Detail = (Exercise | Stretch) & { instructions: string[] };

/** A small "i" button that opens how-to details for an exercise or stretch. */
export function LibraryInfoButton({ kind, item }: { kind: "exercise" | "stretch"; item: Exercise | Stretch }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon={Info} label={`About ${item.name}`} size={20} className={s.infoButton} onClick={() => setOpen(true)} />
      {open && <LibraryInfoSheet kind={kind} item={item} onClose={() => setOpen(false)} />}
    </>
  );
}

export function LibraryInfoSheet({ kind, item, onClose }: { kind: "exercise" | "stretch"; item: Exercise | Stretch; onClose: () => void }) {
  const path = `/${kind === "exercise" ? "exercises" : "stretches"}/${encodeURIComponent(item.id)}`;
  const { data, error, loading } = useApi<Detail>(path);
  const ex = kind === "exercise" ? (item as Exercise) : null;
  const st = kind === "stretch" ? (item as Stretch) : null;
  const primary = ex ? ex.primary : st!.areas;
  const secondary = ex?.secondary ?? [];
  const steps = data?.instructions ?? [];

  return (
    <Sheet open onClose={onClose} title={item.name}>
      <div className={s.body}>
        {item.custom && (
          <p>
            <MadeBy item={item} />
          </p>
        )}
        <div className={s.top}>
          <span className={s.figure} aria-hidden>
            <BodyMap primary={primary} secondary={secondary} size={96} />
          </span>
          <dl className={s.facts}>
            {item.aliases && item.aliases.length > 0 && (
              <div>
                <dt>Also called</dt>
                <dd>{item.aliases.slice(0, 4).join(", ")}</dd>
              </div>
            )}
            <div>
              <dt>{ex ? "Works" : "Stretches"}</dt>
              <dd>{primary.map((m) => MUSCLES[m].label).join(", ")}</dd>
            </div>
            {secondary.length > 0 && (
              <div>
                <dt>Also</dt>
                <dd>{secondary.map((m) => MUSCLES[m].label).join(", ")}</dd>
              </div>
            )}
            {ex && (
              <>
                <div>
                  <dt>Equipment</dt>
                  <dd>{EQUIPMENT[ex.equipment] ?? ex.equipment}</dd>
                </div>
                <div>
                  <dt>Type</dt>
                  <dd>
                    {CATEGORIES[ex.category] ?? ex.category}
                    {ex.mechanic ? ` · ${ex.mechanic === "compound" ? "Compound" : "Isolation"}` : ""}
                  </dd>
                </div>
                <div>
                  <dt>Track by</dt>
                  <dd>{METRIC_LABELS[ex.metric]}</dd>
                </div>
                {ex.level && (
                  <div>
                    <dt>Level</dt>
                    <dd>{LEVELS[ex.level]}</dd>
                  </div>
                )}
              </>
            )}
            {st && (
              <div>
                <dt>Hold</dt>
                <dd>
                  {formatSeconds(st.holdSec)}
                  {st.perSide ? ", each side" : ""}
                </dd>
              </div>
            )}
          </dl>
        </div>
        <h3 className={s.heading}>How to do it</h3>
        {loading && <p className={s.muted}>Loading…</p>}
        {error && <p className={s.muted}>{error}</p>}
        {!loading && !error && steps.length === 0 && (
          <p className={s.muted}>{item.custom ? "A member added this one, so there are no steps yet." : "No written steps for this one yet."}</p>
        )}
        {steps.length > 0 && (
          <ol className={s.steps}>
            {steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        )}
      </div>
    </Sheet>
  );
}
