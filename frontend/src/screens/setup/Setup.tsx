import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { ArrowRight, Bell, ChevronLeft, Eye, Palette, Scale, SlidersHorizontal, TrendingDown, TrendingUp, Utensils, Equal, type LucideIcon } from "lucide-react";
import type { Activity, MacroSplit, Nutrition, Sex } from "../../data/types";
import { Logo } from "../../components/AppShell";
import { DevicePush } from "../../components/DevicePush";
import { ColorPicker, ThemePicker } from "../../components/LookPicker";
import { RestTimerSettings } from "../../components/RestTimerSettings";
import { useToast } from "../../components/Toast";
import { Button, Chip, Field, Segmented, Select, Stepper, Toggle } from "../../components/ui";
import { errorMessage } from "../../lib/api";
import { ACTIVITY, SPLITS, fuelFor, heightFrom, plausibleBirthYear, weeklyPounds } from "../../lib/nutrition";
import { HOURS, NOTIFY, PRIVACY, hourLabel, timeZones } from "../../lib/settings";
import { cx, fmt } from "../../lib/util";
import { PREVIEW } from "../../preview/mode";
import { useStore } from "../../state/store";
import { PALETTES } from "../../theme/palettes";
import { VISUAL_THEMES, useAppearance } from "../../theme/appearance";
import { OptionCards } from "./OptionCards";
import { SamplePost } from "./SamplePost";
import s from "./Setup.module.css";

type StepId = "welcome" | "you" | "activity" | "food" | "privacy" | "notify" | "look" | "done";
type Aim = "lose" | "keep" | "gain";

const STEPS: { id: StepId; title: string; intro: string }[] = [
  { id: "welcome", title: "", intro: "" },
  { id: "you", title: "A little about you", intro: "Your calorie estimate uses these. Leave out anything you’d rather not share." },
  { id: "activity", title: "How active are you?", intro: "Think of a usual week, training included." },
  { id: "food", title: "What are you going for?", intro: "This sets your daily calories. Only you see your plan." },
  { id: "privacy", title: "Who sees what?", intro: "Turn a number off and the group sees that you logged it, not the number. Weigh-ins are always shared." },
  { id: "notify", title: "What should we tell you about?", intro: "Pick what’s worth a notification." },
  { id: "look", title: "Make it yours", intro: "Tap around. The whole app changes as you go." },
  { id: "done", title: "You’re all set", intro: "" },
];
const QUESTIONS = STEPS.length - 2;

const AIMS: { value: Aim; label: string; hint: string; icon: LucideIcon }[] = [
  { value: "lose", label: "Lose weight", hint: "Eat a bit less than you burn", icon: TrendingDown },
  { value: "keep", label: "Stay where I am", hint: "Eat about what you burn", icon: Equal },
  { value: "gain", label: "Gain weight", hint: "Eat a bit more than you burn", icon: TrendingUp },
];

/**
 * The questions after sign-up. Each page saves when you continue, so leaving halfway keeps what was
 * answered. The page number lives in the history entry: Back goes back a page, and a reload stays put.
 */
