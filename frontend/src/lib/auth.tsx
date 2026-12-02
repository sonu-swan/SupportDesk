"use client";
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, getToken, setToken } from "./api";
import { Me } from "./types";

interface AuthResp {
  access_token: string;
  user: Me["user"];
  team: Me["team"];
}
interface Ctx {
  me: Me | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  registerTeam: (v: { team_name: string; name: string; email: string; password: string }) => Promise<void>;
  registerCustomer: (v: {
    team_slug: string;
    name: string;
    email: string;
    password: string;
  }) => Promise<void>;
  logout: () => void;
}
const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    api<Me>("/auth/me")
      .then(setMe)
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
    const id = setInterval(
      () => {
        if (getToken()) api("/auth/me").catch(() => undefined);
      },
      4 * 60 * 1000
    );
    return () => clearInterval(id);
  }, []);
  const accept = (r: AuthResp) => {
    setToken(r.access_token);
    setMe({ user: r.user, team: r.team });
  };
  const login = useCallback(
    async (email: string, password: string) =>
      accept(await api<AuthResp>("/auth/login", { body: { email, password }, auth: false })),
    []
  );
  const registerTeam = useCallback(
    async (v: Parameters<Ctx["registerTeam"]>[0]) =>
      accept(await api<AuthResp>("/auth/register-team", { body: v, auth: false })),
    []
  );
  const registerCustomer = useCallback(
    async (v: Parameters<Ctx["registerCustomer"]>[0]) =>
      accept(await api<AuthResp>("/auth/register", { body: v, auth: false })),
    []
  );
  const logout = useCallback(() => {
    setToken(null);
    setMe(null);
    window.location.href = "/login";
  }, []);
  return (
    <AuthCtx.Provider value={{ me, loading, login, registerTeam, registerCustomer, logout }}>
      {children}
    </AuthCtx.Provider>
  );
}
export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error("useAuth must be used inside AuthProvider");
  return c;
}
