import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { AnimatePresence, type Variants } from "motion/react";
import * as m from "motion/react-m";
import { ArrowRight, Bell, ChevronLeft, Eye, Palette, Scale, SlidersHorizontal, TrendingDown, TrendingUp, Utensils, Equal, type LucideIcon } from "lucide-react";
import type { Activity, MacroSplit, Nutrition, Sex } from "../../data/types";
import { Logo } from "../../components/AppShell";
import { DevicePush } from "../../components/DevicePush";
import { InstallGuide } from "../../components/InstallGuide";
import { ColorPicker, ThemePicker } from "../../components/LookPicker";
import { RestTimerSettings } from "../../components/RestTimerSettings";
import { useToast } from "../../components/Toast";
import { Button, Chip, Field, Segmented, Select, Toggle } from "../../components/ui";
import { errorMessage } from "../../lib/api";
import { isInstalled, thisDevice, useInstallState } from "../../lib/install";
import { ACTIVITY, SPLITS, fuelFor, heightFrom, plausibleBirthYear, weeklyPounds } from "../../lib/nutrition";
import { HOURS, NOTIFY, hourLabel, timeZones } from "../../lib/settings";
import { cx, fmt } from "../../lib/util";
import { Reveal } from "../../motion/Reveal";
import { Ticker } from "../../motion/Ticker";
import { PREVIEW } from "../../preview/mode";
import { useStore } from "../../state/store";
import { PALETTES } from "../../theme/palettes";
import { VISUAL_THEMES, useAppearance } from "../../theme/appearance";
import { OptionCards } from "./OptionCards";
import { SamplePost } from "./SamplePost";
import s from "./Setup.module.css";

type StepId = "welcome" | "you" | "activity" | "food" | "notify" | "look" | "install" | "done";
type Aim = "lose" | "keep" | "gain";

const ON_PHONE = thisDevice() !== "computer";

const ALL_STEPS: { id: StepId; title: string; intro: string }[] = [
  { id: "welcome", title: "", intro: "" },
  { id: "you", title: "A little about you", intro: "Your calorie estimate uses these. Leave out anything you’d rather not share." },
  { id: "activity", title: "How active are you?", intro: "Think of a usual week, training included." },
  { id: "food", title: "What’s your eating goal?", intro: "Your body burns a certain number of calories a day. Eat less than that and you lose weight, eat more and you gain. Only you see this." },
  { id: "notify", title: "What should we tell you about?", intro: "Pick what’s worth a notification." },
  { id: "look", title: "Make it yours", intro: "Tap a color or a background and the whole app changes. Most backgrounds follow your mouse or finger, so move around." },
  { id: "install", title: ON_PHONE ? "Add Cavvie to your home screen" : "Put Cavvie on your phone", intro: "" },
  { id: "done", title: "You’re all set", intro: "" },
];
// Opened from its icon, the app is already where it should be.
const STEPS = ALL_STEPS.filter((x) => x.id !== "install" || !isInstalled());
const INSTALL = STEPS.findIndex((x) => x.id === "install");
const QUESTIONS = STEPS.length - 2;

