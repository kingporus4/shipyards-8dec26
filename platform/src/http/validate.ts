import { z } from 'zod';
import { errors } from './errors.ts';

export const uuidSchema = z.string().uuid('Must be a valid UUID.');

/** Strict object: unknown keys are rejected at every API boundary. */
export function strictObject<T extends z.ZodRawShape>(shape: T) {
  return z.object(shape).strict();
}

export function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m?.[1]?.trim() || null;
}

export function limitQuery(raw: unknown, fallback = 50, max = 100): number {
  const n = typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(n, max);
}

export function parseIfMatch(header: string | undefined): number | null {
  if (!header) return null;
  const cleaned = header.trim().replace(/^W\//i, '').replace(/^"|"$/g, '').replace(/^v/i, '');
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** For mutations that always rewrite the object: If-Match (or expectedVersion in the body) is mandatory. */
export function requireVersion(header: string | undefined): number {
  const v = parseIfMatch(header);
  if (v === null) {
    throw errors.unprocessable(
      'precondition_required',
      'This request requires an If-Match header carrying the current version (e.g. If-Match: "v3").'
    );
  }
  return v;
}

export const etag = (version: number) => `"v${version}"`;
