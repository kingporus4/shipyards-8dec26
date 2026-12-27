import crypto from 'node:crypto';
import type { Request } from 'express';
import type { CookieSecureMode } from '../config.ts';

export const SESSION_COOKIE_NAME = 'sy_session';
export const CSRF_COOKIE_NAME = 'sy_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

const CSRF_DOMAIN_LABEL = 'shipyards-csrf-v1';

/**
 * Parse a raw Cookie header into a map of cookie name -> value.
 * Malformed pairs or bad percent-encoding are skipped safely without throwing.
 */
export function parseCookies(header: string | undefined): Map<string, string> {
  const out = new Map<string, string>();
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const rawVal = part.slice(eq + 1).trim();
    if (!name || out.has(name)) continue;
    try {
      out.set(name, decodeURIComponent(rawVal));
    } catch {
      out.set(name, rawVal);
    }
  }
  return out;
}

/**
 * Derive a session-bound CSRF token from the raw session token.
 * One-way HMAC-SHA256 ensures the JS-readable CSRF value reveals nothing about
 * the HttpOnly session token and cannot be forged by a sibling subdomain.
 */
export function deriveCsrfToken(sessionToken: string): string {
  return crypto
    .createHmac('sha256', sessionToken)
    .update(CSRF_DOMAIN_LABEL)
    .digest('base64url');
}

export function verifyCsrfToken(sessionToken: string, provided: string | undefined): boolean {
  if (!provided || typeof provided !== 'string') return false;
  const expected = Buffer.from(deriveCsrfToken(sessionToken), 'utf8');
  const actual = Buffer.from(provided.trim(), 'utf8');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Determine whether cookies should carry the Secure flag.
 * - `COOKIE_SECURE=true`  → always Secure
 * - `COOKIE_SECURE=false` → never Secure
 * - `COOKIE_SECURE=auto`  → Secure when served over HTTPS (req.secure or
 *   X-Forwarded-Proto starts with "https"); plain HTTP locally omits Secure.
 */
export function shouldUseSecureCookie(req: Request, mode: CookieSecureMode): boolean {
  if (mode === 'true') return true;
  if (mode === 'false') return false;
  if (req.secure) return true;
  const forwarded = req.header('x-forwarded-proto');
  if (!forwarded) return false;
  const firstProto = forwarded.split(',')[0]?.trim().toLowerCase();
  return firstProto === 'https';
}

function serializeCookie(
  name: string,
  value: string,
  opts: {
    httpOnly: boolean;
    secure: boolean;
    maxAgeSec: number;
    expires: Date;
  }
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(opts.maxAgeSec))}`,
    `Expires=${opts.expires.toUTCString()}`,
  ];
  if (opts.httpOnly) parts.push('HttpOnly');
  if (opts.secure) parts.push('Secure');
  return parts.join('; ');
}

export function buildSessionCookieHeaders(
  req: Request,
  mode: CookieSecureMode,
  sessionToken: string,
  expiresAtIso: string
): string[] {
  const secure = shouldUseSecureCookie(req, mode);
  const expiresMs = Date.parse(expiresAtIso);
  const expires = Number.isFinite(expiresMs) ? new Date(expiresMs) : new Date();
  const maxAgeSec = Math.max(0, Math.floor((expires.getTime() - Date.now()) / 1000));
  const csrfToken = deriveCsrfToken(sessionToken);

  return [
    serializeCookie(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure,
      maxAgeSec,
      expires,
    }),
    serializeCookie(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false,
      secure,
      maxAgeSec,
      expires,
    }),
  ];
}

export function buildClearCookieHeaders(req: Request, mode: CookieSecureMode): string[] {
  const secure = shouldUseSecureCookie(req, mode);
  const epoch = new Date(0);
  return [
    serializeCookie(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      secure,
      maxAgeSec: 0,
      expires: epoch,
    }),
    serializeCookie(CSRF_COOKIE_NAME, '', {
      httpOnly: false,
      secure,
      maxAgeSec: 0,
      expires: epoch,
    }),
  ];
}
