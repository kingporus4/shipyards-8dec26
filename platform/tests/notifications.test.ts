import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setupTestApp, type TestApp } from './helpers.ts';

const MISSING = '00000000-0000-4000-8000-000000000000';

interface SseFrame {
  id?: string;
  event: string;
  data: any;
}

function parseFrame(raw: string): SseFrame | null {
  const lines = raw.split('\n');
  let id: string | undefined;
  let event = 'message';
  const dataLines: string[] = [];
  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    const idx = line.indexOf(':');
    const field = idx === -1 ? line : line.slice(0, idx);
    const value = idx === -1 ? '' : line.slice(idx + 1).replace(/^ /, '');
    if (field === 'id') id = value;
    else if (field === 'event') event = value;
    else if (field === 'data') dataLines.push(value);
  }
  if (dataLines.length === 0) return null;
  let data: unknown = null;
  try {
    data = JSON.parse(dataLines.join('\n'));
  } catch {
    data = dataLines.join('\n');
  }
  return { id, event, data };
}

/** Minimal SSE reader over fetch — the same protocol EventSource speaks in the browser. */
class SseClient {
  frames: SseFrame[] = [];
  status = 0;
  contentType: string | null = null;
  closed = false;
  private waiters: Array<() => void> = [];
  private controller = new AbortController();
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  static async open(url: string, opts: { token?: string; headers?: Record<string, string> } = {}): Promise<SseClient> {
    const client = new SseClient();
    const headers: Record<string, string> = { accept: 'text/event-stream', ...(opts.headers ?? {}) };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    const res = await fetch(url, { headers, signal: client.controller.signal });
    client.status = res.status;
    client.contentType = res.headers.get('content-type');
    if (res.body) {
      client.reader = res.body.getReader();
      void client.pump();
    }
    return client;
  }

  private async pump(): Promise<void> {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const { done, value } = await this.reader!.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf('\n\n')) >= 0) {
          const raw = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const frame = parseFrame(raw);
          if (frame) {
            this.frames.push(frame);
            this.wake();
          }
        }
      }
    } catch {
      // aborted by the test or the server ended the connection
    }
    this.closed = true;
    this.wake();
  }

  private wake(): void {
    for (const fn of this.waiters.splice(0)) fn();
  }

  private async wait(ms: number): Promise<void> {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      this.waiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  async next(match: (f: SseFrame) => boolean = () => true, timeoutMs = 5000): Promise<SseFrame> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const idx = this.frames.findIndex(match);
      if (idx >= 0) return this.frames.splice(idx, 1)[0]!;
      if (this.closed) throw new Error(`SSE stream closed; buffered: ${JSON.stringify(this.frames)}`);
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(`Timed out waiting for SSE frame; buffered: ${JSON.stringify(this.frames)}`);
      await this.wait(remaining);
    }
  }

  async expectClosed(timeoutMs = 4000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!this.closed) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error('SSE stream did not close');
      await this.wait(remaining);
    }
  }

  close(): void {
    this.controller.abort();
  }
}

