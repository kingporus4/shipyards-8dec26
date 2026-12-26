import type { NextFunction, Request, RequestHandler, Response } from 'express';

export function securityHeaders(): RequestHandler {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('cache-control', 'no-store');
    next();
  };
}

export function requestLogger(enabled: boolean): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!enabled) return next();
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - startedAt) / 1e6;
      console.log(
        JSON.stringify({
          level: 'info',
          msg: 'request',
          requestId: res.getHeader('x-request-id') ?? null,
          method: req.method,
          path: req.originalUrl,
          status: res.statusCode,
          ms: Math.round(ms * 10) / 10,
        })
      );
    });
    next();
  };
}
