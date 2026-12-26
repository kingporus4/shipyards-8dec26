import { Router } from 'express';
import { z } from 'zod';
import { withTransaction } from '../../db/pool.ts';
import type { AppDeps } from '../../deps.ts';
import { AppError } from '../../http/errors.ts';
import type { Api } from '../../http/route.ts';
import { limitQuery, strictObject, uuidSchema } from '../../http/validate.ts';
import { assertYardAccess } from '../keel/service.ts';
import { parseGitHubRepoSlug } from './github.ts';
import { recordGithubEvidence, listEvidence } from './service.ts';

const githubCheckSchema = strictObject({
  repo: z.string().trim().min(3).max(200),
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
        const access = await assertYardAccess(ctx.db, yardId, ctx.auth!.userId, 'builder');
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
