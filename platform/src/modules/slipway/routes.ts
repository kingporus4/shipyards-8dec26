import { Router } from 'express';
import { z } from 'zod';
import { withTransaction } from '../../db/pool.ts';
import type { AppDeps } from '../../deps.ts';
import { AppError } from '../../http/errors.ts';
import type { Api } from '../../http/route.ts';
import { strictObject, uuidSchema } from '../../http/validate.ts';
import { assertYardAccess, assertYardWritable } from '../keel/service.ts';
import { parseGitHubRepoSlug } from '../evidence/github.ts';
import {
  DEFAULT_PATHS,
  MAX_PATHS,
  buildRepositorySnapshot,
  connectRepository,
  disconnectRepository,
  getActiveRepositoryConnection,
  isValidRepoPath,
  readRepositoryContext,
} from './service.ts';

const connectSchema = strictObject({
  repo: z.string().trim().min(3).max(200),
  paths: z.array(z.string().trim().min(1).max(200)).max(MAX_PATHS).optional(),
});

export function slipwayRoutes(api: Api, deps: AppDeps): Router {
  const r = Router();

  r.get(
    '/yards/:yardId/repository',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      await assertYardAccess(ctx.db, yardId, ctx.auth!.userId, 'reviewer');
      const connection = await getActiveRepositoryConnection(ctx.db, yardId);
      return { body: { connection } };
    })
  );

  r.get(
    '/yards/:yardId/repository/context',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      await assertYardAccess(ctx.db, yardId, ctx.auth!.userId, 'reviewer');
      const context = await readRepositoryContext(ctx.db, yardId);
      return { body: { context } };
    })
  );

  r.post(
    '/yards/:yardId/repository',
    api.handle(
      { auth: true, tx: false, rateLimit: { bucket: 'repository-connect', by: 'user', limit: 30, windowMs: 60_000 } },
      async (ctx) => {
        const yardId = uuidSchema.parse(ctx.params.yardId);
        const access = await assertYardWritable(ctx.db, yardId, ctx.auth!.userId, 'admin');
        const input = connectSchema.parse(ctx.body);
        const slug = parseGitHubRepoSlug(input.repo);
        if (!slug) {
          throw new AppError(400, 'invalid_repo', 'Enter a valid GitHub repository (owner/repo).');
        }
        const paths = [...new Set(input.paths ?? [...DEFAULT_PATHS])];
        const invalid = paths.filter((p) => !isValidRepoPath(p));
        if (invalid.length > 0) {
          throw new AppError(
            400,
            'invalid_path',
            'Declared paths must be relative file paths inside the repository (no leading slash, no "..", no backslashes, no spaces).',
            { invalidPaths: invalid }
          );
        }
        // Outbound GitHub calls happen outside any transaction on purpose (INV-SLIPWAY-5).
        const outcome = await buildRepositorySnapshot(deps.github, slug, paths);
        if (!outcome.ok) {
          throw new AppError(422, outcome.code, outcome.message, outcome.details);
        }
        const connection = await withTransaction(deps.pool, (client) =>
          connectRepository(client, {
            orgId: access.orgId,
            yardId,
            actorUserId: ctx.auth!.userId,
            paths,
            status: outcome.status,
            snapshot: outcome.snapshot,
          })
        );
        return { status: 201, body: { connection } };
      }
    )
  );

  r.delete(
    '/yards/:yardId/repository',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const access = await assertYardWritable(ctx.db, yardId, ctx.auth!.userId, 'admin');
      const connection = await disconnectRepository(ctx.db, {
        orgId: access.orgId,
        yardId,
        actorUserId: ctx.auth!.userId,
      });
      return { body: { connection } };
    })
  );

  return r;
}
