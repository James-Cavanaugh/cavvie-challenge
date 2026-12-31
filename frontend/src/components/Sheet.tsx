import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { isMotionReduced } from "../theme/appearance";
import { IconButton } from "./ui";
import { cx } from "../lib/util";
import s from "./Sheet.module.css";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "auto" | "tall";
}

const EXIT_MS = 150;

/**
 * Bottom sheet on phones, centered dialog on desktop. Built on <dialog> so
 * focus trapping, Escape, and the top layer come from the platform.
 */
export function Sheet({ open, onClose, title, children, footer, size = "auto" }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  // Parents often clear their content as they close: keep the last frame for the way out.
  const last = useRef({ title, children, footer });
  if (open) last.current = { title, children, footer };
  const view = last.current;

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open) {
      setClosing(false);
      if (!dlg.open) dlg.showModal();
      return;
    }
    if (!dlg.open) return;
    if (isMotionReduced()) return dlg.close();
    setClosing(true);
    const t = window.setTimeout(() => {
      dlg.close();
      setClosing(false);
    }, EXIT_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={cx(s.sheet, size === "tall" && s.tall, closing && s.closing)}
      aria-label={view.title}
      // React passes these up from a sheet or file picker inside this one: only our own count.
      onClose={(e) => e.target === e.currentTarget && open && onClose()}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && open) onClose();
      }}
    >
      {(open || closing) && (
        <div className={s.inner}>
          <div className={s.grabber} aria-hidden />
          <header className={s.header}>
            <h2 className={s.title}>{view.title}</h2>
            <IconButton icon={X} label="Close" onClick={onClose} />
          </header>
          <div className={s.body}>{view.children}</div>
          {view.footer && <footer className={s.footer}>{view.footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