const AIMS: { value: Aim; label: string; hint: string; icon: LucideIcon }[] = [
  { value: "lose", label: "Lose weight", hint: "Eat less than your body burns", icon: TrendingDown },
  { value: "keep", label: "Stay where I am", hint: "Eat the same as your body burns", icon: Equal },
  { value: "gain", label: "Gain weight", hint: "Eat more than your body burns", icon: TrendingUp },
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
  // `depth` is set when skipping jumped ahead: how many pages the history holds.
  const here = location.state as { setup?: number; depth?: number } | null;
  const at = Math.min(Math.max(Number(here?.setup) || 0, 0), STEPS.length - 1);
  const step = STEPS[at];

  const [feet, setFeet] = useState(me.heightIn ? String(Math.floor(me.heightIn / 12)) : "");
  const [inches, setInches] = useState(me.heightIn ? String(Math.round(me.heightIn % 12)) : "");
  const [born, setBorn] = useState(me.nutrition.birthYear ? String(me.nutrition.birthYear) : "");
  const [plan, setPlan] = useState<Nutrition>(me.nutrition);
  const [notify, setNotify] = useState(me.notify);
  const [timezone, setTimezone] = useState(me.timezone);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false); // errors show after the first try to continue
  const installed = useInstallState() === "added";
  const zones = useMemo(() => timeZones(me.timezone), [me.timezone]);

  // Which way the pages slide.
  const [move, setMove] = useState({ at, way: 1 });
  if (move.at !== at) setMove({ at, way: at > move.at ? 1 : -1 });
  // The page on screen. Behind `at` while the last one leaves, when a second click would answer the wrong page.
  const arrived = useRef(at);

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
  // An amount set in Settings that isn't one of ours stays on offer.
  const paces = [...new Set([...(aim === "gain" ? [250, 500] : [250, 500, 750]), ...(amount ? [amount] : [])])].sort((a, b) => a - b);
  const difference = fuel.maintenance !== null && adjust !== null ? fuel.target - fuel.maintenance : (adjust ?? 0);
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
    if (busy || arrived.current !== at) return;
    if (step.id === "done" || here?.depth) return close();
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
    else if (at > 0) navigate(-(here?.depth ?? at));
  };

  const skip = async () => {
    setBusy(true);
    try {
      await updateMe({ setupDone: true });
      // Skipping the questions still shows a phone how to get the app.
      if (INSTALL > 0 && ON_PHONE && !PREVIEW) {
        navigate(location.pathname, { state: { setup: INSTALL, depth: at + 1 } });
        setBusy(false);
        return;
      }
      close();
      toast("Skipped. It’s all in Settings when you want it.");
    } catch (err) {
      toast(errorMessage(err));
      setBusy(false);
    }
  };

  const first = me.name.split(" ")[0];
  const asking = at > 0 && step.id !== "done";
  const told = NOTIFY.filter((n) => notify[n.key]);

  return (
    <div className={s.screen}>
      <header className={s.top}>
        <div className={s.topRow}>
          <Logo />
          {step.id !== "done" && step.id !== "install" && (
            <Button variant="ghost" onClick={skip} disabled={busy} className={s.skip}>
              Skip setup
            </Button>
          )}
        </div>
        <div className={s.progress} data-shown={at > 0}>
          <div className={s.bars} role="progressbar" aria-label="Setup" aria-valuemin={0} aria-valuemax={QUESTIONS} aria-valuenow={Math.min(at, QUESTIONS)} aria-valuetext={asking ? `Step ${at} of ${QUESTIONS}: ${step.title}` : undefined}>
            {STEPS.slice(1, -1).map((x, i) => (
              <span key={x.id} data-on={i < at} />
            ))}
          </div>
          <p className={s.count}>
            <span className="num">{Math.min(Math.max(at, 1), QUESTIONS)}</span> of <span className="num">{QUESTIONS}</span>
          </p>
        </div>
      </header>

      <form className={s.form} onSubmit={next} noValidate>
        <main className={s.main}>
          <AnimatePresence mode="wait" initial={false} custom={move.way}>
            <Page key={step.id} way={move.way} wide={step.id === "look"} onArrive={() => (arrived.current = at)}>
              <div className={s.head}>
                <h1 tabIndex={-1} className={s.title}>
                  {step.id === "welcome" ? `Welcome, ${first}` : step.title}
                </h1>
                {step.intro && <p className={s.intro}>{step.intro}</p>}
              </div>

          {step.id === "welcome" && (
            <>
              <p className={s.lead}>{INSTALL > 0 ? "Six quick steps set up your calories, your notifications and how the app looks, and put it on your phone." : "Five quick questions set up your calories, your notifications and how the app looks."} It takes about two minutes.</p>
              <ul className={s.points}>
                <Point icon={Utensils} title="Daily calories that fit you" text="From your height, activity and goal." />
                <Point icon={Eye} title="Your group sees what you log" text="To hide your calories, steps or other numbers, go to Settings. Weigh-ins are always shared." />
                <Point icon={Palette} title="A look you like" text="Seven backgrounds and any color." />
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
              <div>
                <OptionCards<Aim> label="Goal" value={aim} onChange={setAim} options={AIMS.filter((a) => a.value !== "lose" || fuel.canCut)} />
                {!fuel.canCut && <p className={cx(s.note, s.below)}>For your age or weight, eating enough comes first, so losing isn’t offered here.</p>}
                <Reveal open={aim === "lose" || aim === "gain"}>
                  <div className={s.pace}>
                    <h2 className={s.heading}>{aim === "gain" ? "How fast do you want to gain?" : "How fast do you want to lose?"}</h2>
                    <div role="radiogroup" aria-label="Pace" className={s.tiles}>
                      {paces.map((cal) => (
                        <label key={cal} className={s.tile}>
                          <input type="radio" name="setup-pace" className="sr-only" checked={cal === amount} onChange={() => set({ adjust: aim === "gain" ? cal : -cal })} />
                          <strong>{weeklyPounds(cal).replace("about ", "")}</strong>
                          <span>
                            Eat {fmt(cal)} calories {aim === "gain" ? "more" : "less"} a day
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                </Reveal>
                <Reveal open={aim !== null}>
                  <section className={s.sum} aria-labelledby="setup-sum">
                    <h2 id="setup-sum" className={s.heading}>
                      What that means
                    </h2>
                    <dl>
                      <div>
                        <dt>Your body burns</dt>
                        <dd>{fuel.maintenance !== null ? <>about <Ticker still value={fuel.maintenance} format={fmt} className="num" /> a day</> : "we’ll work it out"}</dd>
                      </div>
                      <div>
                        <dt>You eat</dt>
                        <dd>{difference === 0 ? "the same amount" : `${fmt(Math.abs(difference))} ${difference < 0 ? "less" : "more"} than that`}</dd>
                      </div>
                      <div className={s.total}>
                        <dt>Your daily target</dt>
                        <dd>{fuel.maintenance !== null ? <><Ticker still value={fuel.target} format={fmt} className="num" /> calories</> : "Not yet"}</dd>
                      </div>
                    </dl>
                    {fuel.maintenance === null && <p className={s.note}>{heightIn ? "Log your weight after this and your target appears." : "Add your height and log your weight, and your target appears."}</p>}
                    {fuel.floored && <p className={s.note}>Going lower than this isn’t sensible, so your target stops here.</p>}
                  </section>
                </Reveal>
              </div>
              <div className={s.toggles}>
                <Toggle checked={plan.macros} onChange={(macros) => set({ macros })} label="Track macros too" description="Protein, carbs and fat. Library foods fill them in for you." />
                <Reveal open={plan.macros}>
                  <div className={s.chips} role="group" aria-label="How to split your calories">
                    {(Object.keys(SPLITS) as Exclude<MacroSplit, "custom">[]).map((k) => (
                      <Chip key={k} selected={plan.split === k} onClick={() => set({ split: k })}>
                        {SPLITS[k].label}
                      </Chip>
                    ))}
                  </div>
                </Reveal>
              </div>
              <p className={s.fine}>An estimate, not medical advice.</p>
            </>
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
                    Background
                  </h2>
                  <ThemePicker />
                </section>
              </div>
            </div>
          )}

          {step.id === "install" && (
            <>
              <div className={s.must}>
                <img src="/icon-192.png" alt="" width={72} height={72} />
                <div>
                  <p className={s.mustTitle}>You need to do this</p>
                  <p>It puts a Cavvie icon on your phone, so you can open it like any other app, with no browser.</p>
                </div>
              </div>
              <div className={s.card}>
                <InstallGuide />
              </div>
              {ON_PHONE && !installed && (
                <Button type="submit" variant="ghost" className={s.notNow}>
                  I’ll do it later
                </Button>
              )}
            </>
          )}

          {step.id === "done" && (
            <>
              <dl className={s.summary}>
                <Row icon={Utensils} label="Calories">
                  {adjust === null ? "No goal yet" : fuel.maintenance !== null ? `${fmt(fuel.target)} a day` : heightIn ? "Ready after your first weigh-in" : "Ready once you add your height and a weigh-in"}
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
            </Page>
          </AnimatePresence>
        </main>

        <footer className={s.foot}>
          <div className={s.footInner}>
            <p className={s.later}>{step.id === "done" ? "Change any of it in Settings, any time." : step.id === "install" ? "These steps are in Settings too." : step.id === "welcome" ? "You can change everything later in Settings." : "You can change this later in Settings."}</p>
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
                {step.id === "welcome" ? "Get started" : step.id === "look" && INSTALL < 0 ? "Finish" : step.id === "install" && ON_PHONE ? "I added it" : step.id === "done" ? "Open the app" : "Continue"}
                <ArrowRight size={20} strokeWidth={2.25} aria-hidden />
              </Button>
            </div>
          </div>
        </footer>
      </form>
    </div>
  );
}

const leave: Variants = {
  gone: (way: number) => ({ opacity: 0, x: way * -36, transition: { duration: 0.16, ease: "easeIn" } }),
};

/** One page of questions. The old one leaves first; then this one's parts slide in one after another (CSS). */
function Page({ way, wide, onArrive, children }: { way: number; wide: boolean; onArrive: () => void; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    onArrive();
    window.scrollTo(0, 0);
    el.current?.querySelector("h1")?.focus({ preventScroll: true });
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <m.div ref={el} className={cx(s.page, wide && s.wide)} data-way={way < 0 ? "back" : "forward"} variants={leave} custom={way} exit="gone">
      {children}
    </m.div>
  );
}

/** "Comments, reactions and waves". */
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
