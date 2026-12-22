"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, apiRequest } from "@/services/api-client";
import type { AuthResponse, AuthSession, MeResponse, RefreshResponse, RegistrationResponse } from "./auth.types";
import type { AuthOrganization } from "./auth.types";

interface RegisterInput { invitationToken: string; firstName: string; lastName?: string; password: string; }
interface LoginInput { email: string; password: string; }
interface AuthContextValue {
  session: AuthSession | null;
  accessToken: string | null;
  isLoading: boolean;
  login(input: LoginInput): Promise<AuthSession>;
  register(input: RegisterInput): Promise<RegistrationResponse>;
  logout(): Promise<void>;
  updateOrganization(organization: AuthOrganization): void;
  reloadSession(): Promise<AuthSession>;
  authorizedRequest<T>(path: string, init?: RequestInit): Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
let sessionRestorePromise: Promise<{ accessToken: string; account: AuthSession }> | null = null;

function restoreSessionOnce() {
  sessionRestorePromise ??= (async () => {
    const refreshed = await apiRequest<RefreshResponse>("/auth/refresh", { method: "POST" });
    const { accessToken, ...account } = refreshed.data;
    return { accessToken, account };
  })().finally(() => { sessionRestorePromise = null; });
  return sessionRestorePromise;
}

export function AuthProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const sessionVersion = useRef(0);
  const [isLoading, setIsLoading] = useState(true);

  const establish = useCallback((response: AuthResponse) => {
    const { accessToken: token, ...account } = response.data;
    tokenRef.current = token;
    setAccessToken(token);
    setSession(account);
    return account;
  }, []);
  const login = useCallback(async (input: LoginInput) => {
    sessionVersion.current++;
    return establish(await apiRequest<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify(input) }));
  }, [establish]);
  const register = useCallback((input: RegisterInput) => apiRequest<RegistrationResponse>("/auth/register", { method: "POST", body: JSON.stringify(input) }), []);
  const logout = useCallback(async () => {
    sessionVersion.current++;
    try { await apiRequest("/auth/logout", { method: "POST" }); }
    finally { tokenRef.current = null; setAccessToken(null); setSession(null); }
  }, []);
  const updateOrganization = useCallback((organization: AuthOrganization) => {
    setSession((current) => current ? { ...current, organization } : current);
  }, []);
  const authorizedRequest = useCallback(async <T,>(path: string, init?: RequestInit) => {
    const token = tokenRef.current;
    if (!token) throw new Error("Authentication is required.");
    const send = (value: string) => {
      const headers = new Headers(init?.headers);
      headers.set("Authorization", `Bearer ${value}`);
      return apiRequest<T>(path, { ...init, headers });
    };
    try { return await send(token); }
    catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401 || error.code !== "UNAUTHENTICATED") throw error;
      const version = sessionVersion.current;
      if (tokenRef.current === token) {
        try {
          const restored = await restoreSessionOnce();
          if (sessionVersion.current !== version) throw new Error("Session changed.");
          tokenRef.current = restored.accessToken;
          setAccessToken(restored.accessToken);
          setSession(restored.account);
        } catch (refreshError) {
          if (sessionVersion.current === version && refreshError instanceof ApiError && refreshError.status === 401) {
            tokenRef.current = null;
            setAccessToken(null);
            setSession(null);
          }
          throw refreshError;
        }
      }
      if (!tokenRef.current || sessionVersion.current !== version) throw new Error("Authentication is required.");
      return send(tokenRef.current);
    }
  }, []);
  const reloadSession = useCallback(async () => {
    const response = await authorizedRequest<MeResponse>("/auth/me");
    setSession(response.data);
    return response.data;
  }, [authorizedRequest]);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const restored = await restoreSessionOnce();
        if (active) { tokenRef.current = restored.accessToken; setAccessToken(restored.accessToken); setSession(restored.account); }
      } catch {
        if (active) { setAccessToken(null); setSession(null); }
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void restore();
    return () => { active = false; };
  }, []);

  const value = useMemo(() => ({ session, accessToken, isLoading, login, register, logout, updateOrganization, reloadSession, authorizedRequest }), [session, accessToken, isLoading, login, register, logout, updateOrganization, reloadSession, authorizedRequest]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
