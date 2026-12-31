import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { AtSign, CalendarDays, Camera, Copy, Flame, Lock, MessageSquare, Pencil, Plus, Repeat, Settings as SettingsIcon, UserRoundX, Utensils } from "lucide-react";
import type { DayActivity, Dashboard, Routine, SavedMeal, User } from "../data/types";
import { exerciseById } from "../data/library";
import { PHONE_ERROR, cleanPhone, showPhone, textLink } from "../lib/phone";
import { useStore } from "../state/store";
import { useDashboard, useProfile, type ProfileData } from "../state/queries";
import { errorMessage, uploadPhoto } from "../lib/api";
import { TopBar } from "../components/AppShell";
import { PostCard } from "../components/PostCard";
import { Heatmap } from "../components/Heatmap";
import { AchievementGrid, GoalList } from "../components/Goals";
import { Sheet } from "../components/Sheet";
import { AvatarCropper } from "../components/Photo";
import { RoutineEditor, SavedMealEditor } from "../components/LibraryEditors";
import { useToast } from "../components/Toast";
import { Avatar, Button, EmptyState, Field, IconButton, Segmented, TextArea } from "../components/ui";
import { cx, fmt, isoDate } from "../lib/util";
import { Ticker } from "../motion/Ticker";
import s from "./Profile.module.css";

type Tab = "activity" | "goals" | "awards" | "shared";

/** The 18 weeks a profile calendar covers, with nothing on them yet. */
function blankDays(): DayActivity[] {
  const now = new Date();
  const count = 7 * 17 + ((now.getDay() + 6) % 7) + 1;
  return Array.from({ length: count }, (_, i) => ({ date: isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - count + 1 + i)), count: 0 }));
}

