import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps.ts';
import type { Api } from '../../http/route.ts';
import { buildClearCookieHeaders, buildSessionCookieHeaders } from '../../http/cookies.ts';
import { strictObject, uuidSchema } from '../../http/validate.ts';
import { assertOrgRole, ORG_ROLES } from './rbac.ts';
import * as helm from './service.ts';

const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(254)
  .refine((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Must be a valid email address.');

const registerSchema = strictObject({
  email: emailSchema,
  name: z.string().trim().min(1).max(120),
  password: z.string().min(8).max(200),
});

const loginSchema = strictObject({
  email: emailSchema,
  password: z.string().min(1).max(200),
});

const createOrgSchema = strictObject({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(3).max(48),
});

const addMemberSchema = strictObject({
  email: emailSchema,
  role: z.enum(ORG_ROLES),
});

export function helmRoutes(api: Api, deps: AppDeps): Router {
  const r = Router();
  const authLimit = {
    bucket: 'auth',
    by: 'ip' as const,
    limit: deps.config.authRateLimitPerMin,
    windowMs: 60_000,
  };

  r.post(
    '/auth/register',
    api.handle({ auth: false, tx: true, rateLimit: authLimit }, async (ctx) => {
      const input = registerSchema.parse(ctx.body);
      const result = await helm.registerUser(ctx.db, input, deps.config.sessionTtlDays);
      return {
        status: 201,
        headers: {
          'set-cookie': buildSessionCookieHeaders(
            ctx.req,
            deps.config.cookieSecure,
            result.token,
            result.expiresAt
          ),
        },
        body: { user: result.user, token: result.token, tokenType: 'Bearer', expiresAt: result.expiresAt },
      };
    })
  );

  r.post(
    '/auth/login',
    api.handle({ auth: false, tx: true, rateLimit: authLimit }, async (ctx) => {
      const input = loginSchema.parse(ctx.body);
      const result = await helm.loginUser(ctx.db, input, deps.config.sessionTtlDays);
      return {
        status: 200,
        headers: {
          'set-cookie': buildSessionCookieHeaders(
            ctx.req,
            deps.config.cookieSecure,
            result.token,
            result.expiresAt
          ),
        },
        body: { user: result.user, token: result.token, tokenType: 'Bearer', expiresAt: result.expiresAt },
      };
    })
  );

  r.post(
    '/auth/logout',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      await helm.revokeSession(ctx.db, ctx.auth!.sessionId);
      return {
        headers: {
          'set-cookie': buildClearCookieHeaders(ctx.req, deps.config.cookieSecure),
        },
        body: { ok: true },
      };
    })
  );

  r.get(
    '/me',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const organizations = await helm.listUserOrganizations(ctx.db, ctx.auth!.userId);
      return {
        body: {
          user: { id: ctx.auth!.userId, email: ctx.auth!.email, name: ctx.auth!.name },
          organizations,
        },
      };
    })
  );

  r.post(
    '/orgs',
    api.handle({ auth: true, idempotent: true }, async (ctx) => {
      const input = createOrgSchema.parse(ctx.body);
      const organization = await helm.createOrganization(ctx.db, {
        userId: ctx.auth!.userId,
        name: input.name,
        slug: input.slug,
      });
      return { status: 201, body: { organization } };
    })
  );

  r.get(
    '/orgs/:orgId/members',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const orgId = uuidSchema.parse(ctx.params.orgId);
      await assertOrgRole(ctx.db, orgId, ctx.auth!.userId, 'reviewer');
      const members = await helm.listMembers(ctx.db, orgId);
      return { body: { members } };
    })
  );

  r.post(
    '/orgs/:orgId/members',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const orgId = uuidSchema.parse(ctx.params.orgId);
      const input = addMemberSchema.parse(ctx.body);
      const { member, change } = await helm.upsertMember(ctx.db, {
        orgId,
        actorUserId: ctx.auth!.userId,
        email: input.email,
        role: input.role,
      });
      return { status: change === 'added' ? 201 : 200, body: { member, change } };
    })
  );

  return r;
}
