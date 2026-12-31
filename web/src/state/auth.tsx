import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError, setForbiddenHandler, setUnauthorizedHandler, toApiError } from '../lib/api.ts';
import { clearLegacyStoredSession } from '../lib/session.ts';
import type { MeResponse, MyOrganization, User } from '../lib/types.ts';

/**
 * In-memory representation of the signed-in session. No bearer token is kept in
 * JS state or browser storage; authentication is carried by the server's
 * HttpOnly `sy_session` cookie.
 */
export interface ActiveSession {
  user: User;
  activeOrgId: string | null;
}

interface AuthValue {
  session: ActiveSession | null;
  me: MeResponse | null;
  meLoading: boolean;
  meError: ApiError | null;
  activeOrg: MyOrganization | null;
  setActiveOrg(orgId: string): void;
  signIn(email: string, password: string): Promise<MeResponse>;
  register(name: string, email: string, password: string): Promise<MeResponse>;
  signOut(): Promise<void>;
  refreshMe(): Promise<MeResponse | null>;
}

const AuthContext = createContext<AuthValue | null>(null);

function reconcileOrgId(prevOrgId: string | null, orgs: MyOrganization[]): string | null {
  const stillValid = prevOrgId !== null && orgs.some((o) => o.id === prevOrgId);
  return stillValid ? prevOrgId : (orgs[0]?.id ?? null);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [meLoading, setMeLoading] = useState<boolean>(true);
  const [meError, setMeError] = useState<ApiError | null>(null);

  const forbiddenRefreshRef = useRef<boolean>(false);

  // Any 401 outside login/register and the boot /me probe means the session is gone.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setMe(null);
      setActiveOrgId(null);
      setMeError(null);
      setMeLoading(false);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // Any 403 may mean our role changed on the server — silently reconcile /me so RoleChip stays accurate.
  useEffect(() => {
    setForbiddenHandler(() => {
      if (forbiddenRefreshRef.current) return;
      forbiddenRefreshRef.current = true;
      api
        .me({ skipAuthHandler: true })
        .then((res) => {
          setMe(res);
          setActiveOrgId((prev) => reconcileOrgId(prev, res.organizations));
        })
        .catch(() => {
          // Keep the original 403 surface intact if the background refresh fails.
        })
        .finally(() => {
          forbiddenRefreshRef.current = false;
        });
    });
    return () => setForbiddenHandler(null);
  }, []);

  // Remove any legacy bearer token left in localStorage and probe the cookie session on boot.
  useEffect(() => {
    clearLegacyStoredSession();
    let cancelled = false;
    setMeLoading(true);
    api
      .me({ skipAuthHandler: true })
      .then((res) => {
        if (cancelled) return;
        setMe(res);
        setActiveOrgId((prev) => reconcileOrgId(prev, res.organizations));
        setMeError(null);
        setMeLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const apiErr = toApiError(err);
        if (apiErr.status === 401) {
          setMe(null);
          setActiveOrgId(null);
          setMeError(null);
          setMeLoading(false);
          return;
        }
        // Network or server error — keep loading state honest and let the user retry.
        setMeError(apiErr);
        setMeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const adopt = useCallback(async (): Promise<MeResponse> => {
    const res = await api.me();
    setMe(res);
    setActiveOrgId((prev) => reconcileOrgId(prev, res.organizations));
    setMeError(null);
    setMeLoading(false);
    return res;
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      await api.login({ email, password });
      return adopt();
    },
    [adopt]
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      await api.register({ name, email, password });
      return adopt();
    },
    [adopt]
  );

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // The session may already be revoked or the server unreachable — local sign-out still wins.
    }
    setMe(null);
    setActiveOrgId(null);
    setMeError(null);
    setMeLoading(false);
  }, []);

  const refreshMe = useCallback(async (): Promise<MeResponse | null> => {
    try {
      const res = await api.me();
      setMe(res);
      setActiveOrgId((prev) => reconcileOrgId(prev, res.organizations));
      setMeError(null);
      setMeLoading(false);
      return res;
    } catch (err) {
      const apiErr = toApiError(err);
      if (apiErr.status !== 401) {
        setMeError(apiErr);
      }
      setMeLoading(false);
      throw apiErr;
    }
  }, []);

  const setActiveOrg = useCallback((orgId: string) => {
    setActiveOrgId((prev) => (prev === orgId ? prev : orgId));
  }, []);

  const session = useMemo<ActiveSession | null>(() => {
    if (!me) return null;
    return { user: me.user, activeOrgId };
  }, [me, activeOrgId]);

  const activeOrg = useMemo<MyOrganization | null>(() => {
    if (!me) return null;
    return me.organizations.find((o) => o.id === activeOrgId) ?? me.organizations[0] ?? null;
  }, [me, activeOrgId]);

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
