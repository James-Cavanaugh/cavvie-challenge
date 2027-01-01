import { useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff, KeyRound, Play, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { Logo } from "../components/AppShell";
import { Button, Field, IconButton, Toggle } from "../components/ui";
import { PASSWORD_HINT, PASSWORD_MIN, PASSWORD_SHORT } from "../lib/password";
import { PHONE_ERROR, cleanPhone } from "../lib/phone";
import { useAuth } from "../state/auth";
import { ApiError, errorMessage } from "../lib/api";
import { PREVIEW_PATH } from "../preview/mode";
import s from "./Auth.module.css";

function AuthFrame({ title, intro, children, foot, corner }: { title: string; intro: ReactNode; children: ReactNode; foot?: ReactNode; corner?: ReactNode }) {
  return (
    <main className={s.frame}>
      <div className={s.card}>
        <div className={s.top}>
          <Logo />
          {corner}
        </div>
        <div className={s.head}>
          <h1 className={s.title}>{title}</h1>
          <p className={s.intro}>{intro}</p>
        </div>
        {children}
      </div>
      {foot && <div className={s.foot}>{foot}</div>}
    </main>
  );
}

function PasswordField({ label, value, onChange, autoComplete, hint, error }: { label: string; value: string; onChange: (v: string) => void; autoComplete: string; hint?: string; error?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className={s.passwordWrap}>
      <Field
        label={label}
        type={shown ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        spellCheck={false}
        autoCapitalize="none"
        hint={hint}
        error={error}
        maxLength={256}
        required
      />
      <IconButton icon={shown ? EyeOff : Eye} label={shown ? "Hide password" : "Show password"} size={20} className={s.reveal} onClick={() => setShown((v) => !v)} />
    </div>
  );
}

function FormError({ message }: { message: string | null }) {
  return (
    <p className={s.error} role="alert" aria-live="assertive">
      {message}
    </p>
  );
}

export function LoginScreen({ onSignup }: { onSignup: () => void }) {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return setError("Enter your username and password.");
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password, remember);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? "Too many tries. Wait a few minutes, then try again." : errorMessage(err));
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame
      title="Welcome back"
      intro="Sign in to see what everyone logged today."
      corner={
        // A full page load on purpose: the preview starts apart from this session.
        <a href={PREVIEW_PATH} className={s.preview} aria-label="Preview the app with a sample group, no account needed">
          <Play size={16} strokeWidth={2.5} aria-hidden />
          Preview
        </a>
      }
      foot={
        <p>
          Got an invite code?{" "}
          <button type="button" className={s.link} onClick={onSignup}>
            Create your account
          </button>
        </p>
      }
    >
      <form className={s.form} onSubmit={submit} noValidate>
        <Field label="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={64} required />
        <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
        <Toggle checked={remember} onChange={setRemember} label="Keep me signed in" description="On this device, for 60 days." />
        <FormError message={error} />
        <Button type="submit" variant="primary" size="lg" block icon={LogIn} disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
        <p className={s.small}>Forgot your password? Ask an admin in the group to reset it.</p>
      </form>
    </AuthFrame>
  );
}

