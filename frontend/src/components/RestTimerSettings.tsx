import { useEffect, useRef, useState } from "react";
import { Timer } from "lucide-react";
import { errorMessage } from "../lib/api";
import { formatSeconds } from "../lib/util";
import { useStore } from "../state/store";
import { Reveal } from "../motion/Reveal";
import { useToast } from "./Toast";
import { Chip, Stepper, Toggle } from "./ui";
import s from "./RestTimerSettings.module.css";

const PRESETS = [60, 90, 120, 180];

/** Whether a rest countdown follows each set, and how long it is. Saved to the account. */
export function RestTimerSettings() {
  const { me, updateMe } = useStore();
  const toast = useToast();
  const [value, setValue] = useState(me.training);
  const timer = useRef(0);
  const waiting = useRef<Partial<typeof value>>({});
  const flush = useRef(() => {});
  flush.current = () => {
    window.clearTimeout(timer.current);
    const training = waiting.current;
    waiting.current = {};
    if (Object.keys(training).length) updateMe({ training }).catch((err) => toast(errorMessage(err)));
  };
  // Closing the sheet right after a change still saves it.
  useEffect(() => () => flush.current(), []);

  const change = (patch: Partial<typeof value>) => {
    setValue((v) => ({ ...v, ...patch }));
    waiting.current = { ...waiting.current, ...patch };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => flush.current(), 400);
  };

  return (
    <div className={s.box}>
      <Toggle icon={Timer} checked={value.restTimer} onChange={(restTimer) => change({ restTimer })} label="Rest timer between sets" description="For lifting. When you check off a set, a countdown shows how long to rest before the next one." />
      <Reveal open={value.restTimer}>
        <div className={s.length}>
          <span className={s.label}>Rest for {formatSeconds(value.restSec)}</span>
          <div className={s.presets} role="group" aria-label="Rest length">
            {PRESETS.map((sec) => (
              <Chip key={sec} selected={value.restSec === sec} onClick={() => change({ restSec: sec })}>
                {formatSeconds(sec)}
              </Chip>
            ))}
          </div>
          <Stepper label="Rest in seconds" value={value.restSec} onChange={(restSec) => change({ restSec })} step={15} min={15} max={900} unit="sec" />
        </div>
      </Reveal>
    </div>
  );
}
