import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { BrowserRouter, MemoryRouter, Navigate, Route, Routes, useLocation, useNavigationType } from "react-router";
import { StoreProvider, useStore } from "./state/store";
import { AuthProvider, useAuth } from "./state/auth";
import { ChangePasswordScreen, LoginScreen, SignupScreen, SplashScreen } from "./screens/Auth";
import { ToastProvider } from "./components/Toast";
import { AppShell } from "./components/AppShell";
import { TooltipLayer } from "./motion/Tooltip";
import { AmbientLayer } from "./ambient/AmbientLayer";
import { CelebrationLayer } from "./motion/Celebration";
import { codeFromHash } from "./lib/invite";
import { MotionProvider } from "./motion/MotionProvider";
import Feed from "./screens/Feed";

/** Only the feed ships with the first load. The other screens follow once the app is idle, so opening one doesn't wait. */
const later: (() => Promise<unknown>)[] = [];
function screen(load: () => Promise<{ default: ComponentType }>) {
  let ready: ComponentType | null = null;
  const get = () => load().then((module) => ((ready = module.default), module));
  later.push(get);
  const Later = lazy(() => get().catch(freshStart));
  // A lazy component suspends on first use even when its file is here, and React then holds the
  // page back for 300 ms. So a screen that has arrived is rendered directly.
  return function Screen() {
    const [Now] = useState<ComponentType>(() => ready ?? Later);
    return <Now />;
  };
}

/** A screen's file is gone when a new version was deployed under an open tab: load the new version, once. */
function freshStart(err: unknown): Promise<never> {
  const KEY = "cavvie:reloaded-at";
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) throw err;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return Promise.reject(err);
  }
  window.location.reload();
  return new Promise(() => undefined);
}

const PostDetail = screen(() => import("./screens/PostDetail"));
const LogHub = screen(() => import("./screens/LogHub"));
const WorkoutLogger = screen(() => import("./screens/workout/WorkoutLogger"));
const StretchLog = screen(() => import("./screens/log/StretchLog"));
const MealLog = screen(() => import("./screens/log/MealLog"));
const CaloriesLog = screen(() => import("./screens/log/CaloriesLog"));
const Chat = screen(() => import("./screens/Chat"));
const Profile = screen(() => import("./screens/Profile"));
const Notifications = screen(() => import("./screens/Notifications"));
const Search = screen(() => import("./screens/Search"));
const Settings = screen(() => import("./screens/Settings"));
const WeightLog = screen(() => import("./screens/log/WeightLog"));
const Progress = screen(() => import("./screens/Progress"));
const Calendar = screen(() => import("./screens/Calendar"));
const Appearance = screen(() => import("./screens/Appearance"));
const Community = screen(() => import("./screens/Community"));
const Admin = lazy(() => import("./screens/Admin").catch(freshStart)); // admins only: fetched when opened

const Setup = lazy(() => import("./screens/setup/Setup").catch(freshStart));

const ThemeLab = __THEME_LAB__ ? lazy(() => import("./lab/ThemeLab")) : null;

// The hosted preview runs inside a sandboxed frame where URL paths can't change,
// so that build keeps navigation in memory. Local dev and production use real URLs.
const Router = import.meta.env.VITE_ROUTER === "memory" ? MemoryRouter : BrowserRouter;

