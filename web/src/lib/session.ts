const LEGACY_STORAGE_KEY = 'shipyards.session.v1';
export const CSRF_COOKIE_NAME = 'sy_csrf';

/**
 * Remove any pre-D16 bearer token left in localStorage by older console builds.
 * Session tokens are never stored in browser storage; the server manages the
 * HttpOnly `sy_session` cookie.
 */
export function clearLegacyStoredSession(): void {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Storage may be unavailable (private mode, blocked cookies).
  }
}

/**
 * Read the JS-readable, session-bound CSRF cookie set alongside `sy_session`.
 * Returns null when signed out or when the cookie is not present.
 */
export function getCsrfToken(): string | null {
  try {
    const raw = document.cookie;
    if (!raw) return null;
    for (const part of raw.split(';')) {
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      const name = part.slice(0, eq).trim();
      if (name !== CSRF_COOKIE_NAME) continue;
      const val = part.slice(eq + 1).trim();
      return val ? decodeURIComponent(val) : null;
    }
    return null;
  } catch {
    return null;
  }
}
