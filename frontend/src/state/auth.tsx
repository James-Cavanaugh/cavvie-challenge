import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Me } from "../data/types";
import { PREVIEW, leavePreview } from "../preview/mode";
import { api, setCsrfToken, setUnauthorizedHandler } from "../lib/api";

interface SessionResponse {
  user: Me | null;
  csrfToken: string;
}

export interface SignupInput {
  username: string;
  displayName: string;
  password: string;
  passwordConfirm: string;
  inviteCode: string;
  phone: string;
}

interface Auth {
  status: "loading" | "signedOut" | "signedIn";
  user: Me | null;
  login: (username: string, password: string, remember: boolean) => Promise<void>;
  signup: (input: SignupInput) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string, newPasswordConfirm: string) => Promise<void>;
  setUser: (user: Me) => void;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [status, setStatus] = useState<Auth["status"]>("loading");

  const apply = useCallback((res: SessionResponse) => {
    setCsrfToken(res.csrfToken);
    setUser(res.user);
    setStatus(res.user ? "signedIn" : "signedOut");
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .get<SessionResponse>("/auth/session")
        .then((res) => alive && apply(res))
        .catch(() => {
          // Server unreachable: retry quietly so a restart doesn't strand the tab.
          if (alive) window.setTimeout(load, 3000);
        });
    load();
    return () => {
      alive = false;
    };
  }, [apply]);

  useEffect(() => {
    // A 401 anywhere means the session ended (signed out elsewhere, password reset).
    setUnauthorizedHandler(() => {
      api.get<SessionResponse>("/auth/session").then(apply).catch(() => undefined);
    });
    return () => setUnauthorizedHandler(null);
  }, [apply]);

  const value = useMemo<Auth>(
    () => ({
      status,
      user,
      login: async (username, password, remember) => apply(await api.post<SessionResponse>("/auth/login", { username, password, remember })),
      signup: async (input) =>
        apply(await api.post<SessionResponse>("/auth/signup", { ...input, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" })),
      logout: async () => (PREVIEW ? leavePreview() : apply(await api.post<SessionResponse>("/auth/logout"))),
      changePassword: async (currentPassword, newPassword, newPasswordConfirm) =>
        apply(await api.post<SessionResponse>("/auth/password", { currentPassword, newPassword, newPasswordConfirm })),
      setUser,
    }),
    [status, user, apply],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