const TITLES: [RegExp, string][] = [
  [/^\/$/, "Feed"],
  [/^\/post\//, "Post"],
  [/^\/log\/workout/, "Log workout"],
  [/^\/log\/stretch/, "Log stretching"],
  [/^\/log\/weight/, "Log weight"],
  [/^\/log\/meal/, "Log meal"],
  [/^\/log\/calories/, "Daily calories"],
  [/^\/log/, "Log activity"],
  [/^\/progress/, "Progress"],
  [/^\/chat/, "Group chat"],
  [/^\/(me|u\/)/, "Profile"],
  [/^\/community/, "Your group"],
  [/^\/calendar/, "Calendar"],
  [/^\/notifications/, "Notifications"],
  [/^\/search/, "Search"],
  [/^\/settings\/appearance/, "Appearance"],
  [/^\/settings/, "Settings"],
  [/^\/admin/, "Admin"],
];

/** Where each visited entry was scrolled to, so Back returns to the same place. */
const scrolled = new Map<string, number>();

function RouteEffects() {
  const { pathname, key } = useLocation();
  const way = useNavigationType();
  const entry = useRef(key);
  useEffect(() => {
    window.history.scrollRestoration = "manual";
    const save = () => scrolled.set(entry.current, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, []);
  useLayoutEffect(() => {
    entry.current = key;
  }, [key]);
  useLayoutEffect(() => {
    const title = TITLES.find(([re]) => re.test(pathname))?.[1];
    document.title = title ? `${title} · Cavvie Challenge` : "Cavvie Challenge";
    if (!pathname.startsWith("/chat")) window.scrollTo(0, way === "POP" ? (scrolled.get(key) ?? 0) : 0);
    // Only a new page moves the scroll: filters change the entry but not the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  return null;
}

function SignedOut() {
  const [mode, setMode] = useState<"login" | "signup">(() => (window.location.pathname.startsWith("/join") ? "signup" : "login"));
  const [code, setCode] = useState(() => codeFromHash(window.location.hash));
  useEffect(() => {
    // An invite link opened in a tab that is already on /join changes only the "#", without a reload.
    const arrived = () => {
      const next = codeFromHash(window.location.hash);
      if (!next) return;
      setCode(next);
      setMode("signup");
    };
    window.addEventListener("hashchange", arrived);
    return () => window.removeEventListener("hashchange", arrived);
  }, []);
  useEffect(() => {
    document.title = mode === "login" ? "Sign in · Cavvie Challenge" : "Join · Cavvie Challenge";
  }, [mode]);
  return mode === "login" ? <LoginScreen onSignup={() => setMode("signup")} /> : <SignupScreen key={code} code={code} onLogin={() => setMode("login")} />;
}

/** Fetches the remaining screens one at a time, between other work. A failed one is fetched again when opened. */
async function fetchScreens() {
  const idle = () => new Promise<void>((done) => (window.requestIdleCallback ? window.requestIdleCallback(() => done(), { timeout: 4000 }) : window.setTimeout(done, 300)));
  for (const load of later) {
    await idle();
    await load().catch(() => undefined);
  }
}

function Ready({ children }: { children: ReactNode }) {
  const { state } = useStore();
  useEffect(() => {
    if (state.ready) void fetchScreens();
  }, [state.ready]);
  return state.ready ? <>{children}</> : <SplashScreen />;
}

/** The setup questions come before the app: after sign-up, at each visit to the preview, and when asked for in Settings. */
function SetupGate({ children }: { children: ReactNode }) {
  const { me } = useStore();
  const [open, setOpen] = useState(!me.setupDone);
  if (!me.setupDone && !open) setOpen(true);
  if (!open) return children;
  return (
    <Suspense fallback={<SplashScreen />}>
      <Setup onClose={() => setOpen(false)} />
    </Suspense>
  );
}

function Gate() {
  const { status, user } = useAuth();
  if (status === "loading") return <SplashScreen />;
  if (status === "signedOut" || !user) return <SignedOut />;
  if (user.mustChangePassword) return <ChangePasswordScreen forced />;
  return (
    // Keyed by user: signing in as someone else starts from a clean store.
    <StoreProvider key={user.id}>
      <Ready>
        <Router>
          <RouteEffects />
          <SetupGate>
            <Routes>
              <Route element={<AppShell />}>
                <Route index element={<Feed />} />
                <Route path="post/:id" element={<PostDetail />} />
                <Route path="log" element={<LogHub />} />
                <Route path="log/workout" element={<WorkoutLogger />} />
                <Route path="log/stretch" element={<StretchLog />} />
                <Route path="log/weight" element={<WeightLog />} />
                <Route path="log/meal" element={<MealLog />} />
                <Route path="log/calories" element={<CaloriesLog />} />
                <Route path="progress" element={<Progress />} />
                <Route path="community" element={<Community />} />
                <Route path="calendar" element={<Calendar />} />
                <Route path="chat" element={<Chat />} />
                <Route path="me" element={<Profile />} />
                <Route path="u/:handle" element={<Profile />} />
                <Route path="notifications" element={<Notifications />} />
                <Route path="search" element={<Search />} />
                <Route path="settings" element={<Settings />} />
                <Route path="settings/appearance" element={<Appearance />} />
                <Route path="admin" element={<Admin />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </SetupGate>
        </Router>
      </Ready>
    </StoreProvider>
  );
}

export function App() {
  if (ThemeLab && window.location.pathname === "/theme-lab") {
    return (
      <MotionProvider>
        <Suspense fallback={null}>
          <ThemeLab />
        </Suspense>
      </MotionProvider>
    );
  }
  return (
    <MotionProvider>
      <AmbientLayer />
      <AuthProvider>
        <ToastProvider>
          <Gate />
          <CelebrationLayer />
          <TooltipLayer />
        </ToastProvider>
      </AuthProvider>
    </MotionProvider>
  );
}
