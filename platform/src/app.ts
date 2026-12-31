import express, { type Express } from 'express';
import type { AppDeps } from './deps.ts';
import { errorHandler, notFoundHandler } from './http/errors.ts';
import { requestLogger, securityHeaders } from './http/middleware.ts';
import { Api } from './http/route.ts';
import { allocationRoutes } from './modules/allocation/routes.ts';
import { evidenceRoutes } from './modules/evidence/routes.ts';
import { foundryRoutes } from './modules/foundry/routes.ts';
import { handoverRoutes } from './modules/handover/routes.ts';
import { helmRoutes } from './modules/helm/routes.ts';
import { keelRoutes } from './modules/keel/routes.ts';
import { logbookRoutes } from './modules/logbook/routes.ts';
import { opsRoutes } from './modules/ops/routes.ts';
import { slipwayRoutes } from './modules/slipway/routes.ts';
import { wardroomRoutes } from './modules/wardroom/routes.ts';

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(securityHeaders());
  app.use(requestLogger(deps.config.logRequests));
  app.use(express.json({ limit: '1mb' }));

  const api = new Api(deps);

  app.use('/api', opsRoutes(api, deps));
  app.use('/api/v1', helmRoutes(api, deps));
  app.use('/api/v1', keelRoutes(api));
  app.use('/api/v1', foundryRoutes(api, deps));
  app.use('/api/v1', evidenceRoutes(api, deps));
  app.use('/api/v1', logbookRoutes(api));
  app.use('/api/v1', wardroomRoutes(api));
  app.use('/api/v1', handoverRoutes(api));
  app.use('/api/v1', allocationRoutes(api));
  app.use('/api/v1', slipwayRoutes(api, deps));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