export function SignupScreen({ code, onLogin }: { /** From an invite link; "" without one. */ code: string; onLogin: () => void }) {
  const { signup } = useAuth();
  const [form, setForm] = useState({ displayName: "", username: "", password: "", passwordConfirm: "", inviteCode: code, phone: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const mismatch = form.passwordConfirm.length > 0 && form.password !== form.passwordConfirm;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const missing: Record<string, string> = {};
    if (!form.inviteCode.trim()) missing.inviteCode = "Paste the code you were sent.";
    if (!form.displayName.trim()) missing.displayName = "What should the group call you?";
    if (!/^[a-z0-9_]{3,24}$/.test(form.username.trim().toLowerCase())) missing.username = "3–24 lowercase letters, numbers or underscores.";
    if (!cleanPhone(form.phone)) missing.phone = PHONE_ERROR;
    if (form.password.length < PASSWORD_MIN) missing.password = PASSWORD_SHORT;
    if (form.password !== form.passwordConfirm) missing.passwordConfirm = "The two passwords don’t match.";
    setFieldErrors(missing);
    if (Object.keys(missing).length) return setError(null);
    setBusy(true);
    setError(null);
    try {
      await signup({ ...form, username: form.username.trim().toLowerCase(), displayName: form.displayName.trim(), inviteCode: form.inviteCode.trim() });
      // New members start on the feed, whatever link brought them here.
      window.history.replaceState(null, "", "/");
    } catch (err) {
      if (err instanceof ApiError && err.fields?.length) {
        const map: Record<string, string> = {};
        for (const f of err.fields) map[f.field.split(".")[0]] = f.message;
        setFieldErrors(map);
      }
      setError(err instanceof ApiError && err.status === 429 ? "Too many sign-ups from here. Try again later." : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame
      title="Join the group"
      intro={code ? "You’re invited. Your code is filled in, so add your details and you’re set." : "Cavvie Challenge is invite-only. Use the code someone in the group sent you."}
      foot={
        <p>
          Already have an account?{" "}
          <button type="button" className={s.link} onClick={onLogin}>
            Sign in
          </button>
        </p>
      }
    >
      <form className={s.form} onSubmit={submit} noValidate>
        <Field
          label="Invite code"
          value={form.inviteCode}
          onChange={(e) => set("inviteCode")(e.target.value.toUpperCase())}
          placeholder="ABCD-EFGH-JKLM"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={32}
          className={s.code}
          error={fieldErrors.inviteCode}
        />
        <Field label="Your name" value={form.displayName} onChange={(e) => set("displayName")(e.target.value)} autoComplete="name" maxLength={60} error={fieldErrors.displayName} placeholder="e.g. Sam Delgado" />
        <Field
          label="Username"
          value={form.username}
          onChange={(e) => set("username")(e.target.value.toLowerCase().replace(/\s/g, ""))}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={24}
          hint="People @mention you with this."
          error={fieldErrors.username}
        />
        <Field
          label="Phone number"
          type="tel"
          inputMode="tel"
          value={form.phone}
          onChange={(e) => set("phone")(e.target.value)}
          autoComplete="tel"
          maxLength={32}
          placeholder="(555) 555-0123"
          hint="Everyone in the group can see it, so they can text you if you go quiet for 3 days."
          error={fieldErrors.phone}
        />
        <PasswordField label="Password" value={form.password} onChange={set("password")} autoComplete="new-password" hint={`${PASSWORD_HINT} A short phrase is easy to remember and hard to guess.`} error={fieldErrors.password} />
        <PasswordField label="Password again" value={form.passwordConfirm} onChange={set("passwordConfirm")} autoComplete="new-password" error={fieldErrors.passwordConfirm ?? (mismatch ? "Doesn’t match yet." : undefined)} />
        <FormError message={error} />
        <Button type="submit" variant="primary" size="lg" block icon={UserPlus} disabled={busy}>
          {busy ? "Creating your account…" : "Create account"}
        </Button>
      </form>
    </AuthFrame>
  );
}

export function ChangePasswordScreen({ forced }: { forced?: boolean }) {
  const { changePassword, logout } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next.length < PASSWORD_MIN) return setError(PASSWORD_SHORT);
    if (next !== confirm) return setError("The two new passwords don’t match.");
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next, confirm);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame
      title={forced ? "Choose a new password" : "Change password"}
      intro={forced ? "An admin reset your password. Pick a new one to keep going." : "This signs you out on your other devices."}
      foot={
        forced && (
          <p>
            <button type="button" className={s.link} onClick={() => logout()}>
              Sign out instead
            </button>
          </p>
        )
      }
    >
      <form className={s.form} onSubmit={submit} noValidate>
        <PasswordField label={forced ? "Temporary password" : "Current password"} value={current} onChange={setCurrent} autoComplete="current-password" />
        <PasswordField label="New password" value={next} onChange={setNext} autoComplete="new-password" hint={PASSWORD_HINT} />
        <PasswordField label="New password again" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        <FormError message={error} />
        <Button type="submit" variant="primary" size="lg" block icon={forced ? ShieldCheck : KeyRound} disabled={busy}>
          {busy ? "Saving…" : "Save new password"}
        </Button>
      </form>
    </AuthFrame>
  );
}

export function SplashScreen() {
  return (
    <main className={s.splash} aria-busy="true" aria-label="Loading">
      <Logo />
    </main>
  );
}
