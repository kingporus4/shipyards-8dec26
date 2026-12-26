import type { User } from './types.ts';

const STORAGE_KEY = 'shipyards.session.v1';

export interface StoredSession {
  token: string;
  user: User;
  expiresAt: string;
  activeOrgId: string | null;
}

export function loadSession(now: number = Date.now()): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.token !== 'string' || parsed.token.length < 16) return null;
    const user = parsed.user as Partial<User> | undefined;
    if (!user || typeof user.id !== 'string' || typeof user.email !== 'string' || typeof user.name !== 'string') {
      return null;
    }
    const expiresAt = typeof parsed.expiresAt === 'string' ? parsed.expiresAt : '';
    if (expiresAt && Date.parse(expiresAt) < now) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return {
      token: parsed.token,
      user: { id: user.id, email: user.email, name: user.name },
      expiresAt,
      activeOrgId: typeof parsed.activeOrgId === 'string' ? parsed.activeOrgId : null,
    };
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage may be unavailable (private mode, quota) — the in-memory session still works.
  }
}

export function clearSession(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
