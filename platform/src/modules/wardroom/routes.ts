import { Router } from 'express';
import { z } from 'zod';
import { errors } from '../../http/errors.ts';
import type { Api } from '../../http/route.ts';
import { etag, limitQuery, requireVersion, strictObject, uuidSchema } from '../../http/validate.ts';
import { openSse, pumpSse, SSE_POLL_MS, SSE_REPLAY_LIMIT, streamSince } from '../../http/sse.ts';
import { assertOrgRole } from '../helm/rbac.ts';
import * as notifications from './notifications.ts';
import * as wardroom from './service.ts';

/** Rows delivered per poll tick on a notification stream. */
const STREAM_PAGE = 100;

const titleSchema = z.string().trim().min(2).max(200);

const createThreadSchema = strictObject({
  title: titleSchema,
  body: z.string().trim().min(1).max(10_000),
  deliverableId: uuidSchema.nullable().optional(),
});

const commentSchema = strictObject({
  body: z.string().trim().min(1).max(4000),
});

const createDocumentSchema = strictObject({
  title: titleSchema,
  kind: z.enum(wardroom.DOCUMENT_KINDS),
  body: z.string().trim().min(1).max(50_000),
});

const updateDocumentSchema = strictObject({
  title: titleSchema.optional(),
  kind: z.enum(wardroom.DOCUMENT_KINDS).optional(),
  body: z.string().trim().min(1).max(50_000).optional(),
});

const recordDecisionSchema = strictObject({
  title: titleSchema,
  rationale: z.string().trim().min(5).max(10_000),
  deliverableId: uuidSchema.nullable().optional(),
  threadId: uuidSchema.nullable().optional(),
  supersedesId: uuidSchema.nullable().optional(),
});

const requestReviewSchema = strictObject({
  title: titleSchema,
  summary: z.string().trim().max(4000).optional(),
  deliverableId: uuidSchema.nullable().optional(),
});

const decideReviewSchema = strictObject({
  decision: z.enum(wardroom.REVIEW_DECISIONS),
  note: z.string().trim().max(2000).optional(),
});

const readAllSchema = strictObject({
  orgId: uuidSchema.optional(),
});

function parseBefore(raw: unknown): number | undefined {
  const n = typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parseUnread(raw: unknown): boolean {
  if (raw === undefined) return false;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  throw errors.badRequest('unread must be "true" or "false".');
}

function statusFilter<T extends string>(raw: unknown, allowed: readonly T[], name: string): T | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !(allowed as readonly string[]).includes(raw)) {
    throw errors.badRequest(`${name} must be one of: ${allowed.join(', ')}.`);
  }
  return raw as T;
}

function optionalUuid(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  return uuidSchema.parse(raw);
}

