import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { CircleCheck } from "lucide-react";
import s from "./Toast.module.css";

interface ToastItem {
  id: number;
  text: string;
  action?: ToastAction;
}

export interface ToastAction {
  label: string;
  run: () => void;
}

const ToastContext = createContext<(text: string, action?: ToastAction) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback((text: string, action?: ToastAction) => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, text, action }]);
    window.setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), action ? 7000 : 3200);
  }, []);
  const drop = (id: number) => setItems((prev) => prev.filter((t) => t.id !== id));
  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* layoutRoot: fixed on screen, so a page scroll is not a move. */}
      <m.div layoutRoot className={s.region} role="status" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <m.div
              key={t.id}
              layout="position"
              className={s.toast}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.14 } }}
            >
              <CircleCheck size={18} aria-hidden className={s.icon} />
              {t.text}
              {t.action && (
                <button
                  type="button"
                  className={s.action}
                  onClick={() => {
                    drop(t.id);
                    t.action!.run();
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </m.div>
          ))}
        </AnimatePresence>
      </m.div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