export default function Profile() {
  const { handle } = useParams();
  const { state, me, userByHandle, loadPosts, copyRoutine } = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const user = handle ? userByHandle(handle) : state.users.find((u) => u.id === me.id);
  const [params, setParams] = useSearchParams();
  const tab = (["activity", "goals", "awards", "shared"].includes(params.get("tab") ?? "") ? params.get("tab") : "activity") as Tab;
  const setTab = (t: Tab) => setParams(t === "activity" ? {} : { tab: t }, { replace: true });
  const [editing, setEditing] = useState(false);
  const [editRoutine, setEditRoutine] = useState<Routine | "new" | null>(null);
  const [editMeal, setEditMeal] = useState<SavedMeal | null>(null);
  const profile = useProfile(user?.handle);
  const dash = useDashboard(user?.handle);
  const days = dash.data?.heatmap ?? [];

  useEffect(() => {
    if (user) loadPosts({ type: "all", who: user.handle }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.handle]);

  if (!user) {
    return (
      <>
        <TopBar title="Profile" back />
        <EmptyState icon={UserRoundX} title="No one by that name">
          <Link to="/">Back to the feed</Link>
        </EmptyState>
      </>
    );
  }

  const isMe = user.id === me.id;
  const posts = state.posts.filter((p) => p.userId === user.id).slice(0, 30);
  const goals = profile.data?.goals ?? state.goals.filter((g) => g.userId === user.id && (g.isPublic || isMe));
  const earned = profile.data?.earned ?? state.earned.filter((e) => e.userId === user.id);
  const routines = profile.data?.routines ?? [];
  const meals = profile.data?.savedMeals ?? [];
  const streak = dash.data?.streak.current ?? 0;
  const total = dash.data ? Object.values(dash.data.totals).reduce((n, v) => n + v, 0) : 0;
  const first = user.name.split(" ")[0];
  const joinedLabel = new Date(user.joined + "T12:00").toLocaleDateString(undefined, { month: "short", year: "numeric" });

  return (
    <div style={{ ["--page-w" as string]: "1040px" }}>
      <TopBar
        title={isMe ? "You" : user.name}
        back={!isMe}
        actions={
          isMe && (
            <>
              <Button size="sm" icon={Pencil} onClick={() => setEditing(true)}>
                Edit profile
              </Button>
              <IconButton icon={SettingsIcon} label="Settings" onClick={() => navigate("/settings")} />
            </>
          )
        }
      />
      <div className={cx("page", s.layout)}>
        <aside className={s.card} aria-label={`About ${first}`}>
          <div className={s.identity}>
            <Avatar user={user} size={88} />
            <div className={s.idText}>
              <h2 className={s.name}>{user.name}</h2>
              <p className={s.handle}>
                @{user.handle} · {user.relation}
              </p>
            </div>
          </div>
          <p className={s.bio}>{user.bio}</p>

          <dl className={s.stats}>
            <div>
              <dt>Streak</dt>
              <dd className={s.streak}>
                <Flame size={18} aria-hidden />
                <Ticker className="num" value={streak} format={(n) => fmt(Math.round(n))} />
                <span className={s.unit}>days</span>
              </dd>
            </div>
            <div>
              <dt>Since {joinedLabel}</dt>
              <dd>
                <Ticker className="num" value={total} format={(n) => fmt(Math.round(n))} />
                <span className={s.unit}>activities</span>
              </dd>
            </div>
            <div>
              <dt>Awards</dt>
              <dd>
                <Ticker className="num" value={earned.length} format={(n) => fmt(Math.round(n))} />
              </dd>
            </div>
          </dl>

          <Metrics user={user} profile={profile.data} dash={dash.data} />

          {!isMe && user.phone && (
            <p>
              <a className={s.phone} href={textLink(user.phone, `Hey ${user.name.split(" ")[0]}! `)}>
                <MessageSquare size={16} aria-hidden /> Text {showPhone(user.phone)}
              </a>
            </p>
          )}

          <p className={s.joined}>
            <CalendarDays size={16} aria-hidden /> Joined {new Date(user.joined + "T12:00").toLocaleDateString(undefined, { month: "long", year: "numeric" })} · {user.focus}
          </p>
          {!isMe && (
            <Button icon={AtSign} onClick={() => navigate(`/chat?mention=${user.handle}`)} block>
              Mention {first} in the group chat
            </Button>
          )}
        </aside>

        <div className={s.main}>
          <Segmented<Tab>
            label="Profile sections"
            value={tab}
            onChange={setTab}
            options={[
              { value: "activity", label: "Activity" },
              { value: "goals", label: "Goals" },
              { value: "awards", label: "Awards" },
              { value: "shared", label: "Shared" },
            ]}
          />

          {tab === "activity" && (
            <div className={s.tabBody}>
              <section className={s.panel} aria-label="Activity calendar">
                {/* Until the days arrive, an empty calendar of the same size keeps the page from jumping. */}
                <div aria-busy={days.length === 0}>
                  <Heatmap days={days.length > 0 ? days : blankDays()} label={days.length > 0 ? `${first}'s activity` : "Loading activity"} />
                </div>
              </section>
              <h3 className={s.subhead}>Recent posts</h3>
              {posts.length === 0 ? (
                <EmptyState icon={CalendarDays} title="No posts yet">
                  {isMe ? "Log something and it shows up here." : `${first} hasn’t posted recently.`}
                </EmptyState>
              ) : (
                <div className={s.posts}>
                  {posts.map((p) => (
                    <PostCard key={p.id} post={p} />
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "goals" && (
            <section className={cx(s.panel, s.tabBody)} aria-label="Goals">
              <GoalList goals={goals} emptyText={`${first} hasn’t shared any goals yet.`} />
              {isMe && (
                <Button onClick={() => navigate("/progress")} size="sm">
                  Manage goals in Progress
                </Button>
              )}
            </section>
          )}

          {tab === "awards" && (
            <section className={cx(s.panel, s.tabBody)} aria-label="Achievements">
              <AchievementGrid earned={earned} showLocked={isMe} />
            </section>
          )}

          {tab === "shared" && (
            <section className={s.tabBody} aria-label="Shared routines and meals">
              <div className={s.subheadRow}>
                <h3 className={s.subhead}>Routines</h3>
                {isMe && (
                  <Button size="sm" icon={Plus} onClick={() => setEditRoutine("new")}>
                    New routine
                  </Button>
                )}
              </div>
              {routines.length === 0 ? (
                <EmptyState icon={Repeat} title={isMe ? "No routines yet" : "No shared routines"}>
                  {isMe ? "Build one here, or save a finished workout as a routine." : `${first} hasn’t shared a routine yet.`}
                </EmptyState>
              ) : (
                <ul className={s.routines}>
                  {routines.map((r) => (
                    <li key={r.id} className={s.routine}>
                      <div className={s.routineText}>
                        <h3 className={s.routineName}>
                          {r.name}
                          {!r.shared && <Lock size={14} aria-label="Only you" className={s.routineLock} />}
                        </h3>
                        <p className={s.routineList}>
                          {r.exerciseIds
                            .map((id) => exerciseById(id)?.name)
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <div className={s.routineActions}>
                        {isMe ? (
                          <IconButton icon={Pencil} label={`Edit ${r.name}`} onClick={() => setEditRoutine(r)} />
                        ) : (
                          <IconButton
                            icon={Copy}
                            label={`Save a copy of ${r.name}`}
                            onClick={() =>
                              copyRoutine(r.id)
                                .then(() => toast(`Saved a copy of ${r.name} to your routines`))
                                .catch((err) => toast(errorMessage(err)))
                            }
                          />
                        )}
                        <Button variant="primary" onClick={() => navigate(`/log/workout?routine=${r.id}`)}>
                          Start
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <h3 className={s.subhead}>Meals</h3>
              {meals.length === 0 ? (
                <EmptyState icon={Utensils} title="No shared meals">
                  {isMe ? "Save a meal to your food library when you log it." : `${first} hasn’t shared a meal yet.`}
                </EmptyState>
              ) : (
                <ul className={s.routines}>
                  {meals.map((m) => (
                    <li key={m.id} className={s.routine}>
                      <div className={s.routineText}>
                        <h3 className={s.routineName}>{m.name}</h3>
                        <p className={s.routineList}>
                          {m.items.map((i) => i.name).join(" · ")} · <span className="num">{fmt(m.items.reduce((n, i) => n + i.calories, 0))}</span> cal
                        </p>
                      </div>
                      <div className={s.routineActions}>
                        {isMe && <IconButton icon={Pencil} label={`Edit ${m.name}`} onClick={() => setEditMeal(m)} />}
                        <Button onClick={() => navigate(`/log/meal?saved=${m.id}`)}>Log it</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
      {isMe && <EditProfile open={editing} onClose={() => setEditing(false)} />}
      {isMe && (
        <>
          <RoutineEditor routine={editRoutine === "new" ? null : editRoutine} open={editRoutine !== null} onClose={() => setEditRoutine(null)} onSaved={() => profile.reload()} />
          <SavedMealEditor meal={editMeal} open={editMeal !== null} onClose={() => setEditMeal(null)} onSaved={() => profile.reload()} />
        </>
      )}
    </div>
  );
}

function Metrics({ user, profile, dash }: { user: User; profile?: ProfileData; dash?: Dashboard }) {
  const weight = dash?.weight.at(-1)?.value;
  const items: { label: string; value: string; locked?: boolean }[] = [];
  if (user.heightIn) items.push({ label: "Height", value: `${Math.floor(user.heightIn / 12)}′${Math.round(user.heightIn % 12)}″`, locked: !user.privacy.height });
  if (weight !== undefined) items.push({ label: "Weight", value: `${fmt(weight, 1)} lb` });
  if (profile?.metrics.stepsAvg) items.push({ label: "Avg steps", value: fmt(profile.metrics.stepsAvg) });
  if (profile?.metrics.sleepAvgHr) items.push({ label: "Avg sleep", value: `${fmt(profile.metrics.sleepAvgHr, 1)} h` });
  if (profile?.metrics.restDaysWk) items.push({ label: "Rest days", value: `${fmt(profile.metrics.restDaysWk, 1)}/wk` });
  if (items.length === 0) return null;
  return (
    <dl className={s.metrics}>
      {items.map((m) => (
        <div key={m.label} className={s.metric}>
          <dt>
            {m.label}
            {m.locked && <Lock size={12} aria-label="Only you" />}
          </dt>
          <dd className="num">{m.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function EditProfile({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { me, updateMe, state } = useStore();
  const toast = useToast();
  const pub = state.users.find((u) => u.id === me.id);
  const [name, setName] = useState(me.name);
  const [bio, setBio] = useState(me.bio);
  const [relation, setRelation] = useState(me.relation);
  const [focus, setFocus] = useState(me.focus);
  const [phone, setPhone] = useState(me.phone ? showPhone(me.phone) : "");
  const [phoneError, setPhoneError] = useState<string>();
  const [feet, setFeet] = useState(me.heightIn ? String(Math.floor(me.heightIn / 12)) : "");
  const [inches, setInches] = useState(me.heightIn ? String(Math.round(me.heightIn % 12)) : "");
  const [avatar, setAvatar] = useState<{ key: string | null; url: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const preview = avatar ? avatar.url : (pub?.avatar ?? null);

  const [cropping, setCropping] = useState<File | null>(null);

  const upload = async (file: File) => {
    setCropping(null);
    setBusy(true);
    try {
      const up = await uploadPhoto(file, 640);
      setAvatar({ key: up.key, url: up.url });
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    // Accounts from before sign-up asked can save the rest first. A number that's there can't be emptied.
    const number = cleanPhone(phone);
    if (!number && (phone.trim() || me.phone)) return setPhoneError(PHONE_ERROR);
    const ft = parseInt(feet, 10);
    const inch = parseInt(inches || "0", 10);
    const heightIn = ft > 0 ? ft * 12 + (inch || 0) : null;
    setBusy(true);
    try {
      await updateMe({
        displayName: name.trim() || me.name,
        bio: bio.trim(),
        relation: relation.trim(),
        focus: focus.trim(),
        ...(number ? { phone: number } : {}),
        ...(heightIn ? { heightIn } : { clearHeight: true }),
        ...(avatar ? (avatar.key ? { avatarKey: avatar.key } : { clearAvatar: true }) : {}),
      });
      toast("Profile saved");
      onClose();
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Edit profile"
      size="tall"
      footer={
        <Button variant="primary" size="lg" block onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      }
    >
      <div className={s.form}>
        <div className={s.avatarEdit}>
          <Avatar user={{ name: name || me.name, hue: me.hue, handle: me.handle, avatar: preview }} size={72} />
          <input ref={fileRef} type="file" accept="image/*" hidden
            onChange={(e) => {
              setCropping(e.target.files?.[0] ?? null);
              e.target.value = ""; // so the same photo can be picked again
            }}
          />
          <AvatarCropper file={cropping} onCancel={() => setCropping(null)} onDone={upload} />
          <Button icon={Camera} onClick={() => fileRef.current?.click()} disabled={busy}>
            {preview ? "Change photo" : "Add a photo"}
          </Button>
          {preview && (
            <Button variant="ghost" onClick={() => setAvatar({ key: null, url: null })}>
              Remove
            </Button>
          )}
        </div>
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" />
        <Field
          label="Phone number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={32}
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setPhoneError(undefined);
          }}
          hint="The group sees it, to text you if you go quiet."
          error={phoneError}
        />
        <TextArea label="Bio" value={bio} onChange={(e) => setBio(e.target.value)} rows={3} maxLength={500} />
        <div className={s.formRow}>
          <Field label="How you know the group" value={relation} onChange={(e) => setRelation(e.target.value)} maxLength={40} placeholder="e.g. Cousin" />
          <Field label="Your focus" value={focus} onChange={(e) => setFocus(e.target.value)} maxLength={60} placeholder="e.g. Walking + stretching" />
        </div>
        <div className={s.formRow}>
          <Field label="Height, feet" suffix="ft" inputMode="numeric" value={feet} onChange={(e) => setFeet(e.target.value.replace(/\D/g, ""))} maxLength={1} />
          <Field label="Inches" suffix="in" inputMode="numeric" value={inches} onChange={(e) => setInches(e.target.value.replace(/\D/g, ""))} maxLength={2} />
        </div>
        <p className={s.legendHint}>
          Privacy, notifications and theme are in <Link to="/settings" onClick={onClose}>Settings</Link>.
        </p>
      </div>
    </Sheet>
  );
}