describe('Notifications and live updates (M2.4, OD-38, OD-40, OD-87)', () => {
  let app: TestApp;

  before(async () => {
    app = await setupTestApp();
  });

  after(async () => {
    await app.close();
  });

  async function member(ownerToken: string, orgId: string, role: string) {
    const u = await app.register(role);
    const added = await app.addMember(ownerToken, orgId, u.email, role);
    assert.equal(added.status, 201, JSON.stringify(added.body));
    return u;
  }

  async function makeOrg() {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const supervisor = await member(owner.token, org.id, 'supervisor');
    const supervisor2 = await member(owner.token, org.id, 'supervisor');
    const builder = await member(owner.token, org.id, 'builder');
    const reviewer = await member(owner.token, org.id, 'reviewer');
    const yard = await app.createYard(owner.token, org.id, 'Harbor Ops');
    return { owner, org, supervisor, supervisor2, builder, reviewer, yard };
  }

  async function inbox(token: string, qs = '') {
    const res = await app.api('GET', `/api/v1/notifications${qs}`, { token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body as { notifications: any[]; unreadCount: number; nextBefore: number | null };
  }

  async function requestReview(token: string, yardId: string, title: string) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/reviews`, { token, body: { title } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.review;
  }

  async function makeThread(token: string, yardId: string, title: string) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/threads`, {
      token,
      body: { title, body: 'Opening post.' },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.thread;
  }

  // ----- OD-38: who gets told -------------------------------------------------

  test('review requested notifies only the roles that can decide it — never the requester, never a non-decider', async () => {
    const s = await makeOrg();
    const outsider = await app.register('outsider');
    const review = await requestReview(s.builder.token, s.yard.id, 'Schema review');

    for (const who of [s.owner, s.supervisor, s.supervisor2]) {
      const box = await inbox(who.token);
      assert.equal(box.notifications.length, 1, 'owner / supervisors are told');
      const n = box.notifications[0];
      assert.equal(n.type, 'review.requested');
      assert.equal(n.subjectType, 'review');
      assert.equal(n.subjectId, review.id);
      assert.equal(n.title, 'Schema review');
      assert.equal(n.orgId, s.org.id);
      assert.equal(n.yardId, s.yard.id);
      assert.equal(n.yardName, 'Harbor Ops');
      assert.equal(n.actorUserId, s.builder.userId);
      assert.equal(n.actorName, 'builder');
      assert.equal(n.readAt, null);
      assert.equal(typeof n.seq, 'number');
      assert.equal(box.unreadCount, 1);
    }

    // The requester (builder) and a reviewer — neither can decide the review — are not notified.
    for (const who of [s.builder, s.reviewer]) {
      const box = await inbox(who.token);
      assert.equal(box.notifications.length, 0);
      assert.equal(box.unreadCount, 0);
    }

    // The outsider has an empty inbox and is refused the org filter.
    assert.equal((await inbox(outsider.token)).notifications.length, 0);
    const filtered = await app.api('GET', `/api/v1/notifications?orgId=${s.org.id}`, { token: outsider.token });
    assert.equal(filtered.status, 403);
    assert.equal(filtered.body.error.code, 'forbidden');

    // The action still lands in the Logbook exactly once; the notification is not a Logbook event.
    const log = await app.api('GET', `/api/v1/yards/${s.yard.id}/logbook?limit=100`, { token: s.owner.token });
    assert.equal(log.status, 200);
    assert.deepEqual(
      log.body.events.map((e: any) => e.verb),
      ['review.requested', 'yard.created']
    );
  });

  test('review decisions and comments notify the requester, never the actor; the other workflow stays silent', async () => {
    const s = await makeOrg();
    const review = await requestReview(s.supervisor.token, s.yard.id, 'Exports review');

    // Requester is a supervisor: they do not get their own request; the owner and the other supervisor do.
    assert.equal((await inbox(s.supervisor.token)).notifications.length, 0);
    assert.equal((await inbox(s.owner.token)).notifications.length, 1);

    // A comment from the owner tells the requester.
    const commented = await app.api('POST', `/api/v1/reviews/${review.id}/comments`, {
      token: s.owner.token,
      body: { body: 'Looks close.' },
    });
    assert.equal(commented.status, 201);
    let supBox = await inbox(s.supervisor.token);
    assert.equal(supBox.notifications.length, 1);
    assert.equal(supBox.notifications[0].type, 'review.comment_added');
    assert.equal(supBox.notifications[0].subjectId, review.id);
    assert.equal((await inbox(s.owner.token)).notifications.length, 1, 'the commenter is not notified of their own comment');

    // The requester commenting on their own review notifies nobody.
    await app.api('POST', `/api/v1/reviews/${review.id}/comments`, {
      token: s.supervisor.token,
      body: { body: 'Thanks.' },
    });
    assert.equal((await inbox(s.supervisor.token)).notifications.length, 1);
    assert.equal((await inbox(s.owner.token)).notifications.length, 1);

    // Approving tells the requester.
    const approved = await app.api('POST', `/api/v1/reviews/${review.id}/decision`, {
      token: s.owner.token,
      body: { decision: 'approved', note: 'Ship it.' },
    });
    assert.equal(approved.status, 200);
    supBox = await inbox(s.supervisor.token);
    assert.deepEqual(
      supBox.notifications.map((n) => n.type),
      ['review.approved', 'review.comment_added']
    );
    assert.equal(supBox.unreadCount, 2);
    assert.equal((await inbox(s.owner.token)).notifications.length, 1, 'the decider is not notified of their own decision');

    // Requesting changes tells the requester with its own type.
    const second = await requestReview(s.builder.token, s.yard.id, 'Docs review');
    const changes = await app.api('POST', `/api/v1/reviews/${second.id}/decision`, {
      token: s.supervisor.token,
      body: { decision: 'changes_requested', note: 'Add examples.' },
    });
    assert.equal(changes.status, 200);
    const builderBox = await inbox(s.builder.token);
    assert.equal(builderBox.notifications.length, 1);
    assert.equal(builderBox.notifications[0].type, 'review.changes_requested');
    assert.equal(builderBox.notifications[0].subjectId, second.id);
  });

  test('thread replies and resolution notify the opener only; self-actions, documents, decisions and reads stay silent', async () => {
    const s = await makeOrg();
    const thread = await makeThread(s.builder.token, s.yard.id, 'Signed URLs?');

    // The opener commenting on their own thread notifies nobody.
    await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.builder.token,
      body: { body: 'Adding a detail.' },
    });
    assert.equal((await inbox(s.builder.token)).notifications.length, 0);

    // Someone else's reply tells the opener.
    await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.supervisor.token,
      body: { body: 'A reply.' },
    });
    let box = await inbox(s.builder.token);
    assert.equal(box.notifications.length, 1);
    assert.equal(box.notifications[0].type, 'thread.comment_added');
    assert.equal(box.notifications[0].subjectType, 'thread');
    assert.equal(box.notifications[0].subjectId, thread.id);
    assert.equal(box.notifications[0].title, 'Signed URLs?');
    assert.equal((await inbox(s.supervisor.token)).notifications.length, 0);

    // Resolving tells the opener; reopening is silent.
    await app.api('POST', `/api/v1/threads/${thread.id}/resolve`, { token: s.supervisor.token });
    box = await inbox(s.builder.token);
    assert.deepEqual(
      box.notifications.map((n) => n.type),
      ['thread.resolved', 'thread.comment_added']
    );
    await app.api('POST', `/api/v1/threads/${thread.id}/reopen`, { token: s.supervisor.token });
    assert.equal((await inbox(s.builder.token)).notifications.length, 2);

    // The opener resolving their own thread notifies nobody.
    await app.api('POST', `/api/v1/threads/${thread.id}/resolve`, { token: s.builder.token });
    assert.equal((await inbox(s.builder.token)).notifications.length, 2);

    // Documents, decisions and reads are silent for everyone.
    const doc = await app.api('POST', `/api/v1/yards/${s.yard.id}/documents`, {
      token: s.builder.token,
      body: { title: 'Runbook', kind: 'runbook', body: 'Steps.' },
    });
    assert.equal(doc.status, 201);
    const decision = await app.api('POST', `/api/v1/yards/${s.yard.id}/decisions`, {
      token: s.builder.token,
      body: { title: 'Use SSE', rationale: 'Realtime is an enhancement, never the source of truth.' },
    });
    assert.equal(decision.status, 201);
    for (const who of [s.owner, s.supervisor, s.reviewer]) {
      assert.equal((await inbox(who.token)).notifications.length, 0);
    }
    assert.equal((await inbox(s.builder.token)).notifications.length, 2);
    const total = await app.pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM notifications WHERE org_id = $1',
      [s.org.id]
    );
    assert.equal(total.rows[0]!.n, 2, 'only the two replies/resolution created rows');
  });

  // ----- Inbox: read state, filters, pagination ---------------------------------

  test('inbox lists newest first, pages by cursor, filters unread, and marks read idempotently without touching the Logbook', async () => {
    const s = await makeOrg();
    for (const title of ['Review one', 'Review two', 'Review three']) {
      await requestReview(s.builder.token, s.yard.id, title);
    }
    let box = await inbox(s.owner.token);
    assert.deepEqual(
      box.notifications.map((n) => n.title),
      ['Review three', 'Review two', 'Review one']
    );
    assert.equal(box.unreadCount, 3);

    const p1 = await inbox(s.owner.token, '?limit=1');
    assert.equal(p1.notifications.length, 1);
    assert.equal(p1.unreadCount, 3);
    assert.ok(p1.nextBefore !== null);
    const p2 = await inbox(s.owner.token, `?limit=1&before=${p1.nextBefore}`);
    assert.equal(p2.notifications[0].title, 'Review two');
    const p3 = await inbox(s.owner.token, `?limit=1&before=${p2.nextBefore}`);
    assert.equal(p3.notifications[0].title, 'Review one');
    assert.equal(p3.nextBefore, null);

    const target = box.notifications[1];
    const mark = await app.api('POST', `/api/v1/notifications/${target.id}/read`, { token: s.owner.token });
    assert.equal(mark.status, 200, JSON.stringify(mark.body));
    assert.ok(mark.body.notification.readAt);
    const firstReadAt = mark.body.notification.readAt;
    const again = await app.api('POST', `/api/v1/notifications/${target.id}/read`, { token: s.owner.token });
    assert.equal(again.status, 200);
    assert.equal(again.body.notification.readAt, firstReadAt, 'marking an already-read notification is idempotent');

    box = await inbox(s.owner.token, '?unread=true');
    assert.equal(box.notifications.length, 2);
    assert.equal(box.unreadCount, 2);
    assert.ok(box.notifications.every((n) => n.readAt === null));
    assert.equal((await inbox(s.owner.token)).notifications.length, 3, 'read notifications stay in the inbox');

    const all = await app.api('POST', '/api/v1/notifications/read-all', {
      token: s.owner.token,
      body: { orgId: s.org.id },
    });
    assert.equal(all.status, 200, JSON.stringify(all.body));
    assert.equal(all.body.updated, 2);
    assert.equal(all.body.unreadCount, 0);
    const after = await inbox(s.owner.token);
    assert.equal(after.unreadCount, 0);
    assert.ok(after.notifications.every((n) => n.readAt !== null));

    // read-all with no body at all works too (empty object from the pipeline)
    const noop = await app.api('POST', '/api/v1/notifications/read-all', { token: s.owner.token });
    assert.equal(noop.status, 200);
    assert.equal(noop.body.updated, 0);

    // Inbox state never writes to the Logbook: only the three review requests exist there.
    const log = await app.api('GET', `/api/v1/yards/${s.yard.id}/logbook?limit=100`, { token: s.owner.token });
    const verbs = log.body.events.map((e: any) => e.verb).filter((v: string) => v !== 'yard.created');
    assert.deepEqual(verbs, ['review.requested', 'review.requested', 'review.requested']);
  });

  // ----- Privacy and tenancy ---------------------------------------------------

  test('inbox is private: other members and outsiders get 404, removed members lose the notification (INV-YARD-6)', async () => {
    const s = await makeOrg();
    const outsider = await app.register('outsider');
    await requestReview(s.builder.token, s.yard.id, 'Private review');
    const n = (await inbox(s.owner.token)).notifications[0];
    assert.ok(n);

    for (const token of [s.supervisor2.token, outsider.token]) {
      const refused = await app.api('POST', `/api/v1/notifications/${n.id}/read`, { token });
      assert.equal(refused.status, 404, JSON.stringify(refused.body));
      assert.equal(refused.body.error.code, 'not_found');
      assert.equal(refused.body.error.message, 'Notification not found.');
    }
    assert.equal((await inbox(s.owner.token)).notifications[0].readAt, null, 'refused calls changed nothing');

    const anon = await app.api('GET', '/api/v1/notifications');
    assert.equal(anon.status, 401);
    assert.equal(anon.body.error.code, 'unauthenticated');

    // Remove the owner's membership: their notifications stop being returned and can no longer be marked read.
    await app.pool.query('DELETE FROM memberships WHERE org_id = $1 AND user_id = $2', [s.org.id, s.owner.userId]);
    const afterRemoval = await inbox(s.owner.token);
    assert.equal(afterRemoval.notifications.length, 0);
    assert.equal(afterRemoval.unreadCount, 0);
    const markAfter = await app.api('POST', `/api/v1/notifications/${n.id}/read`, { token: s.owner.token });
    assert.equal(markAfter.status, 404);
    const filterAfter = await app.api('GET', `/api/v1/notifications?orgId=${s.org.id}`, { token: s.owner.token });
    assert.equal(filterAfter.status, 403);

    // The row itself still exists for the database; it is unreachable without membership.
    const raw = await app.pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM notifications WHERE id = $1 AND read_at IS NULL',
      [n.id]
    );
    assert.equal(raw.rows[0]!.n, 1);
  });

  // ----- Validation ------------------------------------------------------------

  test('validation: bad filters, bad cursors, unknown ids and unknown body keys are refused', async () => {
    const s = await makeOrg();
    const badUnread = await app.api('GET', '/api/v1/notifications?unread=maybe', { token: s.owner.token });
    assert.equal(badUnread.status, 400);
    assert.equal(badUnread.body.error.code, 'invalid_request');
    assert.equal(badUnread.body.error.message, 'unread must be "true" or "false".');

    const unknownOrg = await app.api('GET', `/api/v1/notifications?orgId=${MISSING}`, { token: s.owner.token });
    assert.equal(unknownOrg.status, 404);
    assert.equal(unknownOrg.body.error.code, 'not_found');

    const badYardSince = await app.api('GET', `/api/v1/yards/${s.yard.id}/stream?since=abc`, { token: s.owner.token });
    assert.equal(badYardSince.status, 400);
    assert.equal(badYardSince.body.error.code, 'invalid_request');
    assert.equal(badYardSince.body.error.message, 'since must be a non-negative integer.');

    const badNotifSince = await app.api('GET', '/api/v1/notifications/stream?since=-1', { token: s.owner.token });
    assert.equal(badNotifSince.status, 400);
    assert.equal(badNotifSince.body.error.message, 'since must be a non-negative integer.');

    const unknown = await app.api('POST', `/api/v1/notifications/${MISSING}/read`, { token: s.owner.token });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.message, 'Notification not found.');

    const malformed = await app.api('POST', '/api/v1/notifications/not-a-uuid/read', { token: s.owner.token });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, 'validation_failed');

    const extra = await app.api('POST', '/api/v1/notifications/read-all', {
      token: s.owner.token,
      body: { orgId: s.org.id, extra: true },
    });
    assert.equal(extra.status, 400);
    assert.equal(extra.body.error.code, 'validation_failed');

    const anonStream = await app.api('GET', '/api/v1/notifications/stream');
    assert.equal(anonStream.status, 401);
    assert.equal(anonStream.body.error.code, 'unauthenticated');
  });

  // ----- OD-40: live stream authorization and delivery --------------------------

  test('yard stream: unrelated users and anonymous callers are refused before any stream opens', async () => {
    const s = await makeOrg();
    const outsider = await app.register('outsider');

    const refused = await fetch(`${app.baseUrl}/api/v1/yards/${s.yard.id}/stream`, {
      headers: { authorization: `Bearer ${outsider.token}`, accept: 'text/event-stream' },
    });
    assert.equal(refused.status, 403);
    assert.ok((refused.headers.get('content-type') ?? '').includes('application/json'));
    const refusedBody = (await refused.json()) as { error: { code: string; message: string } };
    assert.equal(refusedBody.error.code, 'forbidden');
    assert.equal(refusedBody.error.message, 'You are not a member of this organization.');

    const anon = await fetch(`${app.baseUrl}/api/v1/yards/${s.yard.id}/stream`);
    assert.equal(anon.status, 401);
    const anonBody = (await anon.json()) as { error: { code: string } };
    assert.equal(anonBody.error.code, 'unauthenticated');

    const unknownYard = await app.api('GET', `/api/v1/yards/${MISSING}/stream`, { token: s.owner.token });
    assert.equal(unknownYard.status, 404);
    assert.equal(unknownYard.body.error.code, 'not_found');
  });

  test('yard stream: a member receives ready and live Logbook events for that yard only', async () => {
    const s = await makeOrg();
    const stream = await SseClient.open(`${app.baseUrl}/api/v1/yards/${s.yard.id}/stream`, {
      token: s.reviewer.token,
    });
    try {
      assert.equal(stream.status, 200);
      assert.ok((stream.contentType ?? '').startsWith('text/event-stream'));
      const ready = await stream.next((f) => f.event === 'ready');
      assert.equal(ready.data.yardId, s.yard.id);
      assert.equal(ready.data.replayed, 0);
      assert.equal(typeof ready.data.latestEventId, 'number');

      // Activity in another yard never reaches this stream.
      const otherYard = await app.createYard(s.owner.token, s.org.id, 'Side Yard');
      await makeThread(s.builder.token, otherYard.id, 'Other yard thread');

      const created = await makeThread(s.builder.token, s.yard.id, 'Live thread');
      const live = await stream.next((f) => f.event === 'logbook');
      assert.equal(live.data.event.verb, 'thread.created');
      assert.equal(live.data.event.subjectId, created.id);
      assert.equal(live.data.event.yardId, s.yard.id);
      assert.equal(typeof live.data.event.id, 'number');
      assert.equal(live.id, String(live.data.event.id), 'SSE id carries the Logbook cursor for reconnect');

      const commented = await app.api('POST', `/api/v1/threads/${created.id}/comments`, {
        token: s.builder.token,
        body: { body: 'Live comment.' },
      });
      assert.equal(commented.status, 201);
      const nextLive = await stream.next((f) => f.event === 'logbook');
      assert.equal(nextLive.data.event.verb, 'thread.comment_added');
      assert.ok(nextLive.data.event.id > live.data.event.id);
    } finally {
      stream.close();
    }
  });

  test('yard stream reconnect: Last-Event-ID and ?since= replay missed events in order, then live continues', async () => {
    const s = await makeOrg();
    const first = await app.api('GET', `/api/v1/yards/${s.yard.id}/logbook?limit=1`, { token: s.owner.token });
    assert.equal(first.status, 200);
    const cursor = first.body.events[0].id as number;

    // Recorded while the client was away.
    const t1 = await makeThread(s.builder.token, s.yard.id, 'Missed one');
    const t2 = await makeThread(s.builder.token, s.yard.id, 'Missed two');

    const viaHeader = await SseClient.open(`${app.baseUrl}/api/v1/yards/${s.yard.id}/stream`, {
      token: s.owner.token,
      headers: { 'last-event-id': String(cursor) },
    });
    try {
      const r1 = await viaHeader.next((f) => f.event === 'logbook');
      const r2 = await viaHeader.next((f) => f.event === 'logbook');
      const ready = await viaHeader.next((f) => f.event === 'ready');
      assert.deepEqual(
        [r1.data.event.subjectId, r2.data.event.subjectId],
        [t1.id, t2.id]
      );
      assert.ok(r2.data.event.id > r1.data.event.id, 'replay is oldest first');
      assert.equal(ready.data.replayed, 2);
      assert.equal(ready.data.latestEventId, r2.data.event.id);

      const t3 = await makeThread(s.builder.token, s.yard.id, 'Live after reconnect');
      const r3 = await viaHeader.next((f) => f.event === 'logbook');
      assert.equal(r3.data.event.subjectId, t3.id);
    } finally {
      viaHeader.close();
    }

    // The same catch-up through the ?since= query parameter.
    const beforeMissed = (await app.api('GET', `/api/v1/yards/${s.yard.id}/logbook?limit=1`, { token: s.owner.token }))
      .body.events[0].id as number;
    const t4 = await makeThread(s.builder.token, s.yard.id, 'Missed three');
    const viaQuery = await SseClient.open(
      `${app.baseUrl}/api/v1/yards/${s.yard.id}/stream?since=${beforeMissed}`,
      { token: s.owner.token }
    );
    try {
      const r = await viaQuery.next((f) => f.event === 'logbook');
      const ready = await viaQuery.next((f) => f.event === 'ready');
      assert.equal(r.data.event.subjectId, t4.id);
      assert.equal(ready.data.replayed, 1);
    } finally {
      viaQuery.close();
    }
  });

  test('yard stream revokes mid-stream when membership is removed', async () => {
    const s = await makeOrg();
    const stream = await SseClient.open(`${app.baseUrl}/api/v1/yards/${s.yard.id}/stream`, {
      token: s.supervisor.token,
    });
    try {
      await stream.next((f) => f.event === 'ready');
      await app.pool.query('DELETE FROM memberships WHERE org_id = $1 AND user_id = $2', [
        s.org.id,
        s.supervisor.userId,
      ]);
      const revoked = await stream.next((f) => f.event === 'revoked');
      assert.equal(revoked.data.yardId, s.yard.id);
      assert.equal(revoked.data.reason, 'access_revoked');
      await stream.expectClosed();
    } finally {
      stream.close();
    }
  });

  // ----- OD-38 + OD-40: notification stream ------------------------------------

  test('notification stream delivers each notification live only to its recipient', async () => {
    const s = await makeOrg();
    const ownerStream = await SseClient.open(`${app.baseUrl}/api/v1/notifications/stream`, { token: s.owner.token });
    const builderStream = await SseClient.open(`${app.baseUrl}/api/v1/notifications/stream`, {
      token: s.builder.token,
    });
    try {
      const ownerReady = await ownerStream.next((f) => f.event === 'ready');
      assert.equal(ownerReady.data.unreadCount, 0);
      await builderStream.next((f) => f.event === 'ready');

      const review = await requestReview(s.builder.token, s.yard.id, 'Live review');
      const live = await ownerStream.next((f) => f.event === 'notification');
      assert.equal(live.data.notification.type, 'review.requested');
      assert.equal(live.data.notification.subjectId, review.id);
      assert.equal(live.data.notification.title, 'Live review');
      assert.equal(live.id, String(live.data.notification.seq), 'SSE id carries the inbox cursor');

      // The requester's stream skips the request; its first frame is a later reply on their own thread.
      const thread = await makeThread(s.builder.token, s.yard.id, 'Builder thread');
      await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
        token: s.owner.token,
        body: { body: 'A reply.' },
      });
      const builderLive = await builderStream.next((f) => f.event === 'notification');
      assert.equal(builderLive.data.notification.type, 'thread.comment_added');
      assert.equal(builderLive.data.notification.subjectId, thread.id);
      assert.equal(ownerStream.frames.filter((f) => f.event === 'notification').length, 0);
    } finally {
      ownerStream.close();
      builderStream.close();
    }
  });

  test('notification stream reconnect replays missed notifications from the cursor, then live continues', async () => {
    const s = await makeOrg();
    const probe = await SseClient.open(`${app.baseUrl}/api/v1/notifications/stream`, { token: s.owner.token });
    const cursor = (await probe.next((f) => f.event === 'ready')).data.latestSeq as number;
    probe.close();

    // Three notifications accrue for the owner while their stream is down.
    const thread = await makeThread(s.owner.token, s.yard.id, 'Owner thread');
    await app.api('POST', `/api/v1/threads/${thread.id}/comments`, { token: s.builder.token, body: { body: 'One.' } });
    await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.supervisor.token,
      body: { body: 'Two.' },
    });
    await requestReview(s.builder.token, s.yard.id, 'Missed review');
    assert.equal((await inbox(s.owner.token)).unreadCount, 3);

    const reconnect = await SseClient.open(
      `${app.baseUrl}/api/v1/notifications/stream?since=${cursor}`,
      { token: s.owner.token }
    );
    try {
      const got: any[] = [];
      for (let i = 0; i < 3; i += 1) {
        const frame = await reconnect.next((f) => f.event === 'notification');
        got.push(frame.data.notification);
        assert.equal(frame.id, String(frame.data.notification.seq));
      }
      const ready = await reconnect.next((f) => f.event === 'ready');
      assert.deepEqual(
        got.map((n) => n.type),
        ['thread.comment_added', 'thread.comment_added', 'review.requested']
      );
      assert.ok(got[1].seq > got[0].seq && got[2].seq > got[1].seq, 'replay is oldest first');
      assert.equal(ready.data.replayed, 3);
      assert.equal(ready.data.unreadCount, 3);

      const liveReview = await requestReview(s.builder.token, s.yard.id, 'Live again');
      const live = await reconnect.next((f) => f.event === 'notification');
      assert.equal(live.data.notification.type, 'review.requested');
      assert.equal(live.data.notification.subjectId, liveReview.id);
    } finally {
      reconnect.close();
    }
  });
});