export default function Setup({ onClose }: { onClose: () => void }) {
  const { me, updateMe } = useStore();
  const look = useAppearance();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const at = Math.min(Math.max(Number((location.state as { setup?: number } | null)?.setup) || 0, 0), STEPS.length - 1);
  const step = STEPS[at];

  const [feet, setFeet] = useState(me.heightIn ? String(Math.floor(me.heightIn / 12)) : "");
  const [inches, setInches] = useState(me.heightIn ? String(Math.round(me.heightIn % 12)) : "");
  const [born, setBorn] = useState(me.nutrition.birthYear ? String(me.nutrition.birthYear) : "");
  const [plan, setPlan] = useState<Nutrition>(me.nutrition);
  const [privacy, setPrivacy] = useState(me.privacy);
  const [notify, setNotify] = useState(me.notify);
  const [timezone, setTimezone] = useState(me.timezone);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false); // errors show after the first try to continue
  const zones = useMemo(() => timeZones(me.timezone), [me.timezone]);

  // Which way the page slides in, and a fresh start at the top for each.
  const heading = useRef<HTMLHeadingElement>(null);
  const last = useRef(at);
  const back = at < last.current;
  useEffect(() => {
    if (last.current === at) return;
    last.current = at;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    const before = document.title;
    document.title = "Set up · Cavvie Challenge";
    return () => void (document.title = before);
  }, []);

  const heightIn = heightFrom(feet, inches);
  const heightEmpty = !feet && !inches;
  const heightError = !heightEmpty && heightIn === null ? "Check your height: 3 to 8 feet, 0 to 11 inches." : undefined;
  const bornNum = born ? parseInt(born, 10) : null;
  const bornError = bornNum !== null && !plausibleBirthYear(bornNum) ? "Check the year." : undefined;

  const { weight, weighedAt } = me.fuel;
  const nutrition: Nutrition = { ...plan, birthYear: bornError ? null : bornNum };
  const fuel = fuelFor(nutrition, { heightIn, weight, weighedAt, fallback: me.fuel.target });
  const adjust = plan.adjust !== null && plan.adjust < 0 && !fuel.canCut ? null : plan.adjust;
  const aim: Aim | null = adjust === null ? null : adjust < 0 ? "lose" : adjust > 0 ? "gain" : "keep";
  const amount = Math.abs(adjust ?? 0);
  const set = (patch: Partial<Nutrition>) => setPlan((p) => ({ ...p, ...patch }));
  const setAim = (to: Aim) => to !== aim && set({ adjust: { lose: -500, keep: 0, gain: 250 }[to] });

  /** What this page changes on the account. */
  const answers = (): Record<string, unknown> => {
    switch (step.id) {
      case "you":
        return { ...(heightEmpty ? { clearHeight: true } : { heightIn }), nutrition: { birthYear: nutrition.birthYear, sex: plan.sex } };
      case "activity":
        return { nutrition: { activity: plan.activity } };
      case "food":
        return { nutrition: { ...(adjust === null ? {} : { adjust }), macros: plan.macros, split: plan.split } };
      case "privacy":
        return { privacy };
      case "notify":
        return { notify, timezone };
      case "look":
        return { setupDone: true }; // the look itself is saved as it changes
      default:
        return {};
    }
  };

  const next = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (step.id === "done") return close();
    if (step.id === "you" && (heightError || bornError)) return setChecked(true);
    const patch = answers();
    if (Object.keys(patch).length) {
      setBusy(true);
      try {
        await updateMe(patch);
      } catch (err) {
        toast(errorMessage(err));
        return;
      } finally {
        setBusy(false);
      }
    }
    navigate(location.pathname, { state: { setup: at + 1 } });
  };

  /** Back to where it was opened, without leaving these pages behind in the history. */
  const close = (to?: string) => {
    onClose();
    if (to) navigate(to, { replace: true });
    else if (at > 0) navigate(-at);
  };

  const skip = async () => {
    setBusy(true);
    try {
      await updateMe({ setupDone: true });
      close();
      toast("Skipped. It’s all in Settings when you want it.");
    } catch (err) {
      toast(errorMessage(err));
      setBusy(false);
    }
  };

  const first = me.name.split(" ")[0];
  const asking = at > 0 && step.id !== "done";
  const shared = PRIVACY.filter((p) => privacy[p.key]);
  const told = NOTIFY.filter((n) => notify[n.key]);

  return (
    <div className={s.screen}>
      <header className={s.top}>
        <div className={s.topRow}>
          <Logo compact={asking} />
          {asking && (
            <p className={s.count}>
              <span className="num">{at}</span> of <span className="num">{QUESTIONS}</span>
            </p>
          )}
          {step.id !== "done" && (
            <Button variant="ghost" onClick={skip} disabled={busy} className={s.skip}>
              Skip setup
            </Button>
          )}
        </div>
        {asking && (
          <div className={s.bars} role="progressbar" aria-label="Setup" aria-valuemin={1} aria-valuemax={QUESTIONS} aria-valuenow={at} aria-valuetext={`Step ${at} of ${QUESTIONS}: ${step.title}`}>
            {STEPS.slice(1, -1).map((x, i) => (
              <span key={x.id} data-on={i < at} />
            ))}
          </div>
        )}
      </header>

      <form className={s.form} onSubmit={next} noValidate>
        <main key={step.id} className={cx(s.page, step.id === "look" && s.wide)} data-way={back ? "back" : "forward"}>
          <div className={s.head}>
            <h1 ref={heading} tabIndex={-1} className={s.title}>
              {step.id === "welcome" ? `Welcome, ${first}` : step.title}
            </h1>
            {step.intro && <p className={s.intro}>{step.intro}</p>}
          </div>

          {step.id === "welcome" && (
            <>
              <p className={s.lead}>Six quick questions set up your calories, your privacy and how the app looks. It takes about two minutes.</p>
              <ul className={s.points}>
                <Point icon={Utensils} title="Daily calories that fit you" text="From your height, activity and goal." />
                <Point icon={Eye} title="You choose what the group sees" text="Every number can be shared or hidden, except weigh-ins." />
                <Point icon={Palette} title="A look you like" text="Seven themes and any color." />
                <Point icon={SlidersHorizontal} title="Nothing here is final" text="Every answer is in Settings, so skip now and change it whenever you want." />
              </ul>
              {PREVIEW && <p className={s.note}>You’re trying this as Sam, in a made-up group. What you pick stays in this browser.</p>}
            </>
          )}

          {step.id === "you" && (
            <div className={s.card}>
              <fieldset className={s.fieldset}>
                <legend className={s.legend}>Height</legend>
                <div className={s.pair}>
                  <Field label="Feet" inputMode="numeric" value={feet} maxLength={1} placeholder="5" onChange={(e) => setFeet(e.target.value.replace(/\D/g, ""))} />
                  <Field label="Inches" inputMode="numeric" value={inches} maxLength={2} placeholder="8" onChange={(e) => setInches(e.target.value.replace(/\D/g, ""))} />
                </div>
                {checked && heightError && (
                  <p className={s.error} role="alert">
                    {heightError}
                  </p>
                )}
              </fieldset>
              <Field label="Birth year" inputMode="numeric" value={born} maxLength={4} placeholder="e.g. 1990" onChange={(e) => setBorn(e.target.value.replace(/\D/g, ""))} error={checked ? bornError : undefined} />
              <div className={s.fieldset}>
                <span className={s.legend}>Sex</span>
                <Segmented<Sex | "none">
                  label="Sex"
                  value={plan.sex ?? "none"}
                  onChange={(v) => set({ sex: v === "none" ? null : v })}
                  options={[
                    { value: "female", label: "Female" },
                    { value: "male", label: "Male" },
                    { value: "none", label: "Not saying" },
                  ]}
                />
              </div>
            </div>
          )}

          {step.id === "activity" && (
            <>
              <OptionCards<Activity>
                label="Usual activity"
                value={plan.activity}
                onChange={(activity) => set({ activity })}
                options={(Object.keys(ACTIVITY) as Activity[]).map((a, i) => ({ value: a, label: ACTIVITY[a].label, hint: ACTIVITY[a].hint, level: i + 1 }))}
              />
              <div className={s.toggles}>
                <RestTimerSettings />
              </div>
            </>
          )}

          {step.id === "food" && (
            <>
              <OptionCards<Aim> label="Goal" value={aim} onChange={setAim} options={AIMS.filter((a) => a.value !== "lose" || fuel.canCut)} />
              {!fuel.canCut && <p className={s.note}>For your age or weight, eating enough comes first, so losing isn’t offered here.</p>}
              {aim && (
                <div className={s.card}>
                  {aim !== "keep" && (
                    <div className={s.amount}>
                      <span className={s.legend}>{aim === "lose" ? "Eat less each day by" : "Eat more each day by"}</span>
                      <Stepper label={aim === "lose" ? "Daily deficit" : "Daily surplus"} value={amount} onChange={(n) => set({ adjust: aim === "lose" ? -n : n })} step={50} min={50} max={1000} unit="cal" />
                      <span className={s.note}>{weeklyPounds(amount)}</span>
                    </div>
                  )}
                  {fuel.maintenance !== null ? (
                    <p className={s.target} aria-live="polite">
                      <strong className="num">{fmt(fuel.target)}</strong> cal a day
                    </p>
                  ) : (
                    <p className={s.note}>{heightIn ? "Your daily number appears after your first weigh-in." : "Your daily number appears once you’ve added your height and a weigh-in."}</p>
                  )}
                  {fuel.floored && <p className={s.note}>Going lower isn’t sensible, so your target stops there.</p>}
                </div>
              )}
              <div className={s.toggles}>
                <Toggle checked={plan.macros} onChange={(macros) => set({ macros })} label="Track macros too" description="Protein, carbs and fat. Library foods fill them in for you." />
                {plan.macros && (
                  <div className={s.chips} role="group" aria-label="How to split your calories">
                    {(Object.keys(SPLITS) as Exclude<MacroSplit, "custom">[]).map((k) => (
                      <Chip key={k} selected={plan.split === k} onClick={() => set({ split: k })}>
                        {SPLITS[k].label}
                      </Chip>
                    ))}
                  </div>
                )}
              </div>
              <p className={s.fine}>An estimate, not medical advice.</p>
            </>
          )}

          {step.id === "privacy" && (
            <div className={s.toggles}>
              {PRIVACY.map(({ key, label, icon, hint }) => (
                <Toggle key={key} icon={icon} checked={privacy[key]} onChange={(v) => setPrivacy((p) => ({ ...p, [key]: v }))} label={`Share ${label.toLowerCase()}`} description={hint} />
              ))}
            </div>
          )}

          {step.id === "notify" && (
            <>
              {!PREVIEW && (
                <div className={s.toggles}>
                  <DevicePush />
                </div>
              )}
              <div className={s.toggles}>
                {NOTIFY.map(({ key, label, hint }) => (
                  <Toggle key={key} checked={notify[key]} onChange={(v) => setNotify((n) => ({ ...n, [key]: v }))} label={label} description={hint} />
                ))}
              </div>
              <div className={cx(s.card, s.two)}>
                {notify.reminders && <Select label="Remind me at" value={String(notify.reminderHour)} onChange={(e) => setNotify((n) => ({ ...n, reminderHour: Number(e.target.value) }))} options={HOURS} />}
                <Select label="Time zone" value={timezone} onChange={(e) => setTimezone(e.target.value)} options={zones} />
              </div>
            </>
          )}

          {step.id === "look" && (
            <div className={s.look}>
              <SamplePost />
              <div className={s.pickers}>
                <section aria-labelledby="setup-color" className={s.group}>
                  <h2 id="setup-color" className={s.heading}>
                    Color
                  </h2>
                  <div className={s.card}>
                    <ColorPicker />
                  </div>
                </section>
                <section aria-labelledby="setup-theme" className={s.group}>
                  <h2 id="setup-theme" className={s.heading}>
                    Theme
                  </h2>
                  <ThemePicker />
                </section>
              </div>
            </div>
          )}

          {step.id === "done" && (
            <>
              <dl className={s.summary}>
                <Row icon={Utensils} label="Calories">
                  {adjust === null ? "No goal yet" : fuel.maintenance !== null ? `${fmt(fuel.target)} a day` : heightIn ? "Ready after your first weigh-in" : "Ready once you add your height and a weigh-in"}
                </Row>
                <Row icon={Eye} label="The group sees">
                  {shared.length ? listed(shared.map((p) => p.label)) : "Only that you logged, no numbers"}
                </Row>
                <Row icon={Bell} label="Notifications">
                  {told.length ? listed(told.map((n) => n.label)) : "All off"}
                  {notify.reminders && ` at ${hourLabel(notify.reminderHour)}`}
                </Row>
                <Row icon={Palette} label="Look">
                  {VISUAL_THEMES.find((t) => t.id === look.theme)?.name}, {(PALETTES.find((p) => p.id === look.palette)?.name ?? "your own color").toLowerCase()}, {look.mode}
                </Row>
              </dl>
              <p className={s.where}>
                <SlidersHorizontal size={20} aria-hidden />
                <span>
                  All of this is in <strong>Settings</strong>. Open <strong>You</strong>, then tap the gear at the top.
                </span>
              </p>
            </>
          )}
        </main>

        <footer className={s.foot}>
          <div className={s.footInner}>
            {asking && <p className={s.later}>You can change this later in Settings.</p>}
            <div className={s.actions}>
              {asking && (
                <Button size="lg" icon={ChevronLeft} onClick={() => navigate(-1)} disabled={busy}>
                  Back
                </Button>
              )}
              {step.id === "done" && !me.fuel.weight && (
                <Button size="lg" icon={Scale} onClick={() => close("/log/weight")}>
                  Log your weight
                </Button>
              )}
              <Button type="submit" variant="primary" size="lg" disabled={busy} className={s.go}>
                {step.id === "welcome" ? "Get started" : step.id === "look" ? "Finish" : step.id === "done" ? "Open the app" : "Continue"}
                <ArrowRight size={20} strokeWidth={2.25} aria-hidden />
              </Button>
            </div>
          </div>
        </footer>
      </form>
    </div>
  );
}

/** "Height, steps, sleep". */
const listed = (words: string[]) => words.map((w, i) => (i ? w.toLowerCase() : w)).join(", ");

function Point({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <li>
      <Icon size={22} aria-hidden />
      <span>
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
    </li>
  );
}

function Row({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div>
      <dt>
        <Icon size={20} aria-hidden /> {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}
