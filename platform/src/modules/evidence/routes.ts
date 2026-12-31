import { Router } from 'express';
import { z } from 'zod';
import { withTransaction } from '../../db/pool.ts';
import type { AppDeps } from '../../deps.ts';
import { AppError } from '../../http/errors.ts';
import type { Api } from '../../http/route.ts';
import { limitQuery, strictObject, uuidSchema } from '../../http/validate.ts';
import { assertYardAccess, assertYardWritable } from '../keel/service.ts';
import { parseGitHubRepoSlug } from './github.ts';
import { listEvidence, recordGithubEvidence, recordManualSignoff } from './service.ts';

const githubCheckSchema = strictObject({
  repo: z.string().trim().min(3).max(200),
});

const manualSignoffSchema = strictObject({
  deliverableId: uuidSchema,
  note: z.string().trim().min(5, 'Sign-off note must be at least 5 characters.').max(2000),
});

export function evidenceRoutes(api: Api, deps: AppDeps): Router {
  const r = Router();

  r.post(
    '/yards/:yardId/evidence/github-check',
    api.handle(
      {
        auth: true,
        tx: false,
        rateLimit: { bucket: 'github-check', by: 'user', limit: 30, windowMs: 60_000 },
      },
      async (ctx) => {
        const yardId = uuidSchema.parse(ctx.params.yardId);
        const access = await assertYardWritable(ctx.db, yardId, ctx.auth!.userId, 'builder');
        const input = githubCheckSchema.parse(ctx.body);
        const slug = parseGitHubRepoSlug(input.repo);
        if (!slug) {
          throw new AppError(400, 'invalid_repo', 'Enter a valid GitHub repository (owner/repo).');
        }
        // Outbound network call happens outside any transaction on purpose.
        const status = await deps.github.getRepoStatus(slug);
        const evidence = await withTransaction(deps.pool, (client) =>
          recordGithubEvidence(client, status, {
            yardId,
            orgId: access.orgId,
            actorUserId: ctx.auth!.userId,
            slug,
          })
        );
        return { status: 201, body: { evidence, status } };
      }
    )
  );

  r.post(
    '/yards/:yardId/evidence/manual-signoff',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const access = await assertYardWritable(ctx.db, yardId, ctx.auth!.userId, 'admin');
      const input = manualSignoffSchema.parse(ctx.body);
      const evidence = await recordManualSignoff(ctx.db, {
        yardId,
        orgId: access.orgId,
        deliverableId: input.deliverableId,
        actorUserId: ctx.auth!.userId,
        actorRole: access.role,
        note: input.note,
      });
      return { status: 201, body: { evidence } };
    })
  );

  r.get(
    '/yards/:yardId/evidence',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      await assertYardAccess(ctx.db, yardId, ctx.auth!.userId, 'reviewer');
      const evidence = await listEvidence(ctx.db, yardId, limitQuery(ctx.query.limit, 50, 100));
      return { body: { evidence } };
    })
  );

  return r;
}
