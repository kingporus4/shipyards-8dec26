import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const errors = {
  badRequest: (message: string, details?: unknown) =>
    new AppError(400, 'invalid_request', message, details),
  unauthenticated: (message = 'Authentication required.') =>
    new AppError(401, 'unauthenticated', message),
  forbidden: (message = 'You do not have permission to perform this action.') =>
    new AppError(403, 'forbidden', message),
  csrfInvalid: (message = 'Missing or invalid CSRF token.') =>
    new AppError(403, 'csrf_invalid', message),
  notFound: (what = 'Resource') => new AppError(404, 'not_found', `${what} not found.`),
  conflict: (message: string) => new AppError(409, 'conflict', message),
  unprocessable: (code: string, message: string, details?: unknown) =>
    new AppError(422, code, message, details),
};

interface PgLikeError {
  code?: string;
  detail?: string;
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (res.headersSent) return;

  if (err instanceof AppError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'validation_failed',
        message: 'Request failed validation.',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
    return;
  }

  const type = (err as { type?: string } | null)?.type;
  if (type === 'entity.parse.failed') {
    res.status(400).json({
      error: { code: 'invalid_json', message: 'Request body is not valid JSON.' },
    });
    return;
  }
  if (type === 'entity.too.large') {
    res.status(413).json({
      error: { code: 'payload_too_large', message: 'Request body exceeds the 1 MB limit.' },
    });
    return;
  }

  const pgErr = err as PgLikeError | null;
  if (pgErr?.code === '22P02') {
    // invalid_text_representation — e.g. malformed UUID in a path parameter
    res.status(400).json({
      error: { code: 'invalid_request', message: 'Malformed identifier.' },
    });
    return;
  }

  console.error(
    JSON.stringify({
      level: 'error',
      msg: 'unhandled_error',
      requestId: res.getHeader('x-request-id') ?? null,
      path: req.originalUrl,
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    })
  );
  res.status(500).json({
    error: { code: 'internal_error', message: 'Unexpected server error.' },
  });
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: { code: 'not_found', message: 'Route not found.' },
  });
}