export function wardroomRoutes(api: Api): Router {
  const r = Router();

  // ----- Threads (OD-32) -----------------------------------------------------

  r.post(
    '/yards/:yardId/threads',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const input = createThreadSchema.parse(ctx.body);
      const thread = await wardroom.createThread(ctx.db, {
        yardId,
        actorUserId: ctx.auth!.userId,
        title: input.title,
        body: input.body,
        deliverableId: input.deliverableId ?? null,
      });
      return { status: 201, body: { thread } };
    })
  );

  r.get(
    '/yards/:yardId/threads',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const status = statusFilter(ctx.query.status, wardroom.THREAD_STATUSES, 'status');
      const deliverableId = optionalUuid(ctx.query.deliverableId);
      const limit = limitQuery(ctx.query.limit, 50, 100);
      const threads = await wardroom.listThreads(ctx.db, yardId, {
        actorUserId: ctx.auth!.userId,
        limit,
        status,
        deliverableId,
      });
      return { body: { threads } };
    })
  );

  r.get(
    '/threads/:threadId',
    api.handle({ auth: true }, async (ctx) => {
      const threadId = uuidSchema.parse(ctx.params.threadId);
      const detail = await wardroom.getThreadDetail(ctx.db, threadId, ctx.auth!.userId);
      return { body: detail };
    })
  );

  r.post(
    '/threads/:threadId/comments',
    api.handle({ auth: true }, async (ctx) => {
      const threadId = uuidSchema.parse(ctx.params.threadId);
      const input = commentSchema.parse(ctx.body);
      const comment = await wardroom.addThreadComment(ctx.db, {
        threadId,
        actorUserId: ctx.auth!.userId,
        body: input.body,
      });
      return { status: 201, body: { comment } };
    })
  );

  r.post(
    '/threads/:threadId/resolve',
    api.handle({ auth: true }, async (ctx) => {
      const threadId = uuidSchema.parse(ctx.params.threadId);
      const thread = await wardroom.setThreadResolved(ctx.db, {
        threadId,
        actorUserId: ctx.auth!.userId,
        resolved: true,
      });
      return { body: { thread } };
    })
  );

  r.post(
    '/threads/:threadId/reopen',
    api.handle({ auth: true }, async (ctx) => {
      const threadId = uuidSchema.parse(ctx.params.threadId);
      const thread = await wardroom.setThreadResolved(ctx.db, {
        threadId,
        actorUserId: ctx.auth!.userId,
        resolved: false,
      });
      return { body: { thread } };
    })
  );

  // ----- Documents (OD-33) ---------------------------------------------------

  r.post(
    '/yards/:yardId/documents',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const input = createDocumentSchema.parse(ctx.body);
      const document = await wardroom.createDocument(ctx.db, {
        yardId,
        actorUserId: ctx.auth!.userId,
        title: input.title,
        kind: input.kind,
        body: input.body,
      });
      return { status: 201, body: { document }, headers: { etag: etag(document.version) } };
    })
  );

  r.get(
    '/yards/:yardId/documents',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const kind = statusFilter(ctx.query.kind, wardroom.DOCUMENT_KINDS, 'kind');
      const limit = limitQuery(ctx.query.limit, 50, 100);
      const documents = await wardroom.listDocuments(ctx.db, yardId, {
        actorUserId: ctx.auth!.userId,
        limit,
        kind,
      });
      return { body: { documents } };
    })
  );

  r.get(
    '/documents/:documentId',
    api.handle({ auth: true }, async (ctx) => {
      const documentId = uuidSchema.parse(ctx.params.documentId);
      const detail = await wardroom.getDocumentDetail(ctx.db, documentId, ctx.auth!.userId);
      return { body: detail };
    })
  );

  r.get(
    '/documents/:documentId/versions/:version',
    api.handle({ auth: true }, async (ctx) => {
      const documentId = uuidSchema.parse(ctx.params.documentId);
      const version = z.coerce.number().int().positive().parse(ctx.params.version);
      const result = await wardroom.getDocumentVersion(ctx.db, documentId, version, ctx.auth!.userId);
      return { body: { version: result } };
    })
  );

  r.patch(
    '/documents/:documentId',
    api.handle({ auth: true }, async (ctx) => {
      const documentId = uuidSchema.parse(ctx.params.documentId);
      const expectedVersion = requireVersion(ctx.req.header('if-match'));
      const input = updateDocumentSchema.parse(ctx.body);
      if (input.title === undefined && input.kind === undefined && input.body === undefined) {
        throw errors.badRequest('Provide at least one of "title", "kind" or "body".');
      }
      const document = await wardroom.updateDocument(ctx.db, {
        documentId,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
        patch: input,
      });
      return { body: { document }, headers: { etag: etag(document.version) } };
    })
  );

  // ----- Decisions (OD-34) ---------------------------------------------------

  r.post(
    '/yards/:yardId/decisions',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const input = recordDecisionSchema.parse(ctx.body);
      const decision = await wardroom.recordDecision(ctx.db, {
        yardId,
        actorUserId: ctx.auth!.userId,
        title: input.title,
        rationale: input.rationale,
        deliverableId: input.deliverableId ?? null,
        threadId: input.threadId ?? null,
        supersedesId: input.supersedesId ?? null,
      });
      return { status: 201, body: { decision } };
    })
  );

  r.get(
    '/yards/:yardId/decisions',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const status = statusFilter(ctx.query.status, wardroom.DECISION_STATUSES, 'status');
      const deliverableId = optionalUuid(ctx.query.deliverableId);
      const limit = limitQuery(ctx.query.limit, 50, 100);
      const decisions = await wardroom.listDecisions(ctx.db, yardId, {
        actorUserId: ctx.auth!.userId,
        limit,
        status,
        deliverableId,
      });
      return { body: { decisions } };
    })
  );

  // ----- Reviews (OD-35) -----------------------------------------------------

  r.post(
    '/yards/:yardId/reviews',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const input = requestReviewSchema.parse(ctx.body);
      const review = await wardroom.requestReview(ctx.db, {
        yardId,
        actorUserId: ctx.auth!.userId,
        title: input.title,
        summary: input.summary,
        deliverableId: input.deliverableId ?? null,
      });
      return { status: 201, body: { review } };
    })
  );

  r.get(
    '/yards/:yardId/reviews',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const status = statusFilter(ctx.query.status, wardroom.REVIEW_STATUSES, 'status');
      const deliverableId = optionalUuid(ctx.query.deliverableId);
      const limit = limitQuery(ctx.query.limit, 50, 100);
      const reviews = await wardroom.listReviews(ctx.db, yardId, {
        actorUserId: ctx.auth!.userId,
        limit,
        status,
        deliverableId,
      });
      return { body: { reviews } };
    })
  );

  r.get(
    '/reviews/:reviewId',
    api.handle({ auth: true }, async (ctx) => {
      const reviewId = uuidSchema.parse(ctx.params.reviewId);
      const detail = await wardroom.getReviewDetail(ctx.db, reviewId, ctx.auth!.userId);
      return { body: detail };
    })
  );

  r.post(
    '/reviews/:reviewId/comments',
    api.handle({ auth: true }, async (ctx) => {
      const reviewId = uuidSchema.parse(ctx.params.reviewId);
      const input = commentSchema.parse(ctx.body);
      const comment = await wardroom.addReviewComment(ctx.db, {
        reviewId,
        actorUserId: ctx.auth!.userId,
        body: input.body,
      });
      return { status: 201, body: { comment } };
    })
  );

  r.post(
    '/reviews/:reviewId/decision',
    api.handle({ auth: true }, async (ctx) => {
      const reviewId = uuidSchema.parse(ctx.params.reviewId);
      const input = decideReviewSchema.parse(ctx.body);
      const review = await wardroom.decideReview(ctx.db, {
        reviewId,
        actorUserId: ctx.auth!.userId,
        decision: input.decision,
        note: input.note,
      });
      return { body: { review } };
    })
  );

  // ----- Notifications (OD-38) ------------------------------------------------

  r.get(
    '/notifications',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const orgId = optionalUuid(ctx.query.orgId);
      if (orgId) await assertOrgRole(ctx.db, orgId, ctx.auth!.userId, 'reviewer');
      const page = await notifications.listNotifications(ctx.db, {
        userId: ctx.auth!.userId,
        orgId,
        unreadOnly: parseUnread(ctx.query.unread),
        limit: limitQuery(ctx.query.limit, 50, 100),
        before: parseBefore(ctx.query.before),
      });
      return { body: page };
    })
  );

  r.get(
    '/notifications/stream',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const userId = ctx.auth!.userId;
      const since = streamSince(ctx);
      const channel = openSse(ctx);
      try {
        let cursor: number;
        let replayed = 0;
        if (since === null) {
          cursor = await notifications.currentNotificationSeq(ctx.db, userId);
        } else {
          cursor = since;
          const missed = await notifications.listNotificationsAfter(ctx.db, userId, cursor, SSE_REPLAY_LIMIT);
          for (const n of missed) {
            channel.send('notification', { notification: n }, n.seq);
            cursor = n.seq;
            replayed += 1;
          }
        }
        channel.send('ready', {
          latestSeq: Math.max(cursor, await notifications.currentNotificationSeq(ctx.db, userId)),
          unreadCount: await notifications.countUnread(ctx.db, userId),
          replayed,
        });
        await pumpSse(channel, SSE_POLL_MS, async () => {
          const fresh = await notifications.listNotificationsAfter(ctx.db, userId, cursor, STREAM_PAGE);
          for (const n of fresh) {
            channel.send('notification', { notification: n }, n.seq);
            cursor = n.seq;
          }
          return 'continue';
        });
      } catch (err) {
        channel.close();
        throw err;
      }
      return { streamed: true };
    })
  );

  r.post(
    '/notifications/read-all',
    api.handle({ auth: true }, async (ctx) => {
      const input = readAllSchema.parse(ctx.body);
      if (input.orgId) await assertOrgRole(ctx.db, input.orgId, ctx.auth!.userId, 'reviewer');
      const result = await notifications.markAllNotificationsRead(ctx.db, {
        userId: ctx.auth!.userId,
        orgId: input.orgId,
      });
      return { body: result };
    })
  );

  r.post(
    '/notifications/:notificationId/read',
    api.handle({ auth: true }, async (ctx) => {
      const notificationId = uuidSchema.parse(ctx.params.notificationId);
      const notification = await notifications.markNotificationRead(ctx.db, {
        notificationId,
        userId: ctx.auth!.userId,
      });
      return { body: { notification } };
    })
  );

  return r;
}
