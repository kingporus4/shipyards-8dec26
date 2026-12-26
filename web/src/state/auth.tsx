import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError, errorMessage, setUnauthorizedHandler } from '../lib/api.ts';
import { clearSession, loadSession, saveSession, type StoredSession } from '../lib/session.ts';
import type { AuthResponse, MeResponse, MyOrganization } from '../lib/types.ts';

interface AuthValue {
  session: StoredSession | null;
  me: MeResponse | null;
  meLoading: boolean;
  meError: string | null;
  activeOrg: MyOrganization | null;
  setActiveOrg(orgId: string): void;
  signIn(email: string, password: string): Promise<MeResponse>;
  register(name: string, email: string, password: string): Promise<MeResponse>;
  signOut(): Promise<void>;
  refreshMe(): Promise<MeResponse | null>;
}

const AuthContext = createContext<AuthValue | null>(null);

function reconcileOrg(prev: StoredSession, orgs: MyOrganization[]): StoredSession {
  const stillValid = prev.activeOrgId !== null && orgs.some((o) => o.id === prev.activeOrgId);
  const nextOrgId = stillValid ? prev.activeOrgId : (orgs[0]?.id ?? null);
  if (nextOrgId === prev.activeOrgId) return prev;
  return { ...prev, activeOrgId: nextOrgId };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(() => loadSession());
  const [me, setMe] = useState<MeResponse | null>(null);
  const [meLoading, setMeLoading] = useState<boolean>(() => loadSession() !== null);
  const [meError, setMeError] = useState<string | null>(null);

  // Any 401 outside login/register means the session is gone: drop it.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
      setSession(null);
      setMe(null);
      setMeError(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const token = session?.token ?? null;

  useEffect(() => {
    if (!token) {
      setMe(null);
      setMeLoading(false);
      return;
    }
    let cancelled = false;
    setMeLoading(true);
    api
      .me(token)
      .then((res) => {
        if (cancelled) return;
        setMe(res);
        setMeError(null);
        setMeLoading(false);
        setSession((prev) => {
          if (!prev) return prev;
          const next = reconcileOrg(prev, res.organizations);
          if (next !== prev) saveSession(next);
          return next;
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 0)) {
          // 401 is handled by the unauthorized handler; network errors keep the session and show a retry.
          if (err.status === 0) {
            setMeError(errorMessage(err));
            setMeLoading(false);
          }
          return;
        }
        setMeError(errorMessage(err));
        setMeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const adopt = useCallback(async (auth: AuthResponse): Promise<MeResponse> => {
    const res = await api.me(auth.token);
    const stored: StoredSession = {
      token: auth.token,
      user: auth.user,
      expiresAt: auth.expiresAt,
      activeOrgId: res.organizations[0]?.id ?? null,
    };
    saveSession(stored);
    setSession(stored);
    setMe(res);
    setMeError(null);
    return res;
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const auth = await api.login({ email, password });
      return adopt(auth);
    },
    [adopt]
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const auth = await api.register({ name, email, password });
      return adopt(auth);
    },
    [adopt]
  );

  const signOut = useCallback(async () => {
    if (token) {
      try {
        await api.logout(token);
      } catch {
        // The session may already be revoked or the server unreachable — local sign-out still wins.
      }
    }
    clearSession();
    setSession(null);
    setMe(null);
    setMeError(null);
  }, [token]);

  const refreshMe = useCallback(async (): Promise<MeResponse | null> => {
    if (!token) return null;
    try {
      const res = await api.me(token);
      setMe(res);
      setMeError(null);
      setSession((prev) => {
        if (!prev) return prev;
        const next = reconcileOrg(prev, res.organizations);
        if (next !== prev) saveSession(next);
        return next;
      });
      return res;
    } catch (err) {
      // 401 signs the user out via the unauthorized handler; anything else is worth retrying.
      if (!(err instanceof ApiError) || (err.status !== 401 && err.status !== 0)) {
        setMeError(errorMessage(err));
      } else if (err.status === 0) {
        setMeError(errorMessage(err));
      }
      throw err;
    }
  }, [token]);

  const setActiveOrg = useCallback((orgId: string) => {
    setSession((prev) => {
      if (!prev || prev.activeOrgId === orgId) return prev;
      const next = { ...prev, activeOrgId: orgId };
      saveSession(next);
      return next;
    });
  }, []);

  const activeOrg = useMemo<MyOrganization | null>(() => {
    if (!me) return null;
    return me.organizations.find((o) => o.id === session?.activeOrgId) ?? me.organizations[0] ?? null;
  }, [me, session?.activeOrgId]);

  const value = useMemo<AuthValue>(
    () => ({
      session,
      me,
      meLoading,
      meError,
      activeOrg,
      setActiveOrg,
      signIn,
      register,
      signOut,
      refreshMe,
    }),
    [session, me, meLoading, meError, activeOrg, setActiveOrg, signIn, register, signOut, refreshMe]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

export function useToken(): string | null {
  return useAuth().session?.token ?? null;
}
