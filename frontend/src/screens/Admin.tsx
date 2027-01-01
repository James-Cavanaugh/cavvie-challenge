import { useState, type ReactNode } from "react";
import { Navigate } from "react-router";
import { Archive, ArchiveRestore, Copy, Megaphone, DatabaseBackup, Ellipsis, KeyRound, LogOut, Plus, ShieldCheck, ShieldOff, Star, Ticket, Trash2, UserCheck, UserX } from "lucide-react";
import type { Equipment, Exercise, ExerciseCategory, FoodItem, Muscle, Stretch, TrackingMetric } from "../data/types";
import { CATEGORIES, COMMON_FOODS, EQUIPMENT, EXERCISES, FOOD_CATEGORIES, METRIC_LABELS, MUSCLES, STRETCHES } from "../data/library";
import { useStore } from "../state/store";
import { useApi } from "../state/queries";
import { api, errorMessage } from "../lib/api";
import { TopBar } from "../components/AppShell";
import { AliasField } from "../components/Aliases";
import { MacroFields } from "../components/Macros";
import { MadeBy } from "../components/MadeBy";
import { StretchPicker, WorkPicker } from "../components/MusclePicker";
import { findExercises, findFoods, findStretches } from "../lib/search";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Avatar, Button, EmptyState, Field, IconButton, Segmented, Select, TextArea, Toggle } from "../components/ui";
import { inviteLink } from "../lib/invite";
import { cx, fmt, relativeTime } from "../lib/util";
import s from "./Admin.module.css";

interface Account {
  id: string;
  handle: string;
  name: string;
  isAdmin: boolean;
  active: boolean;
  mustChangePassword: boolean;
  joined: string | null;
  lastLogin: string | null;
  posts: number;
}

interface Invite {
  id: string;
  hint: string;
  label: string;
  maxUses: number | null;
  uses: number;
  expiresAt: string | null;
  revoked: boolean;
  usable: boolean;
  createdAt: string;
}

interface Overview {
  accounts: Account[];
  invites: Invite[];
  totals: { posts: number; messages: number };
  backups: { name: string; bytes: number }[];
}

type Tab = "members" | "invites" | "library" | "backups";

export default function Admin() {
  const { me } = useStore();
  const [tab, setTab] = useState<Tab>("members");
  const [announcing, setAnnouncing] = useState(false);
  const overview = useApi<Overview>(me.isAdmin ? "/admin/overview" : null);
  if (!me.isAdmin) return <Navigate to="/" replace />;
  const o = overview.data;

  return (
    <div style={{ ["--page-w" as string]: "880px" }}>
      <TopBar title="Admin" back />
      <div className={cx("page", s.page)}>
        {o && (
          <dl className={s.totals}>
            <div>
              <dt>Members</dt>
              <dd className="num">{o.accounts.filter((a) => a.active).length}</dd>
            </div>
            <div>
              <dt>Posts</dt>
              <dd className="num">{fmt(o.totals.posts)}</dd>
            </div>
            <div>
              <dt>Messages</dt>
              <dd className="num">{fmt(o.totals.messages)}</dd>
            </div>
          </dl>
        )}
        <Button icon={Megaphone} onClick={() => setAnnouncing(true)}>
          Post an announcement
        </Button>
        <Segmented<Tab>
          label="Admin section"
          value={tab}
          onChange={setTab}
          options={[
            { value: "members", label: "Members" },
            { value: "invites", label: "Invites" },
            { value: "library", label: "Library" },
            { value: "backups", label: "Backups" },
          ]}
        />
        {overview.error && !o ? (
          <EmptyState icon={ShieldOff} title="Couldn’t load the admin overview" action={<Button onClick={overview.reload}>Try again</Button>}>
            {overview.error}
          </EmptyState>
        ) : !o ? (
          <p className="muted">Loading…</p>
        ) : tab === "members" ? (
          <Members accounts={o.accounts} reload={overview.reload} />
        ) : tab === "invites" ? (
          <Invites invites={o.invites} reload={overview.reload} />
        ) : tab === "library" ? (
          <Library />
        ) : (
          <Backups backups={o.backups} reload={overview.reload} />
        )}
      </div>
      <AnnounceSheet open={announcing} onClose={() => setAnnouncing(false)} />
    </div>
  );
}

