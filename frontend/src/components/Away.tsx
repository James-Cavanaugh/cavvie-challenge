import { useState } from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { Check, Hand, MessageSquare, Plus } from "lucide-react";
import { Link } from "react-router";
import type { User } from "../data/types";
import { useStore } from "../state/store";
import { errorMessage } from "../lib/api";
import { EASE } from "../motion/tokens";
import { PHONE_ERROR, cleanPhone, showPhone, textLink } from "../lib/phone";
import { useToast } from "./Toast";
import { Avatar, Button, ButtonLink, Field } from "./ui";
import s from "./Away.module.css";

const FEW = 4;
const first = (u: User) => u.name.split(" ")[0];
const and = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * People who haven't checked in for three days or more, with the number to text them at: keeping each
 * other going is what the group is for. No scolding, and no exact count of days, because that would
 * give away rest days someone keeps private.
 */
export function Away({ members }: { members: User[] }) {
  const { me } = useStore();
  const others = members.filter((u) => u.id !== me.id);
  return (
    <AnimatePresence initial={false}>
      {!me.phone && (
        <Fold key="phone">
          <AddPhone />
        </Fold>
      )}
      {others.length < members.length && (
        <Fold key="me">
          <WelcomeBack />
        </Fold>
      )}
      {others.length > 0 && (
        <Fold key="others">
          <SayHi people={others} />
        </Fold>
      )}
    </AnimatePresence>
  );
}

function Fold({ children }: { children: React.ReactNode }) {
  return (
    <m.div exit={{ opacity: 0, height: 0, overflow: "hidden" }} transition={{ duration: 0.24, ease: EASE }}>
      {children}
    </m.div>
  );
}

/** For accounts from before sign-up asked for a number. Stays until there is one. */
function AddPhone() {
  const { updateMe } = useStore();
  const toast = useToast();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  return (
    <section className={s.card} aria-labelledby="add-phone">
      <h2 id="add-phone" className={s.title}>
        Add your phone number
      </h2>
      <p className={s.note}>If you go quiet for 3 days, the group gets a nudge to text you. Everyone here can see it.</p>
      <form
        className={s.phoneForm}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const number = cleanPhone(phone);
          if (!number) return setError(PHONE_ERROR);
          setBusy(true);
          updateMe({ phone: number })
            .then(() => toast("Phone number saved"))
            .catch((err) => setError(errorMessage(err)))
            .finally(() => setBusy(false));
        }}
      >
        <Field
          label="Phone number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={32}
          placeholder="(555) 555-0123"
          value={phone}
          error={error}
          onChange={(e) => {
            setPhone(e.target.value);
            setError(undefined);
          }}
        />
        <Button variant="primary" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save number"}
        </Button>
      </form>
    </section>
  );
}

function WelcomeBack() {
  const { me, state, userById } = useStore();
  const wavers = (state.members[me.id]?.waves ?? []).map(userById);
  return (
    <section className={s.card} aria-labelledby="away-me">
      <h2 id="away-me" className={s.title}>
        Good to see you
      </h2>
      <p className={s.note}>You haven’t checked in for 3 days, so the group may text you. A walk, a stretch or one meal is enough to start again.</p>
      {wavers.length > 0 && (
        <p className={s.wavers}>
          <span className={s.stack} aria-hidden>
            {wavers.slice(0, 5).map((u) => (
              <Avatar key={u.id} user={u} size={32} />
            ))}
          </span>
          <span>
            <strong>{and(wavers.map(first))}</strong> waved at you 👋
          </span>
        </p>
      )}
      <div>
        <ButtonLink to="/log" icon={Plus} variant="primary">
          Log something small
        </ButtonLink>
      </div>
    </section>
  );
}

function SayHi({ people }: { people: User[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? people : people.slice(0, FEW);
  return (
    <section className={s.card} aria-labelledby="away-others">
      <h2 id="away-others" className={s.title}>
        {people.length <= 2 ? `Check on ${and(people.map(first))}` : "Check on each other"}
      </h2>
      <ul className={s.people}>
        {shown.map((u) => (
          <Person key={u.id} user={u} />
        ))}
      </ul>
      {shown.length < people.length && (
        <div>
          <Button size="sm" onClick={() => setAll(true)}>
            Show {people.length - shown.length} more
          </Button>
        </div>
      )}
    </section>
  );
}

function Person({ user }: { user: User }) {
  const { me, state, userById, wave } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const waves = state.members[user.id]?.waves ?? [];
  const waved = waves.includes(me.id);
  const names = [...(waved ? ["You"] : []), ...waves.filter((id) => id !== me.id).map((id) => first(userById(id)))];
  const sms = user.phone ? textLink(user.phone, `Hey ${first(user)}, you haven’t checked in for a few days. How’s it going?`) : undefined;
  const send = () => {
    setBusy(true);
    wave(user)
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };
  return (
    <li className={s.person}>
      <Avatar user={user} size={44} />
      <span className={s.who}>
        <Link to={`/u/${user.handle}`} className={s.name}>
          {user.name}
        </Link>
        <span className={s.meta}>
          {first(user)} hasn’t checked in for 3 days.
          {user.phone ? (
            <>
              {" "}
              Text them at{" "}
              <a className={s.phone} href={sms}>
                {showPhone(user.phone)}
              </a>
              .
            </>
          ) : (
            " Give them a wave."
          )}
        </span>
        {names.length > 0 && <span className={s.meta}>{names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : and(names)} waved</span>}
      </span>
      <Button size="sm" variant={waved || sms ? "secondary" : "primary"} icon={waved ? Check : Hand} disabled={busy || waved} aria-label={waved ? `You waved at ${user.name}` : `Wave at ${user.name}`} onClick={send}>
        {waved ? "Waved" : "Wave"}
      </Button>
      {sms && (
        <a className={s.text} href={sms} aria-label={`Text ${user.name}`}>
          <MessageSquare size={18} strokeWidth={2.25} aria-hidden /> Text
        </a>
      )}
    </li>
  );
}
