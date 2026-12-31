import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Camera, History, ImagePlus, X } from "lucide-react";
import { TopBar } from "./AppShell";
import { Button, CategoryGlyph, IconButton, ProgressBar, Segmented } from "./ui";
import { morph } from "../motion/morph";
import type { Category } from "../data/types";
import { CATEGORY } from "../lib/categories";
import { MentionInput } from "./Mentions";
import { PhotoFrame } from "./Photo";
import { isCropped } from "../lib/photo";
import { useToast } from "./Toast";
import { DAY, cx, isoDate, relativeTime, startOfDay } from "../lib/util";
import { errorMessage, uploadPhoto } from "../lib/api";
import s from "./Flow.module.css";

interface FlowShellProps {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  action: ReactNode;
  actionNote?: ReactNode;
  restoredAt?: number | null;
  onDiscard?: () => void;
  onDismissRestored?: () => void;
  headerActions?: ReactNode;
  onBack?: () => void;
  wide?: boolean;
  /** Which activity this logs: its icon travels here from the Log page. */
  kind: Category;
  /** For flows with steps: a higher step slides in from the right, a lower one from the left. */
  step?: number;
}

/** Full-screen logging flow with a sticky action bar. Drafts autosave, so closing never loses work. */
export function FlowShell({ title, subtitle, children, action, actionNote, restoredAt, onDiscard, onDismissRestored, headerActions, onBack, wide, kind, step = 0 }: FlowShellProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const before = useRef(step);
  const way = step === before.current ? null : step > before.current ? s.forward : s.back;
  useEffect(() => {
    if (before.current === step) return;
    before.current = step;
    window.scrollTo(0, 0);
  }, [step]);
  // The class has to outlive the render that set it, or the slide would be cut short.
  const slide = useRef<string | null>(null);
  if (way) slide.current = way;
  return (
    <div className={s.flow} style={{ ["--page-w" as string]: wide ? "880px" : "var(--column-w)" }}>
      <TopBar
        title={title}
        subtitle={subtitle}
        back
        onBack={
          onBack ??
          (() => {
            if (onDiscard) toast("Draft saved. Pick it up any time.");
            morph({ go: () => navigate(CATEGORY[kind].group === "food" ? "/log?group=food" : "/log"), from: document.querySelector("[data-flow-glyph]"), to: `[data-hub-glyph="${kind}"]`, name: "glyph", back: true });
          })
        }
        actions={headerActions}
        mark={
          <span className={s.mark} data-flow-glyph>
            <CategoryGlyph kind={kind} size={36} />
          </span>
        }
      />
      {restoredAt && (
        <div className={s.restored} role="status">
          <History size={18} aria-hidden />
          <span>Draft restored from {relativeTime(restoredAt)}</span>
          <Button size="sm" variant="ghost" onClick={onDiscard}>
            Start over
          </Button>
          <IconButton icon={X} label="Dismiss" size={18} onClick={onDismissRestored} />
        </div>
      )}
      <div key={step} className={cx("page", s.body, slide.current)}>
        {children}
      </div>
      <div className={s.actionBar}>
        <div className={s.actionInner}>
          {actionNote && <div className={s.actionNote}>{actionNote}</div>}
          {action}
        </div>
      </div>
    </div>
  );
}

export function FlowSection({ title, children, aside, id }: { title?: string; children: ReactNode; aside?: ReactNode; id?: string }) {
  const autoId = useId();
  const headingId = id ?? autoId;
  return (
    <section className={s.section} aria-labelledby={title ? headingId : undefined}>
      {title && (
        <div className={s.sectionHead}>
          <h2 id={headingId} className={s.sectionTitle}>
            {title}
          </h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/* ---------- When ---------- */

type WhenChoice = "now" | "yesterday" | "other";

/** Retroactive logging: today by default, yesterday in one tap, any date otherwise. */
export function WhenPicker({ value, onChange }: { value: number | null; onChange: (ts: number | null) => void }) {
  const today = startOfDay(Date.now());
  const choice: WhenChoice = value === null ? "now" : value >= today - DAY && value < today ? "yesterday" : "other";
  const [picking, setPicking] = useState(false);
  const showDate = picking || choice === "other";
  const id = useId();
  return (
    <div className={s.when}>
      <Segmented<WhenChoice>
        label="When did this happen"
        value={showDate ? "other" : choice}
        onChange={(c) => {
          setPicking(c === "other");
          if (c === "now") onChange(null);
          if (c === "yesterday") onChange(today - DAY + 18 * 3600_000);
          if (c === "other") onChange(today - 2 * DAY + 12 * 3600_000);
        }}
        options={[
          { value: "now", label: "Today" },
          { value: "yesterday", label: "Yesterday" },
          { value: "other", label: "Earlier" },
        ]}
      />
      {showDate && (
        <div className={s.dateRow}>
          <label htmlFor={id} className={s.dateLabel}>
            Date
          </label>
          <input
            id={id}
            type="date"
            className={s.date}
            max={isoDate(new Date())}
            value={value ? isoDate(new Date(value)) : isoDate(new Date())}
            onChange={(e) => {
              const [y, m, d] = e.target.value.split("-").map(Number);
              if (y) onChange(new Date(y, m - 1, d, 12).getTime());
            }}
          />
        </div>
      )}
    </div>
  );
}

/* ---------- Photo ---------- */

export function PhotoPicker({ value, onChange, prompt = "Add a photo" }: { value: string | null; onChange: (v: string | null) => void; prompt?: string }) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<[number, number] | null>(null);

  // Uploads right away: the server strips location data and stores a WebP copy.
  const onFile = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("That file isn’t a photo.");
    setBusy(true);
    setSent(0);
    setError(null);
    try {
      const up = await uploadPhoto(file, undefined, setSent);
      onChange(up.url);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (value) {
    return (
      <figure className={s.photoPreview}>
        <PhotoFrame className={s.photoFrame} src={value} alt="Your photo for this post" onSize={setSize} />
        <IconButton
          icon={X}
          label="Remove photo"
          variant="secondary"
          className={s.photoRemove}
          onClick={() => {
            setSize(null);
            onChange(null);
          }}
        />
        {size && (
          <figcaption className={s.photoNote}>
            {isCropped(...size) ? "This is how the feed shows it. The edges are cut, but a tap shows the whole photo." : "The feed shows the whole photo."}
          </figcaption>
        )}
      </figure>
    );
  }

  return (
    <div className={s.photoPicker}>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      <input ref={libraryRef} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      <span className={s.photoPrompt} role={error ? "alert" : undefined}>
        {busy ? (sent < 1 ? "Uploading photo…" : "Finishing up…") : (error ?? prompt)}
      </span>
      <div className={s.photoButtons}>
        <Button icon={Camera} onClick={() => cameraRef.current?.click()} disabled={busy} className={s.cameraBtn}>
          Take photo
        </Button>
        <Button icon={ImagePlus} onClick={() => libraryRef.current?.click()} disabled={busy}>
          Choose
        </Button>
      </div>
      {busy && (
        <div className={s.photoProgress}>
          <ProgressBar value={Math.round(sent * 100)} max={100} label="Photo upload" />
        </div>
      )}
    </div>
  );
}

export function CaptionField({ value, onChange, placeholder = "How did it go? Type @ to mention someone…" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const id = useId();
  return (
    <div className={s.caption}>
      <label htmlFor={id} className={s.captionLabel}>
        Message <span className="muted">(optional)</span>
      </label>
      <MentionInput id={id} value={value} onChange={onChange} label="Message" placeholder={placeholder} multiline />
    </div>
  );
}