/* ---------- Announcements ---------- */

function AnnounceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [headline, setHeadline] = useState("");
  const [detail, setDetail] = useState("");
  const [notifyAll, setNotifyAll] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const send = () => {
    if (headline.trim().length < 3) return setError("Write a headline of at least 3 characters.");
    setBusy(true);
    api
      .post("/admin/announcements", { headline: headline.trim(), detail: detail.trim(), notify: notifyAll })
      .then(() => {
        toast("Announcement posted to the feed");
        setHeadline("");
        setDetail("");
        setError(undefined);
        onClose();
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Post an announcement"
      footer={
        <Button variant="primary" block icon={Megaphone} onClick={send} disabled={busy}>
          Post it
        </Button>
      }
    >
      <div className={s.sheetBody}>
        <Field label="Headline" value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={100} placeholder="e.g. January challenge starts Monday" error={error} />
        <TextArea label="Details (optional)" value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={500} rows={4} placeholder="What it is, when it runs, how to join…" />
        <Toggle checked={notifyAll} onChange={setNotifyAll} label="Notify everyone" description="Sends a notification to every member, on their phones too if they turned that on." />
      </div>
    </Sheet>
  );
}

/* ---------- Members ---------- */

function Members({ accounts, reload }: { accounts: Account[]; reload: () => void }) {
  const { me, refresh, state } = useStore();
  const toast = useToast();
  const [managing, setManaging] = useState<Account | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const profileOf = (a: Account) => state.users.find((u) => u.id === a.id);

  const close = () => {
    setManaging(null);
    setPassword(null);
  };

  const patch = (a: Account, body: Record<string, unknown>, message: string) => {
    setBusy(true);
    api
      .patch(`/admin/users/${a.id}`, body)
      .then(() => {
        toast(message);
        close();
        reload();
        refresh().catch(() => undefined);
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  const doReset = (a: Account) => {
    setBusy(true);
    api
      .post<{ temporaryPassword: string }>(`/admin/users/${a.id}/reset-password`)
      .then((r) => {
        setPassword(r.temporaryPassword);
        reload();
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  return (
    <>
      <ul className={s.list}>
        {accounts.map((a) => {
          const self = a.id === me.id;
          const profile = profileOf(a);
          return (
            <li key={a.id} className={cx(s.row, !a.active && s.inactive)}>
              <Avatar user={{ name: a.name, handle: a.handle, hue: profile?.hue ?? 0, avatar: profile?.avatar }} size={40} />
              <div className={s.rowText}>
                <p className={s.rowTitle}>
                  {a.name} {self && <span className={s.tag}>You</span>} {a.isAdmin && <span className={s.tag}>Admin</span>} {!a.active && <span className={cx(s.tag, s.tagOff)}>Off</span>}
                  {a.mustChangePassword && <span className={cx(s.tag, s.tagWarn)}>Reset pending</span>}
                </p>
                <p className={s.rowMeta}>
                  @{a.handle} · <span className="num">{fmt(a.posts)}</span> posts · {a.lastLogin ? `seen ${relativeTime(new Date(a.lastLogin).getTime())}` : "never signed in"}
                </p>
              </div>
              {!self && <IconButton icon={Ellipsis} label={`Manage ${a.name}`} onClick={() => setManaging(a)} />}
            </li>
          );
        })}
      </ul>
      <Sheet open={Boolean(managing)} onClose={close} title={password ? "Temporary password" : (managing?.name ?? "Member")}>
        {managing && (
          <div className={s.sheetBody}>
            {password ? (
              <>
                <p>
                  Give this to {managing.name.split(" ")[0]} in person or by text. They’ll choose a new password the next time they sign in. It won’t be shown again.
                </p>
                <CopyBox value={password} label="Temporary password" />
                <Button variant="primary" block onClick={close}>
                  Done
                </Button>
              </>
            ) : (
              <>
                <Button block icon={KeyRound} disabled={busy} onClick={() => doReset(managing)}>
                  Reset password
                </Button>
                <p className={s.actionHint}>Signs them out everywhere and gives you a one-time password to pass on.</p>
                <Button block icon={LogOut} disabled={busy} onClick={() => patch(managing, { signOutEverywhere: true }, `${managing.name} was signed out everywhere`)}>
                  Sign out everywhere
                </Button>
                <Button
                  block
                  icon={managing.isAdmin ? ShieldOff : ShieldCheck}
                  disabled={busy}
                  onClick={() => patch(managing, { isAdmin: !managing.isAdmin }, managing.isAdmin ? `${managing.name} is no longer an admin` : `${managing.name} is now an admin`)}
                >
                  {managing.isAdmin ? "Remove admin access" : "Make admin"}
                </Button>
                <Button
                  block
                  variant={managing.active ? "danger" : "secondary"}
                  icon={managing.active ? UserX : UserCheck}
                  disabled={busy}
                  onClick={() => patch(managing, { active: !managing.active }, managing.active ? `${managing.name} can’t sign in now` : `${managing.name} can sign in again`)}
                >
                  {managing.active ? "Turn off account" : "Turn account back on"}
                </Button>
                {managing.active && <p className={s.actionHint}>Their posts stay. They can’t sign in until you turn the account back on.</p>}
              </>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}

function CopyBox({ value, label, link }: { value: string; label: string; link?: boolean }) {
  const toast = useToast();
  return (
    <div className={s.copyBox}>
      <code className={cx(s.code, link ? s.link : "num")} aria-label={label}>
        {value}
      </code>
      <IconButton
        icon={Copy}
        label={`Copy ${label.toLowerCase()}`}
        onClick={() =>
          navigator.clipboard
            .writeText(value)
            .then(() => toast("Copied"))
            .catch(() => toast("Couldn’t copy. Select it and copy by hand."))
        }
      />
    </div>
  );
}

/* ---------- Invites ---------- */

function Invites({ invites, reload }: { invites: Invite[]; reload: () => void }) {
  const toast = useToast();
  const [label, setLabel] = useState("");
  const [uses, setUses] = useState("1");
  const [days, setDays] = useState("14");
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = () => {
    setBusy(true);
    api
      .post<{ code: string }>("/admin/invites", {
        label: label.trim(),
        maxUses: uses ? Number(uses) : null,
        expiresInDays: days ? Number(days) : null,
      })
      .then((r) => {
        setCreated(r.code);
        setLabel("");
        reload();
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  const revoke = (i: Invite) =>
    api
      .delete(`/admin/invites/${i.id}`)
      .then(() => {
        toast("Invite revoked");
        reload();
      })
      .catch((err) => toast(errorMessage(err)));

  return (
    <div className={s.stack}>
      <section className={s.card} aria-labelledby="new-invite">
        <h2 id="new-invite" className={s.cardTitle}>
          New invite
        </h2>
        <div className={s.formGrid}>
          <Field label="Who it’s for (optional)" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Aunt Rosa" maxLength={80} />
          <Select
            label="Uses"
            value={uses}
            onChange={(e) => setUses(e.target.value)}
            options={[
              { value: "1", label: "One person" },
              { value: "5", label: "Up to 5 people" },
              { value: "", label: "No limit" },
            ]}
          />
          <Select
            label="Expires"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            options={[
              { value: "1", label: "In 1 day" },
              { value: "7", label: "In a week" },
              { value: "14", label: "In 2 weeks" },
              { value: "30", label: "In 30 days" },
              { value: "", label: "Never" },
            ]}
          />
        </div>
        <Button variant="primary" icon={Ticket} onClick={create} disabled={busy}>
          {busy ? "Creating…" : "Create invite"}
        </Button>
        {created && (
          <div className={s.created} role="status">
            <p>
              Send this link. It opens sign-up with the code filled in. Copy it now, because it’s only shown once.
            </p>
            <CopyBox value={inviteLink(created)} label="Invite link" link />
            <p>Or send just the code:</p>
            <CopyBox value={created} label="Invite code" />
          </div>
        )}
      </section>

      <ul className={s.list} aria-label="Invite codes">
        {invites.length === 0 && <li className={s.rowMeta}>No invites yet.</li>}
        {invites.map((i) => (
          <li key={i.id} className={cx(s.row, !i.usable && s.inactive)}>
            <Ticket size={20} aria-hidden className={s.rowIcon} />
            <div className={s.rowText}>
              <p className={s.rowTitle}>
                <span className="num">••••-••••-{i.hint}</span> {i.label && <span className={s.rowMeta}>· {i.label}</span>}
              </p>
              <p className={s.rowMeta}>
                {i.revoked ? "Revoked" : !i.usable ? "Used up or expired" : "Active"} · used <span className="num">{i.uses}</span>
                {i.maxUses ? ` of ${i.maxUses}` : ""}
                {i.expiresAt ? ` · ${new Date(i.expiresAt) > new Date() ? "expires" : "expired"} ${new Date(i.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}
              </p>
            </div>
            {i.usable && <IconButton icon={Trash2} label="Revoke invite" onClick={() => revoke(i)} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Library ---------- */

type LibTab = "exercises" | "stretches" | "foods";

const LIB_PAGE = 50;
type LibItem = { kind: "exercises"; item: Exercise } | { kind: "stretches"; item: Stretch } | { kind: "foods"; item: FoodItem };

function Library() {
  const { refresh, state } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState<LibTab>("exercises");
  const [editing, setEditing] = useState<LibItem | { kind: LibTab; item: null } | null>(null);
  const [q, setQ] = useState("");
  const [onlyCustom, setOnlyCustom] = useState(false);
  const [limit, setLimit] = useState(LIB_PAGE);
  // The registry arrays refill on every library push; libraryVersion re-renders this list.
  void state.libraryVersion;

  const run = (p: Promise<unknown>, message: string) =>
    p
      .then(() => {
        toast(message);
        return refresh();
      })
      .catch((err) => toast(errorMessage(err)));

  const found = {
    exercises: findExercises(EXERCISES.filter((e) => !onlyCustom || e.custom), q),
    stretches: findStretches(STRETCHES.filter((x) => !onlyCustom || x.custom), q),
    foods: findFoods(COMMON_FOODS, q),
  };
  const exercises = found.exercises.items;
  const stretches = found.stretches.items;
  const foods = found.foods.items;
  const total = tab === "exercises" ? exercises.length : tab === "stretches" ? stretches.length : foods.length;
  const switchTab = (next: LibTab) => {
    setTab(next);
    setLimit(LIB_PAGE);
    setOnlyCustom(false);
  };

  return (
    <div className={s.stack}>
      <div className={s.libBar}>
        <Segmented<LibTab>
          label="Library section"
          size="md"
          value={tab}
          onChange={switchTab}
          options={[
            { value: "exercises", label: "Exercises" },
            { value: "stretches", label: "Stretches" },
            { value: "foods", label: "Foods" },
          ]}
        />
        <Button icon={Plus} onClick={() => setEditing({ kind: tab, item: null })}>
          Add
        </Button>
      </div>
      <Field
        label="Filter"
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setLimit(LIB_PAGE);
        }}
        placeholder={`Search ${tab}…`}
      />
      {tab !== "foods" && (
        <Toggle checked={onlyCustom} onChange={(v) => { setOnlyCustom(v); setLimit(LIB_PAGE); }} label="Only ones members added" description="Review them, then make the good ones defaults." />
      )}
      <p className={s.rowMeta} aria-live="polite">
        {found[tab].closest ? `Nothing called “${q.trim()}”. Closest names:` : `${fmt(total)} ${tab} · tap one to edit it`}
      </p>
      {tab === "exercises" && (
        <ul className={s.list}>
          {exercises.slice(0, limit).map((e) => (
            <LibRow
              key={e.id}
              title={e.name}
              tag={<MadeBy item={e} />}
              meta={`${e.primary.map((m) => MUSCLES[m]?.label ?? m).join(", ")} · ${EQUIPMENT[e.equipment] ?? e.equipment}${e.custom ? "" : e.common ? " · everyday list" : ""}`}
              archived={e.archived}
              onEdit={() => setEditing({ kind: "exercises", item: e })}
              onArchive={() => run(api.patch(`/admin/exercises/${e.id}`, { archived: !e.archived }), e.archived ? "Exercise restored" : "Exercise hidden from the picker")}
              extra={e.custom && !e.archived ? <IconButton icon={Star} label={`Make ${e.name} a default exercise`} onClick={() => run(api.post(`/admin/exercises/${e.id}/promote`), `${e.name} is now a default`)} /> : null}
            />
          ))}
        </ul>
      )}
      {tab === "stretches" && (
        <ul className={s.list}>
          {stretches.slice(0, limit).map((x) => (
            <LibRow
              key={x.id}
              title={x.name}
              tag={<MadeBy item={x} />}
              meta={`${x.areas.map((a) => MUSCLES[a]?.label ?? a).join(", ")} · ${x.holdSec}s${x.perSide ? " each side" : ""}`}
              archived={x.archived}
              onEdit={() => setEditing({ kind: "stretches", item: x })}
              onArchive={() => run(api.patch(`/admin/stretches/${x.id}`, { archived: !x.archived }), x.archived ? "Stretch restored" : "Stretch hidden")}
            />
          ))}
        </ul>
      )}
      {tab === "foods" && (
        <ul className={s.list}>
          {foods.slice(0, limit).map((f) => (
            <LibRow
              key={f.id}
              title={f.name}
              meta={`${fmt(f.calories)} cal${f.amount ? ` · ${f.amount}` : ""}${f.category ? ` · ${FOOD_CATEGORIES.find((c) => c.id === f.category)?.label ?? f.category}` : ""}`}
              onEdit={() => setEditing({ kind: "foods", item: f })}
              onArchive={() => run(api.delete(`/admin/foods/${f.dbId ?? f.id.replace(/^f-/, "")}`), "Food removed")}
              archiveLabel="Remove"
            />
          ))}
        </ul>
      )}
      {total > limit && (
        <Button variant="ghost" block onClick={() => setLimit((l) => l + LIB_PAGE * 2)}>
          Show more ({fmt(total - limit)} left)
        </Button>
      )}
      {editing && <LibraryItemSheet target={editing} onClose={() => setEditing(null)} onSaved={(m) => run(Promise.resolve(), m)} />}
    </div>
  );
}

function LibRow({
  title,
  tag,
  meta,
  archived,
  onArchive,
  onEdit,
  extra,
  archiveLabel,
}: {
  title: string;
  tag?: ReactNode;
  meta: string;
  archived?: boolean;
  onArchive: () => void;
  onEdit: () => void;
  extra?: ReactNode;
  archiveLabel?: string;
}) {
  return (
    <li className={cx(s.row, archived && s.inactive)}>
      <button type="button" className={s.rowButton} onClick={onEdit} aria-label={`Edit ${title}`}>
        <span className={s.rowTitle}>
          {title} {tag} {archived && <span className={cx(s.tag, s.tagOff)}>Hidden</span>}
        </span>
        <span className={s.rowMeta}>{meta}</span>
      </button>
      <div className={s.rowActions}>
        {extra}
        <IconButton icon={archived ? ArchiveRestore : archiveLabel ? Trash2 : Archive} label={archived ? `Restore ${title}` : `${archiveLabel ?? "Hide"} ${title}`} onClick={onArchive} />
      </div>
    </li>
  );
}

function LibraryItemSheet({ target, onClose, onSaved }: { target: LibItem | { kind: LibTab; item: null }; onClose: () => void; onSaved: (message: string) => void }) {
  const toast = useToast();
  const kind = target.kind;
  const ex = kind === "exercises" ? (target.item as Exercise | null) : null;
  const st = kind === "stretches" ? (target.item as Stretch | null) : null;
  const food = kind === "foods" ? (target.item as FoodItem | null) : null;
  const isNew = target.item === null;
  const [name, setName] = useState(target.item?.name ?? "");
  const [primary, setPrimary] = useState<Muscle[]>(ex?.primary ?? st?.areas ?? []);
  const [secondary, setSecondary] = useState<Muscle[]>(ex?.secondary ?? []);
  const [equipment, setEquipment] = useState<Equipment>(ex?.equipment ?? "barbell");
  const [category, setCategory] = useState<ExerciseCategory>(ex?.category ?? "strength");
  const [metric, setMetric] = useState<TrackingMetric>(ex?.metric ?? "weight-reps");
  const [hold, setHold] = useState(String(st?.holdSec ?? 30));
  const [perSide, setPerSide] = useState(st?.perSide ?? false);
  const [calories, setCalories] = useState(food ? String(food.calories) : "");
  const [amount, setAmount] = useState(food?.amount ?? "");
  const [shelf, setShelf] = useState(food?.category ?? "");
  const [aliases, setAliases] = useState<string[]>((ex ?? st)?.aliases ?? []);
  const [grams, setGrams] = useState<Pick<FoodItem, "protein" | "carbs" | "fat">>({ protein: food?.protein ?? null, carbs: food?.carbs ?? null, fat: food?.fat ?? null });
  const [busy, setBusy] = useState(false);

  const save = () => {
    if (name.trim().length < 2) return toast("Give it a name");
    if (kind === "exercises" && primary.length === 0) return toast("Pick at least one main muscle");
    if (kind === "stretches" && primary.length === 0) return toast("Pick at least one area");
    setBusy(true);
    const exerciseBody = { name: name.trim(), aliases, primary, secondary, equipment, category, metric };
    const stretchBody = { name: name.trim(), aliases, areas: primary, holdSec: Math.min(600, Math.max(5, Number(hold) || 30)), perSide };
    const foodBody = { name: name.trim(), calories: Math.min(10000, Number(calories) || 0), amount: amount.trim(), category: shelf, ...grams };
    const req =
      kind === "exercises"
        ? isNew
          ? api.post("/admin/exercises", exerciseBody)
          : api.patch(`/admin/exercises/${ex!.id}`, exerciseBody)
        : kind === "stretches"
          ? isNew
            ? api.post("/admin/stretches", stretchBody)
            : api.patch(`/admin/stretches/${st!.id}`, stretchBody)
          : isNew
            ? api.post("/admin/foods", foodBody)
            : api.put(`/admin/foods/${food!.dbId ?? food!.id.replace(/^f-/, "")}`, foodBody);
    req
      .then(() => {
        onSaved(isNew ? `${name.trim()} added to the library` : `${name.trim()} updated`);
        onClose();
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  const noun = kind === "exercises" ? "exercise" : kind === "stretches" ? "stretch" : "food";
  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? `Add a ${noun}` : `Edit ${noun}`}
      size={kind === "foods" ? "auto" : "tall"}
      footer={
        <Button variant="primary" size="lg" block onClick={save} disabled={busy}>
          {busy ? "Saving…" : isNew ? "Add to library" : "Save changes"}
        </Button>
      }
    >
      <div className={s.sheetBody}>
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        {kind !== "foods" && <AliasField value={aliases} onChange={setAliases} placeholder={kind === "exercises" ? "e.g. RDL, stiff-leg deadlift" : "e.g. Side lean"} />}
        {kind === "exercises" && (
          <>
            <WorkPicker
              primary={primary}
              secondary={secondary}
              onChange={(main, helps) => {
                setPrimary(main);
                setSecondary(helps);
              }}
            />
            <Select label="Equipment" value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment)} options={(Object.keys(EQUIPMENT) as Equipment[]).map((k) => ({ value: k, label: EQUIPMENT[k] }))} />
            <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value as ExerciseCategory)} options={(Object.keys(CATEGORIES) as ExerciseCategory[]).map((k) => ({ value: k, label: CATEGORIES[k] }))} />
            <Select label="Track it by" value={metric} onChange={(e) => setMetric(e.target.value as TrackingMetric)} options={(Object.keys(METRIC_LABELS) as TrackingMetric[]).map((k) => ({ value: k, label: METRIC_LABELS[k] }))} />
          </>
        )}
        {kind === "stretches" && (
          <>
            <StretchPicker areas={primary} onChange={setPrimary} />
            <Field label="Default hold" suffix="sec" inputMode="numeric" value={hold} onChange={(e) => setHold(e.target.value.replace(/\D/g, ""))} />
            <Toggle checked={perSide} onChange={setPerSide} label="Done on each side" />
          </>
        )}
        {kind === "foods" && (
          <>
            <Field label="Calories" suffix="cal" inputMode="numeric" value={calories} onChange={(e) => setCalories(e.target.value.replace(/\D/g, ""))} />
            <Field label="Amount (optional)" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 1 cup, 2 slices" maxLength={40} />
            <MacroFields value={grams} name={name || "Food"} onChange={(patch) => setGrams((g) => ({ ...g, ...patch }))} />
            <Select label="Shelf" value={shelf} onChange={(e) => setShelf(e.target.value)} options={[{ value: "", label: "None" }, ...FOOD_CATEGORIES.map((c) => ({ value: c.id, label: c.label }))]} />
          </>
        )}
      </div>
    </Sheet>
  );
}

/* ---------- Backups ---------- */

function Backups({ backups, reload }: { backups: Overview["backups"]; reload: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    api
      .post<{ name: string; uploaded: boolean }>("/admin/backups")
      .then((r) => {
        toast(r.uploaded ? "Backup saved and copied to the bucket" : "Backup saved on the server");
        reload();
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };
  return (
    <div className={s.stack}>
      <section className={s.card} aria-labelledby="backup-now">
        <h2 id="backup-now" className={s.cardTitle}>
          Back up now
        </h2>
        <p className={s.rowMeta}>
          A compressed copy of every account, post, message and setting. Automatic backups run daily from the server’s scheduler (<code>flask backup</code>). Restore with <code>flask restore</code> into an empty database.
        </p>
        <Button icon={DatabaseBackup} variant="primary" onClick={run} disabled={busy}>
          {busy ? "Backing up…" : "Run a backup"}
        </Button>
      </section>
      <ul className={s.list} aria-label="Recent backups">
        {backups.length === 0 && <li className={s.rowMeta}>No backups yet.</li>}
        {backups.map((b) => (
          <li key={b.name} className={s.row}>
            <DatabaseBackup size={20} aria-hidden className={s.rowIcon} />
            <div className={s.rowText}>
              <p className={cx(s.rowTitle, "num")}>{b.name}</p>
              <p className={s.rowMeta}>
                <span className="num">{fmt(b.bytes / 1024, 1)}</span> KB
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
