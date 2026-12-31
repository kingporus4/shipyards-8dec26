import crypto from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type pg from 'pg';
import type { AppDeps } from '../deps.ts';
import { AppError, errors } from './errors.ts';
import { FixedWindowRateLimiter } from './rate-limit.ts';
import {
  CSRF_HEADER_NAME,
  parseCookies,
  SESSION_COOKIE_NAME,
  verifyCsrfToken,
} from './cookies.ts';
import { findSession, type AuthContext } from '../modules/helm/service.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface Ctx {
  req: Request;
  res: Response;
  requestId: string;
  auth: AuthContext | null;
  db: pg.Pool | pg.PoolClient;
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
  ip: string;
}

export interface Result {
  status?: number;
  body?: unknown;
  headers?: Record<string, string | string[]>;
  /** The handler has taken over the response (SSE) and ended it; the pipeline sends nothing more. */
  streamed?: boolean;
}

export type RouteHandler = (ctx: Ctx) => Promise<Result>;

export interface RouteOptions {
  /** Default true. Set false for public endpoints. */
  auth?: boolean;
  /** Default: true for non-GET, false for GET. */
  tx?: boolean;
  /** Honour the Idempotency-Key header. Requires auth + tx. */
  idempotent?: boolean;
  rateLimit?: { bucket: string; limit: number; windowMs?: number; by: 'user' | 'ip' };
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`);
  return `{${entries.join(',')}}`;
}

function hashRequest(method: string, path: string, body: unknown): string {
  return crypto
    .createHash('sha256')
    .update(`${method}\n${path}\n${stableStringify(body ?? null)}`)
    .digest('hex');
}

interface IdempotencyRow {
  request_hash: string;
  status_code: number;
  response_body: unknown;
}

/**
 * Wraps a handler with the platform request pipeline:
 * request id → auth → rate limit → transaction → idempotency → handler → commit.
 * Responses are only sent after the transaction commits, so a failed commit
 * never leaves a success on the wire.
 */
export class Api {
  private limiter = new FixedWindowRateLimiter();

  constructor(private readonly deps: AppDeps) {}

  handle(opts: RouteOptions, fn: RouteHandler): RequestHandler {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const requestId = (req.header('x-request-id') || crypto.randomUUID()).slice(0, 64);
      res.setHeader('x-request-id', requestId);

      let client: pg.PoolClient | null = null;
      let txOpen = false;
      let idemPlaceholder = false;
      let idemKey: string | null = null;
      let idemHash = '';
      let idemUser: string | null = null;
      const fullPath = `${req.baseUrl}${req.path}`;

      try {
        // ---- auth ---------------------------------------------------------
        let auth: AuthContext | null = null;
        let authSource: 'bearer' | 'cookie' | null = null;
        let cookieToken: string | null = null;
        const header = req.header('authorization');
        if (header && /^Bearer\s+/i.test(header)) {
          const token = header.replace(/^Bearer\s+/i, '').trim();
          auth = token ? await findSession(this.deps.pool, token) : null;
          if (!auth) throw errors.unauthenticated('Session is missing, expired or revoked.');
          authSource = 'bearer';
        } else {
          const cookies = parseCookies(req.header('cookie'));
          const candidate = cookies.get(SESSION_COOKIE_NAME)?.trim();
          if (candidate) {
            const found = await findSession(this.deps.pool, candidate);
            if (found) {
              auth = found;
              authSource = 'cookie';
              cookieToken = candidate;
            } else if (opts.auth !== false) {
              throw errors.unauthenticated('Session is missing, expired or revoked.');
            }
          }
        }
        if (opts.auth !== false && !auth) {
          throw errors.unauthenticated();
        }
        // ---- csrf (cookie-authenticated state-changing requests only) -----
        if (
          authSource === 'cookie' &&
          cookieToken &&
          !SAFE_METHODS.has(req.method.toUpperCase())
        ) {
          const csrfHeader = req.header(CSRF_HEADER_NAME);
          if (!verifyCsrfToken(cookieToken, csrfHeader)) {
            throw errors.csrfInvalid();
          }
        }

        // ---- rate limit ---------------------------------------------------
        if (opts.rateLimit) {
          const { bucket, limit, windowMs = 60_000, by } = opts.rateLimit;
          const subject = by === 'ip' ? `ip:${req.ip ?? 'unknown'}` : `user:${auth!.userId}`;
          const verdict = this.limiter.check(`${bucket}:${subject}`, limit, windowMs);
          if (!verdict.allowed) {
            res.setHeader('retry-after', String(verdict.retryAfterSec));
            throw new AppError(429, 'rate_limited', 'Too many requests. Try again shortly.');
          }
        }

        // ---- transaction --------------------------------------------------
        const useTx = opts.tx ?? req.method !== 'GET';
        let db: pg.Pool | pg.PoolClient = this.deps.pool;
        if (useTx) {
          client = await this.deps.pool.connect();
          await client.query('BEGIN');
          txOpen = true;
          db = client;
        }

        // ---- idempotency --------------------------------------------------
        if (opts.idempotent) {
          const rawKey = req.header('idempotency-key')?.trim();
          if (rawKey) {
            if (rawKey.length > 200) throw errors.badRequest('Idempotency-Key is too long.');
            if (!auth) throw errors.unauthenticated('Idempotency-Key requires authentication.');
            idemKey = rawKey;
            idemUser = auth.userId;
            idemHash = hashRequest(req.method, fullPath, req.body ?? null);
            const inserted = await db.query(
              `INSERT INTO idempotency_keys (user_id, key, method, path, request_hash)
               VALUES ($1, $2, $3, $4, $5)
               ON CONFLICT (user_id, key) DO NOTHING
               RETURNING key`,
              [idemUser, idemKey, req.method, fullPath, idemHash]
            );
            if (inserted.rowCount === 0) {
              // Key already used (or an identical request just committed while we waited).
              const existing = await db.query<IdempotencyRow>(
                `SELECT request_hash, status_code, response_body
                 FROM idempotency_keys WHERE user_id = $1 AND key = $2`,
                [idemUser, idemKey]
              );
              const row = existing.rows[0];
              if (!row) {
                throw errors.conflict('A concurrent request with the same Idempotency-Key is in progress.');
              }
              if (row.request_hash !== idemHash) {
                throw new AppError(
                  422,
                  'idempotency_key_reuse',
                  'This Idempotency-Key was already used with a different request.'
                );
              }
              if (client && txOpen) {
                await client.query('COMMIT');
                txOpen = false;
              }
              res.setHeader('Idempotent-Replayed', 'true');
              res.status(row.status_code).json(row.response_body);
              return;
            }
            idemPlaceholder = true;
          }
        }

        // ---- handler ------------------------------------------------------
        const ctx: Ctx = {
          req,
          res,
          requestId,
          auth,
          db,
          params: req.params as Record<string, string>,
          query: req.query as Record<string, unknown>,
          body: req.body ?? {},
          ip: req.ip ?? 'unknown',
        };
        const result = await fn(ctx);
        if (result.streamed) {
          if (client && txOpen) {
            await client.query('COMMIT');
            txOpen = false;
          }
          return;
        }
        const status = result.status ?? 200;

        if (idemPlaceholder && idemKey && idemUser && client) {
          await client.query(
            `UPDATE idempotency_keys
             SET status_code = $3, response_body = $4::jsonb
             WHERE user_id = $1 AND key = $2`,
            [idemUser, idemKey, status, JSON.stringify(result.body ?? null)]
          );
        }
        if (client && txOpen) {
          await client.query('COMMIT');
          txOpen = false;
        }
        if (result.headers) {
          for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
        }
        res.status(status);
        if (result.body === undefined) res.end();
        else res.json(result.body);
      } catch (err) {
        if (client && txOpen) await client.query('ROLLBACK').catch(() => undefined);
        next(err);
      } finally {
        client?.release();
      }
    };
  }
}
