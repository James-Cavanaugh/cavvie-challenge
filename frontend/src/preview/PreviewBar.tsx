import { useState } from "react";
import { LogIn, RotateCcw } from "lucide-react";
import { Button } from "../components/ui";
import { Sheet } from "../components/Sheet";
import { leavePreview, resetPreview } from "./mode";
import s from "./PreviewBar.module.css";

/** Erases this visitor's preview changes, after asking. */
export function StartOver({ size }: { size?: "sm" }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button size={size} variant={size ? "ghost" : undefined} icon={RotateCcw} onClick={() => setAsking(true)}>
        Start over
      </Button>
      <Sheet
        open={asking}
        onClose={() => setAsking(false)}
        title="Start the preview over?"
        footer={
          <Button
            variant="danger"
            size="lg"
            block
            icon={RotateCcw}
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void resetPreview();
            }}
          >
            Erase my changes
          </Button>
        }
      >
        <p>This removes everything you logged, wrote or changed in the preview, and brings back the original sample group.</p>
      </Sheet>
    </>
  );
}

/** Always says where you are: a sample group, saved only in this browser. */
export function PreviewBar() {
  return (
    <section className={s.bar} aria-label="Preview">
      <p className={s.text}>
        <strong>Preview.</strong> You’re Sam in a made-up group. Changes stay in this browser.
      </p>
      <div className={s.actions}>
        <StartOver size="sm" />
        <Button size="sm" icon={LogIn} onClick={leavePreview}>
          Sign in
        </Button>
      </div>
    </section>
  );
}
