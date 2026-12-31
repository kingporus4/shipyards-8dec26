import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setupTestApp, type TestApp } from './helpers.ts';

const fullContract = {
  domainConstraint: 'Within yard scope',
  architecturalBoundary: 'Target module only',
  definitionOfDone: 'All stages done and passing evidence recorded',
};

const MISSING = '00000000-0000-4000-8000-000000000000';

describe('Wardroom — Yard work objects (M2.3, OD-32–OD-35)', () => {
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

  async function makeDeliverable(token: string, yardId: string, title: string) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token,
      body: { title, contract: fullContract, stages: [{ title: 'One' }] },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  async function makeScene() {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const supervisor = await member(owner.token, org.id, 'supervisor');
    const builder = await member(owner.token, org.id, 'builder');
    const reviewer = await member(owner.token, org.id, 'reviewer');
    const yard = await app.createYard(owner.token, org.id, 'Wardroom Yard');
    const deliverable = await makeDeliverable(owner.token, yard.id, 'Work object backend');
    return { owner, org, supervisor, builder, reviewer, yard, deliverable };
  }

  async function yardEvents(token: string, yardId: string) {
    const res = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.events as any[];
  }

  async function makeThread(token: string, yardId: string, body: Record<string, unknown> = {}) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/threads`, {
      token,
      body: { title: 'Design thread', body: 'Opening post.', ...body },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.thread;
  }

  async function makeDocument(token: string, yardId: string, body: Record<string, unknown> = {}) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/documents`, {
      token,
      body: { title: 'Architecture notes', kind: 'architecture', body: 'Version one body.', ...body },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return { document: res.body.document, headers: res.headers, res };
  }

  async function makeDecision(token: string, yardId: string, body: Record<string, unknown> = {}) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/decisions`, {
      token,
      body: { title: 'Use Postgres advisory locks', rationale: 'Serialise migrations without a separate lock service.', ...body },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.decision;
  }

  async function makeReview(token: string, yardId: string, body: Record<string, unknown> = {}) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/reviews`, {
      token,
      body: { title: 'Schema review', summary: 'Please review the migration.', ...body },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.review;
  }

  // ----- Threads (OD-32) -----------------------------------------------------

  test('threads: create, list, detail, comments, resolve/reopen — every mutation is a Yard event', async () => {
    const s = await makeScene();
    const created = await app.api('POST', `/api/v1/yards/${s.yard.id}/threads`, {
      token: s.builder.token,
      body: { title: 'Should we split the schema?', body: 'Opening post.', deliverableId: s.deliverable.id },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const thread = created.body.thread;
    assert.equal(thread.yardId, s.yard.id);
    assert.equal(thread.status, 'open');
    assert.equal(thread.deliverableId, s.deliverable.id);
    assert.equal(thread.deliverableTitle, 'Work object backend');
    assert.equal(thread.createdBy, s.builder.userId);
    assert.equal(thread.createdAt.length > 0, true);
    assert.equal(thread.commentCount, 0);
    assert.equal(thread.resolvedAt, null);
    assert.equal(thread.resolvedBy, null);

    const second = await app.api('POST', `/api/v1/yards/${s.yard.id}/threads`, {
      token: s.owner.token,
      body: { title: 'Release checklist', body: 'Anything missing?' },
    });
    assert.equal(second.status, 201);
    assert.equal(second.body.thread.deliverableId, null);
    assert.equal(second.body.thread.deliverableTitle, null);

    const listed = await app.api('GET', `/api/v1/yards/${s.yard.id}/threads`, { token: s.reviewer.token });
    assert.equal(listed.status, 200);
    assert.deepEqual(listed.body.threads.map((t: any) => t.id), [second.body.thread.id, thread.id], 'newest first');

    const filtered = await app.api(
      'GET',
      `/api/v1/yards/${s.yard.id}/threads?deliverableId=${s.deliverable.id}`,
      { token: s.reviewer.token }
    );
    assert.equal(filtered.status, 200);
    assert.deepEqual(filtered.body.threads.map((t: any) => t.id), [thread.id]);
    const noneResolved = await app.api('GET', `/api/v1/yards/${s.yard.id}/threads?status=resolved`, {
      token: s.reviewer.token,
    });
    assert.deepEqual(noneResolved.body.threads, []);
    const badStatus = await app.api('GET', `/api/v1/yards/${s.yard.id}/threads?status=bogus`, {
      token: s.reviewer.token,
    });
    assert.equal(badStatus.status, 400);
    assert.equal(badStatus.body.error.code, 'invalid_request');
    assert.equal(badStatus.body.error.message, 'status must be one of: open, resolved.');
    const badFilterId = await app.api('GET', `/api/v1/yards/${s.yard.id}/threads?deliverableId=nope`, {
      token: s.reviewer.token,
    });
    assert.equal(badFilterId.status, 400);
    assert.equal(badFilterId.body.error.code, 'validation_failed');

    const c1 = await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.builder.token,
      body: { body: 'First reply.' },
    });
    assert.equal(c1.status, 201, JSON.stringify(c1.body));
    assert.equal(c1.body.comment.threadId, thread.id);
    assert.equal(c1.body.comment.authorUserId, s.builder.userId);
    const c2 = await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.owner.token,
      body: { body: 'Second reply.' },
    });
    assert.equal(c2.status, 201);

    const detail = await app.api('GET', `/api/v1/threads/${thread.id}`, { token: s.reviewer.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.thread.commentCount, 2);
    assert.deepEqual(detail.body.comments.map((c: any) => c.body), ['First reply.', 'Second reply.']);
    assert.deepEqual(detail.body.decisions, []);

    const resolved = await app.api('POST', `/api/v1/threads/${thread.id}/resolve`, { token: s.builder.token });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.body.thread.status, 'resolved');
    assert.equal(resolved.body.thread.resolvedBy, s.builder.userId);
    assert.ok(resolved.body.thread.resolvedAt);

    const refused = await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.builder.token,
      body: { body: 'Too late.' },
    });
    assert.equal(refused.status, 422);
    assert.equal(refused.body.error.code, 'thread_resolved');
    assert.equal(refused.body.error.details.threadId, thread.id);

    // No-op resolve / reopen: return current state, record nothing.
    const beforeNoop = await yardEvents(s.owner.token, s.yard.id);
    const resolveAgain = await app.api('POST', `/api/v1/threads/${thread.id}/resolve`, { token: s.builder.token });
    assert.equal(resolveAgain.status, 200);
    assert.equal(resolveAgain.body.thread.resolvedAt, resolved.body.thread.resolvedAt);
    const reopenOpen = await app.api('POST', `/api/v1/threads/${second.body.thread.id}/reopen`, {
      token: s.builder.token,
    });
    assert.equal(reopenOpen.status, 200);
    assert.equal(reopenOpen.body.thread.status, 'open');
    assert.equal((await yardEvents(s.owner.token, s.yard.id)).length, beforeNoop.length, 'no-op resolve/reopen record no events');

    const reopened = await app.api('POST', `/api/v1/threads/${thread.id}/reopen`, { token: s.builder.token });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.body.thread.status, 'open');
    assert.equal(reopened.body.thread.resolvedAt, null);
    assert.equal(reopened.body.thread.resolvedBy, null);
    const c3 = await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.builder.token,
      body: { body: 'Back open.' },
    });
    assert.equal(c3.status, 201);

    const events = (await yardEvents(s.owner.token, s.yard.id)).filter((e) => e.subjectType === 'thread');
    const chronological = [...events].reverse();
    assert.deepEqual(
      chronological.map((e) => e.verb),
      [
        'thread.created',
        'thread.created',
        'thread.comment_added',
        'thread.comment_added',
        'thread.resolved',
        'thread.reopened',
        'thread.comment_added',
      ]
    );
    assert.ok(chronological.every((e) => e.yardId === s.yard.id && typeof e.actorUserId === 'string'));
    assert.equal(chronological[0].subjectId, thread.id);
    assert.deepEqual(chronological[0].payload, {
      title: 'Should we split the schema?',
      deliverableId: s.deliverable.id,
      deliverableTitle: 'Work object backend',
    });
    assert.deepEqual(chronological[2].payload, { title: 'Should we split the schema?', commentId: c1.body.comment.id });
    assert.deepEqual(chronological[4].payload, { title: 'Should we split the schema?' });

    // Validation boundaries.
    const tooShort = await app.api('POST', `/api/v1/yards/${s.yard.id}/threads`, {
      token: s.builder.token,
      body: { title: 'x', body: 'ok' },
    });
    assert.equal(tooShort.status, 400);
    assert.equal(tooShort.body.error.code, 'validation_failed');
    const unknownKey = await app.api('POST', `/api/v1/yards/${s.yard.id}/threads`, {
      token: s.builder.token,
      body: { title: 'Valid title', body: 'ok', extra: 1 },
    });
    assert.equal(unknownKey.status, 400);
    assert.equal(unknownKey.body.error.code, 'validation_failed');
    const emptyComment = await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.builder.token,
      body: { body: '   ' },
    });
    assert.equal(emptyComment.status, 400);
    assert.equal(emptyComment.body.error.code, 'validation_failed');
    const unknown = await app.api('GET', `/api/v1/threads/${MISSING}`, { token: s.owner.token });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.message, 'Thread not found.');

    // A deliverable from another Yard is refused and leaves no event behind.
    const otherYard = await app.createYard(s.owner.token, s.org.id, 'Other Yard');
    const otherDeliverable = await makeDeliverable(s.owner.token, otherYard.id, 'Elsewhere');
    const countBefore = (await yardEvents(s.owner.token, s.yard.id)).length;
    const badRef = await app.api('POST', `/api/v1/yards/${s.yard.id}/threads`, {
      token: s.builder.token,
      body: { title: 'Bad ref', body: 'ok', deliverableId: otherDeliverable.id },
    });
    assert.equal(badRef.status, 422);
    assert.equal(badRef.body.error.code, 'invalid_reference');
    assert.equal(badRef.body.error.details.field, 'deliverableId');
    assert.equal(badRef.body.error.details.id, otherDeliverable.id);
    assert.equal((await yardEvents(s.owner.token, s.yard.id)).length, countBefore, 'refused write records no event');
  });

  test('threads: permissions, archive lock and tenancy', async () => {
    const s = await makeScene();
    const outsider = await app.register('outsider');
    const thread = await makeThread(s.builder.token, s.yard.id);

    for (const [what, res] of [
      ['reviewer create', await app.api('POST', `/api/v1/yards/${s.yard.id}/threads`, { token: s.reviewer.token, body: { title: 'Nope thread', body: 'x' } })],
      ['reviewer comment', await app.api('POST', `/api/v1/threads/${thread.id}/comments`, { token: s.reviewer.token, body: { body: 'x' } })],
      ['reviewer resolve', await app.api('POST', `/api/v1/threads/${thread.id}/resolve`, { token: s.reviewer.token })],
      ['outsider list', await app.api('GET', `/api/v1/yards/${s.yard.id}/threads`, { token: outsider.token })],
      ['outsider create', await app.api('POST', `/api/v1/yards/${s.yard.id}/threads`, { token: outsider.token, body: { title: 'Outsider thread', body: 'x' } })],
      ['outsider detail', await app.api('GET', `/api/v1/threads/${thread.id}`, { token: outsider.token })],
      ['outsider comment', await app.api('POST', `/api/v1/threads/${thread.id}/comments`, { token: outsider.token, body: { body: 'x' } })],
    ] as const) {
      assert.equal(res.status, 403, `${what}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.error.code, 'forbidden');
    }

    const anonymous = await app.api('GET', `/api/v1/threads/${thread.id}`);
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.body.error.code, 'unauthenticated');
    const anonymousList = await app.api('GET', `/api/v1/yards/${s.yard.id}/threads`);
    assert.equal(anonymousList.status, 401);

    // reviewer reads the list and the detail.
    const read = await app.api('GET', `/api/v1/threads/${thread.id}`, { token: s.reviewer.token });
    assert.equal(read.status, 200);
    assert.equal(read.body.thread.id, thread.id);

    // Another organization can never reach this Yard's threads.
    const otherOwner = await app.register('other-owner');
    const otherOrg = await app.createOrg(otherOwner.token);
    await app.createYard(otherOwner.token, otherOrg.id, 'Foreign Yard');
    const crossList = await app.api('GET', `/api/v1/yards/${s.yard.id}/threads`, { token: otherOwner.token });
    assert.equal(crossList.status, 403);
    const crossDetail = await app.api('GET', `/api/v1/threads/${thread.id}`, { token: otherOwner.token });
    assert.equal(crossDetail.status, 403);
    const crossCreate = await app.api('POST', `/api/v1/yards/${s.yard.id}/threads`, {
      token: otherOwner.token,
      body: { title: 'Cross org thread', body: 'x' },
    });
    assert.equal(crossCreate.status, 403);

    // Archived Yard: reads still work, every thread write is refused.
    const archived = await app.api('POST', `/api/v1/yards/${s.yard.id}/archive`, { token: s.owner.token, body: {} });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));
    const writeBlocked = [
      await app.api('POST', `/api/v1/yards/${s.yard.id}/threads`, { token: s.owner.token, body: { title: 'Archived thread', body: 'x' } }),
      await app.api('POST', `/api/v1/threads/${thread.id}/comments`, { token: s.owner.token, body: { body: 'x' } }),
      await app.api('POST', `/api/v1/threads/${thread.id}/resolve`, { token: s.owner.token }),
    ];
    for (const res of writeBlocked) {
      assert.equal(res.status, 422);
      assert.equal(res.body.error.code, 'yard_archived');
    }
    const readArchived = await app.api('GET', `/api/v1/threads/${thread.id}`, { token: s.reviewer.token });
    assert.equal(readArchived.status, 200);
  });

  test('threads: detail returns the newest 200 comments in order, with the true total', async () => {
    const s = await makeScene();
    const thread = await makeThread(s.builder.token, s.yard.id);
    await app.pool.query(
      `INSERT INTO thread_comments (thread_id, author_user_id, body)
       SELECT $1, $2, 'comment ' || g FROM generate_series(1, 205) AS g`,
      [thread.id, s.builder.userId]
    );
    const detail = await app.api('GET', `/api/v1/threads/${thread.id}`, { token: s.owner.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.thread.commentCount, 205);
    assert.equal(detail.body.comments.length, 200);
    assert.equal(detail.body.comments[0].body, 'comment 6');
    assert.equal(detail.body.comments[199].body, 'comment 205');
  });

  // ----- Documents (OD-33) ---------------------------------------------------

  test('documents: create, optimistic edit, immutable history and events', async () => {
    const s = await makeScene();
    const created = await makeDocument(s.builder.token, s.yard.id);
    const doc = created.document;
    assert.equal(doc.version, 1);
    assert.equal(doc.kind, 'architecture');
    assert.equal(doc.body, 'Version one body.');
    assert.equal(doc.createdBy, s.builder.userId);
    assert.equal(doc.updatedBy, s.builder.userId);
    assert.equal(created.headers.get('etag'), '"v1"');

    // Second document, older in the list once the first is edited.
    const second = await makeDocument(s.owner.token, s.yard.id, { title: 'API runbook', kind: 'runbook', body: 'Runbook body.' });
    const listedBefore = await app.api('GET', `/api/v1/yards/${s.yard.id}/documents`, { token: s.reviewer.token });
    assert.equal(listedBefore.status, 200);
    assert.deepEqual(listedBefore.body.documents.map((d: any) => d.id), [second.document.id, doc.id]);
    assert.equal('body' in listedBefore.body.documents[0], false, 'list rows are summaries without body');

    // If-Match is mandatory.
    const missingHeader = await app.api('PATCH', `/api/v1/documents/${doc.id}`, {
      token: s.builder.token,
      body: { body: 'No header.' },
    });
    assert.equal(missingHeader.status, 422);
    assert.equal(missingHeader.body.error.code, 'precondition_required');

    const edited = await app.api('PATCH', `/api/v1/documents/${doc.id}`, {
      token: s.builder.token,
      headers: { 'If-Match': '"v1"' },
      body: { body: 'Version two body.' },
    });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(edited.body.document.version, 2);
    assert.equal(edited.body.document.body, 'Version two body.');
    assert.equal(edited.body.document.title, 'Architecture notes', 'untouched fields are kept');
    assert.equal(edited.body.document.updatedBy, s.builder.userId);
    assert.equal(edited.headers.get('etag'), '"v2"');

    // Stale If-Match is a conflict carrying the current version.
    const stale = await app.api('PATCH', `/api/v1/documents/${doc.id}`, {
      token: s.owner.token,
      headers: { 'If-Match': '"v1"' },
      body: { title: 'Stale title' },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'version_conflict');
    assert.equal(stale.body.error.details.currentVersion, 2);

    // Empty patch is a bad request; bad kind is a validation failure.
    const emptyPatch = await app.api('PATCH', `/api/v1/documents/${doc.id}`, {
      token: s.builder.token,
      headers: { 'If-Match': '"v2"' },
      body: {},
    });
    assert.equal(emptyPatch.status, 400);
    assert.equal(emptyPatch.body.error.code, 'invalid_request');
    const badKind = await app.api('PATCH', `/api/v1/documents/${doc.id}`, {
      token: s.builder.token,
      headers: { 'If-Match': '"v2"' },
      body: { kind: 'diary' },
    });
    assert.equal(badKind.status, 400);
    assert.equal(badKind.body.error.code, 'validation_failed');
    const badCreateKind = await app.api('POST', `/api/v1/yards/${s.yard.id}/documents`, {
      token: s.builder.token,
      body: { title: 'Diary', kind: 'diary', body: 'x' },
    });
    assert.equal(badCreateKind.status, 400);
    const emptyBody = await app.api('POST', `/api/v1/yards/${s.yard.id}/documents`, {
      token: s.builder.token,
      body: { title: 'Diary', kind: 'note', body: '   ' },
    });
    assert.equal(emptyBody.status, 400);

    // Detail carries the body + version history, newest first.
    const detail = await app.api('GET', `/api/v1/documents/${doc.id}`, { token: s.reviewer.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.document.body, 'Version two body.');
    assert.equal(detail.body.document.version, 2);
    assert.deepEqual(detail.body.versions.map((v: any) => v.version), [2, 1]);
    assert.equal(detail.body.versions[0].createdBy, s.builder.userId);
    assert.equal(detail.body.versions[1].title, 'Architecture notes');
    assert.equal('body' in detail.body.versions[0], false, 'history rows are metadata only');

    // Any version body can be fetched.
    const v1 = await app.api('GET', `/api/v1/documents/${doc.id}/versions/1`, { token: s.reviewer.token });
    assert.equal(v1.status, 200);
    assert.equal(v1.body.version.version, 1);
    assert.equal(v1.body.version.documentId, doc.id);
    assert.equal(v1.body.version.body, 'Version one body.');
    assert.equal(v1.body.version.kind, 'architecture');
    const v2 = await app.api('GET', `/api/v1/documents/${doc.id}/versions/2`, { token: s.reviewer.token });
    assert.equal(v2.body.version.body, 'Version two body.');
    const missingVersion = await app.api('GET', `/api/v1/documents/${doc.id}/versions/9`, { token: s.reviewer.token });
    assert.equal(missingVersion.status, 404);
    assert.equal(missingVersion.body.error.message, 'Document version not found.');
    const badVersion = await app.api('GET', `/api/v1/documents/${doc.id}/versions/abc`, { token: s.reviewer.token });
    assert.equal(badVersion.status, 400);
    assert.equal(badVersion.body.error.code, 'validation_failed');
    const unknownDoc = await app.api('GET', `/api/v1/documents/${MISSING}`, { token: s.reviewer.token });
    assert.equal(unknownDoc.status, 404);
    assert.equal(unknownDoc.body.error.message, 'Document not found.');

    // Kind filter + list ordering after an edit.
    const kindFilter = await app.api('GET', `/api/v1/yards/${s.yard.id}/documents?kind=runbook`, {
      token: s.reviewer.token,
    });
    assert.deepEqual(kindFilter.body.documents.map((d: any) => d.id), [second.document.id]);
    const badKindFilter = await app.api('GET', `/api/v1/yards/${s.yard.id}/documents?kind=diary`, {
      token: s.reviewer.token,
    });
    assert.equal(badKindFilter.status, 400);
    assert.equal(badKindFilter.body.error.code, 'invalid_request');
    assert.equal(
      badKindFilter.body.error.message,
      'kind must be one of: requirements, architecture, api, runbook, handover, note.'
    );

    const events = (await yardEvents(s.owner.token, s.yard.id)).filter((e) => e.subjectType === 'document');
    const chronological = [...events].reverse();
    assert.deepEqual(chronological.map((e) => e.verb), ['document.created', 'document.created', 'document.updated']);
    assert.equal(chronological[0].subjectId, doc.id);
    assert.deepEqual(chronological[0].payload, { title: 'Architecture notes', kind: 'architecture', version: 1 });
    assert.equal(chronological[2].subjectId, doc.id);
    assert.deepEqual(chronological[2].payload, { title: 'Architecture notes', version: 2, fields: ['body'] });
    assert.ok(chronological.every((e) => e.yardId === s.yard.id && typeof e.actorUserId === 'string'));
  });

  test('documents: no-op saves do not bump the version, concurrent edits conflict, history is append-only', async () => {
    const s = await makeScene();
    const { document: doc } = await makeDocument(s.builder.token, s.yard.id);

    // No-op: identical fields → same version, no new history row, no event.
    const eventsBefore = (await yardEvents(s.owner.token, s.yard.id)).length;
    const noop = await app.api('PATCH', `/api/v1/documents/${doc.id}`, {
      token: s.builder.token,
      headers: { 'If-Match': '"v1"' },
      body: { title: 'Architecture notes', body: 'Version one body.' },
    });
    assert.equal(noop.status, 200);
    assert.equal(noop.body.document.version, 1);
    assert.equal(noop.headers.get('etag'), '"v1"');
    const rowsAfterNoop = await app.pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM document_versions WHERE document_id = $1',
      [doc.id]
    );
    assert.equal(rowsAfterNoop.rows[0]!.n, 1);
    assert.equal((await yardEvents(s.owner.token, s.yard.id)).length, eventsBefore, 'no-op edit records no event');

    // Two writers hold v1: the first wins, the second conflicts.
    const first = await app.api('PATCH', `/api/v1/documents/${doc.id}`, {
      token: s.builder.token,
      headers: { 'If-Match': '"v1"' },
      body: { title: 'Renamed title' },
    });
    assert.equal(first.status, 200);
    assert.equal(first.body.document.version, 2);
    const second = await app.api('PATCH', `/api/v1/documents/${doc.id}`, {
      token: s.owner.token,
      headers: { 'If-Match': '"v1"' },
      body: { body: 'Lost update.' },
    });
    assert.equal(second.status, 409);
    assert.equal(second.body.error.code, 'version_conflict');
    assert.equal(second.body.error.details.currentVersion, 2);
    const afterConflict = await app.api('GET', `/api/v1/documents/${doc.id}`, { token: s.owner.token });
    assert.equal(afterConflict.body.document.title, 'Renamed title');
    assert.equal(afterConflict.body.document.body, 'Version one body.');
    const eventsAfterConflict = (await yardEvents(s.owner.token, s.yard.id)).filter((e) => e.subjectType === 'document');
    assert.deepEqual(eventsAfterConflict.map((e) => e.verb), ['document.updated', 'document.created']);
    assert.deepEqual(eventsAfterConflict[0].payload.fields, ['title']);

    // History rows can never be rewritten or deleted.
    const versionRow = await app.pool.query<{ id: string }>(
      'SELECT id FROM document_versions WHERE document_id = $1 ORDER BY version LIMIT 1',
      [doc.id]
    );
    const versionId = versionRow.rows[0]!.id;
    await assert.rejects(
      app.pool.query('UPDATE document_versions SET body = $1 WHERE id = $2', ['tampered', versionId]),
      /append-only/
    );
    await assert.rejects(app.pool.query('DELETE FROM document_versions WHERE id = $1', [versionId]), /append-only/);
    // A second row for an existing version number is impossible even without the API.
    await assert.rejects(
      app.pool.query(
        `INSERT INTO document_versions (document_id, version, title, kind, body, created_by)
         VALUES ($1, 1, 'dup', 'note', 'dup', $2)`,
        [doc.id, s.builder.userId]
      ),
      /duplicate key/
    );
  });

  test('documents: permissions, archive lock, tenancy, and a long history is capped at 50 versions', async () => {
    const s = await makeScene();
    const outsider = await app.register('outsider');
    const { document: doc } = await makeDocument(s.builder.token, s.yard.id);

    const denied: Array<[string, any]> = [
      ['reviewer create', await app.api('POST', `/api/v1/yards/${s.yard.id}/documents`, { token: s.reviewer.token, body: { title: 'Nope doc', kind: 'note', body: 'x' } })],
      ['reviewer edit', await app.api('PATCH', `/api/v1/documents/${doc.id}`, { token: s.reviewer.token, headers: { 'If-Match': '"v1"' }, body: { body: 'x' } })],
      ['outsider list', await app.api('GET', `/api/v1/yards/${s.yard.id}/documents`, { token: outsider.token })],
      ['outsider detail', await app.api('GET', `/api/v1/documents/${doc.id}`, { token: outsider.token })],
      ['outsider version', await app.api('GET', `/api/v1/documents/${doc.id}/versions/1`, { token: outsider.token })],
      ['outsider create', await app.api('POST', `/api/v1/yards/${s.yard.id}/documents`, { token: outsider.token, body: { title: 'Outsider doc', kind: 'note', body: 'x' } })],
    ];
    for (const [what, res] of denied) {
      assert.equal(res.status, 403, `${what}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.error.code, 'forbidden');
    }
    assert.equal((await app.api('GET', `/api/v1/documents/${doc.id}`)).status, 401);
    assert.equal((await app.api('GET', `/api/v1/documents/${doc.id}/versions/1`)).status, 401);
    assert.equal((await app.api('PATCH', `/api/v1/documents/${doc.id}`, { headers: { 'If-Match': '"v1"' }, body: { body: 'x' } })).status, 401);
    // A reviewer reads documents and history.
    assert.equal((await app.api('GET', `/api/v1/documents/${doc.id}`, { token: s.reviewer.token })).status, 200);
    assert.equal((await app.api('GET', `/api/v1/documents/${doc.id}/versions/1`, { token: s.reviewer.token })).status, 200);

    // Another organization cannot touch this document.
    const otherOwner = await app.register('other-owner');
    const otherOrg = await app.createOrg(otherOwner.token);
    await app.createYard(otherOwner.token, otherOrg.id, 'Foreign Yard');
    assert.equal((await app.api('GET', `/api/v1/documents/${doc.id}`, { token: otherOwner.token })).status, 403);
    assert.equal((await app.api('GET', `/api/v1/documents/${doc.id}/versions/1`, { token: otherOwner.token })).status, 403);
    assert.equal(
      (await app.api('PATCH', `/api/v1/documents/${doc.id}`, { token: otherOwner.token, headers: { 'If-Match': '"v1"' }, body: { body: 'x' } })).status,
      403
    );

    // Seeded long history: 55 versions → detail lists newest 50, the rest stay fetchable one by one.
    await app.pool.query(
      `INSERT INTO document_versions (document_id, version, title, kind, body, created_by)
       SELECT $1, g, 'Architecture notes', 'architecture', 'body ' || g, $2 FROM generate_series(2, 55) AS g`,
      [doc.id, s.builder.userId]
    );
    await app.pool.query('UPDATE documents SET version = 55 WHERE id = $1', [doc.id]);
    const detail = await app.api('GET', `/api/v1/documents/${doc.id}`, { token: s.reviewer.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.document.version, 55);
    assert.equal(detail.body.versions.length, 50);
    assert.equal(detail.body.versions[0].version, 55);
    assert.equal(detail.body.versions[49].version, 6);
    const old = await app.api('GET', `/api/v1/documents/${doc.id}/versions/1`, { token: s.reviewer.token });
    assert.equal(old.status, 200);
    assert.equal(old.body.version.body, 'Version one body.');

    // Archived Yard: reads work, writes are refused.
    const archived = await app.api('POST', `/api/v1/yards/${s.yard.id}/archive`, { token: s.owner.token, body: {} });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));
    const blockedCreate = await app.api('POST', `/api/v1/yards/${s.yard.id}/documents`, {
      token: s.owner.token,
      body: { title: 'Archived doc', kind: 'note', body: 'x' },
    });
    assert.equal(blockedCreate.status, 422);
    assert.equal(blockedCreate.body.error.code, 'yard_archived');
    const blockedEdit = await app.api('PATCH', `/api/v1/documents/${doc.id}`, {
      token: s.owner.token,
      headers: { 'If-Match': '"v55"' },
      body: { body: 'Archived edit.' },
    });
    assert.equal(blockedEdit.status, 422);
    assert.equal(blockedEdit.body.error.code, 'yard_archived');
    assert.equal((await app.api('GET', `/api/v1/documents/${doc.id}`, { token: s.reviewer.token })).status, 200);
  });

  // ----- Decisions (OD-34) ---------------------------------------------------

  test('decisions: record with links, supersede in one transaction, two events, filters', async () => {
    const s = await makeScene();
    const thread = await makeThread(s.builder.token, s.yard.id, { title: 'Lock strategy thread' });
    const eventsBefore = (await yardEvents(s.owner.token, s.yard.id)).length;

    const first = await makeDecision(s.builder.token, s.yard.id, {
      title: 'Use advisory locks',
      deliverableId: s.deliverable.id,
      threadId: thread.id,
    });
    assert.equal(first.yardId, s.yard.id);
    assert.equal(first.status, 'active');
    assert.equal(first.deliverableId, s.deliverable.id);
    assert.equal(first.deliverableTitle, 'Work object backend');
    assert.equal(first.sourceThreadId, thread.id);
    assert.equal(first.sourceThreadTitle, 'Lock strategy thread');
    assert.equal(first.supersedesId, null);
    assert.equal(first.supersedesTitle, null);
    assert.equal(first.supersededById, null);
    assert.equal(first.supersededByTitle, null);
    assert.equal(first.createdBy, s.builder.userId);
    assert.equal((await yardEvents(s.owner.token, s.yard.id)).length, eventsBefore + 1, 'one event for one decision');

    // A decision can be superseded; the old row flips to superseded in the same transaction.
    const second = await makeDecision(s.owner.token, s.yard.id, {
      title: 'Use row locks on the yard row',
      rationale: 'Advisory locks are awkward to observe; row locks are visible in the database.',
      deliverableId: s.deliverable.id,
      threadId: thread.id,
      supersedesId: first.id,
    });
    assert.equal(second.status, 'active');
    assert.equal(second.supersedesId, first.id);
    assert.equal(second.supersedesTitle, 'Use advisory locks');

    const listed = await app.api('GET', `/api/v1/yards/${s.yard.id}/decisions`, { token: s.reviewer.token });
    assert.equal(listed.status, 200);
    assert.deepEqual(listed.body.decisions.map((d: any) => d.id), [second.id, first.id], 'newest first');
    const old = listed.body.decisions[1];
    assert.equal(old.status, 'superseded');
    assert.equal(old.supersededById, second.id);
    assert.equal(old.supersededByTitle, 'Use row locks on the yard row');
    assert.equal(listed.body.decisions[0].status, 'active');

    // Thread detail lists the decisions raised from it, oldest first.
    const detail = await app.api('GET', `/api/v1/threads/${thread.id}`, { token: s.reviewer.token });
    assert.deepEqual(detail.body.decisions.map((d: any) => d.id), [first.id, second.id]);

    // Filters.
    const active = await app.api('GET', `/api/v1/yards/${s.yard.id}/decisions?status=active`, { token: s.reviewer.token });
    assert.deepEqual(active.body.decisions.map((d: any) => d.id), [second.id]);
    const superseded = await app.api('GET', `/api/v1/yards/${s.yard.id}/decisions?status=superseded`, { token: s.reviewer.token });
    assert.deepEqual(superseded.body.decisions.map((d: any) => d.id), [first.id]);
    const byDeliverable = await app.api('GET', `/api/v1/yards/${s.yard.id}/decisions?deliverableId=${s.deliverable.id}`, { token: s.reviewer.token });
    assert.equal(byDeliverable.body.decisions.length, 2);
    const badStatus = await app.api('GET', `/api/v1/yards/${s.yard.id}/decisions?status=bogus`, { token: s.reviewer.token });
    assert.equal(badStatus.status, 400);
    assert.equal(badStatus.body.error.code, 'invalid_request');
    assert.equal(badStatus.body.error.message, 'status must be one of: active, superseded.');

    // Both events exist with their payloads.
    const events = (await yardEvents(s.owner.token, s.yard.id)).filter((e) => e.subjectType === 'decision');
    const chronological = [...events].reverse();
    assert.deepEqual(chronological.map((e) => e.verb), ['decision.recorded', 'decision.recorded', 'decision.superseded']);
    assert.equal(chronological[0].subjectId, first.id);
    assert.deepEqual(chronological[0].payload, {
      title: 'Use advisory locks',
      deliverableTitle: 'Work object backend',
      sourceThreadTitle: 'Lock strategy thread',
      supersedesTitle: null,
    });
    assert.equal(chronological[1].subjectId, second.id);
    assert.deepEqual(chronological[1].payload, {
      title: 'Use row locks on the yard row',
      deliverableTitle: 'Work object backend',
      sourceThreadTitle: 'Lock strategy thread',
      supersedesTitle: 'Use advisory locks',
    });
    assert.equal(chronological[2].subjectId, first.id);
    assert.deepEqual(chronological[2].payload, {
      title: 'Use advisory locks',
      supersededBy: second.id,
      supersededByTitle: 'Use row locks on the yard row',
    });
    assert.ok(chronological.every((e) => e.yardId === s.yard.id && typeof e.actorUserId === 'string'));
  });

  test('decisions: superseding an already-superseded decision is refused, bad references are refused, permissions hold', async () => {
    const s = await makeScene();
    const outsider = await app.register('outsider');
    const first = await makeDecision(s.builder.token, s.yard.id);
    const second = await makeDecision(s.builder.token, s.yard.id, {
      title: 'Second decision',
      rationale: 'A better approach came along.',
      supersedesId: first.id,
    });

    const eventsBefore = (await yardEvents(s.owner.token, s.yard.id)).length;
    const again = await app.api('POST', `/api/v1/yards/${s.yard.id}/decisions`, {
      token: s.owner.token,
      body: { title: 'Third decision', rationale: 'Try to supersede the stale one.', supersedesId: first.id },
    });
    assert.equal(again.status, 422);
    assert.equal(again.body.error.code, 'decision_already_superseded');
    assert.equal(again.body.error.details.decisionId, first.id);
    assert.equal((await yardEvents(s.owner.token, s.yard.id)).length, eventsBefore, 'refused supersede records nothing');

    // References outside this Yard are refused with the field named.
    const otherYard = await app.createYard(s.owner.token, s.org.id, 'Other Yard');
    const otherDeliverable = await makeDeliverable(s.owner.token, otherYard.id, 'Elsewhere');
    const otherThread = await makeThread(s.builder.token, otherYard.id, { title: 'Other thread' });
    const otherDecision = await makeDecision(s.builder.token, otherYard.id, { title: 'Other decision' });
    const badRefs: Array<[string, string, Record<string, unknown>]> = [
      ['deliverableId', otherDeliverable.id, { deliverableId: otherDeliverable.id }],
      ['threadId', otherThread.id, { threadId: otherThread.id }],
      ['supersedesId', otherDecision.id, { supersedesId: otherDecision.id }],
    ];
    for (const [field, value, extra] of badRefs) {
      const res = await app.api('POST', `/api/v1/yards/${s.yard.id}/decisions`, {
        token: s.builder.token,
        body: { title: 'Cross yard decision', rationale: 'Should be refused.', ...extra },
      });
      assert.equal(res.status, 422, `${field}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.error.code, 'invalid_reference');
      assert.equal(res.body.error.details.field, field);
      assert.equal(res.body.error.details.id, value);
    }
    assert.equal((await yardEvents(s.owner.token, s.yard.id)).length, eventsBefore, 'refused references record nothing');
    assert.equal((await yardEvents(s.owner.token, otherYard.id)).filter((e) => e.subjectType === 'decision').length, 1);

    // Validation: short rationale, unknown keys.
    const shortRationale = await app.api('POST', `/api/v1/yards/${s.yard.id}/decisions`, {
      token: s.builder.token,
      body: { title: 'Valid title', rationale: 'no' },
    });
    assert.equal(shortRationale.status, 400);
    assert.equal(shortRationale.body.error.code, 'validation_failed');
    const unknownKey = await app.api('POST', `/api/v1/yards/${s.yard.id}/decisions`, {
      token: s.builder.token,
      body: { title: 'Valid title', rationale: 'A sound rationale.', status: 'superseded' },
    });
    assert.equal(unknownKey.status, 400);
    assert.equal(unknownKey.body.error.code, 'validation_failed');
    assert.equal((await yardEvents(s.owner.token, s.yard.id)).length, eventsBefore);

    // Permissions.
    assert.equal(
      (await app.api('POST', `/api/v1/yards/${s.yard.id}/decisions`, { token: s.reviewer.token, body: { title: 'Reviewer decision', rationale: 'Not allowed.' } })).status,
      403
    );
    assert.equal((await app.api('GET', `/api/v1/yards/${s.yard.id}/decisions`, { token: s.reviewer.token })).status, 200);
    assert.equal((await app.api('GET', `/api/v1/yards/${s.yard.id}/decisions`, { token: outsider.token })).status, 403);
    assert.equal(
      (await app.api('POST', `/api/v1/yards/${s.yard.id}/decisions`, { token: outsider.token, body: { title: 'Outsider decision', rationale: 'Not allowed.' } })).status,
      403
    );
    const anonymous = await app.api('GET', `/api/v1/yards/${s.yard.id}/decisions`);
    assert.equal(anonymous.status, 401);
    const otherOwner = await app.register('other-owner');
    const otherOrg = await app.createOrg(otherOwner.token);
    await app.createYard(otherOwner.token, otherOrg.id, 'Foreign Yard');
    assert.equal((await app.api('GET', `/api/v1/yards/${s.yard.id}/decisions`, { token: otherOwner.token })).status, 403);
    assert.equal((await app.api('POST', `/api/v1/yards/${s.yard.id}/decisions`, { token: otherOwner.token, body: { title: 'Foreign decision', rationale: 'Not allowed.' } })).status, 403);

    // Archived Yard refuses recording.
    const archived = await app.api('POST', `/api/v1/yards/${s.yard.id}/archive`, { token: s.owner.token, body: {} });
    assert.equal(archived.status, 200);
    const blocked = await app.api('POST', `/api/v1/yards/${s.yard.id}/decisions`, {
      token: s.owner.token,
      body: { title: 'Archived decision', rationale: 'Should be refused.' },
    });
    assert.equal(blocked.status, 422);
    assert.equal(blocked.body.error.code, 'yard_archived');
    assert.equal((await app.api('GET', `/api/v1/yards/${s.yard.id}/decisions`, { token: s.reviewer.token })).status, 200);
    assert.ok(second.id);
  });

  // ----- Reviews (OD-35) -----------------------------------------------------

  test('reviews: request, comment, approve — decision is terminal and every step is an event', async () => {
    const s = await makeScene();
    const review = await makeReview(s.builder.token, s.yard.id, {
      title: 'Migration review',
      summary: 'Please check the indexes.',
      deliverableId: s.deliverable.id,
    });
    assert.equal(review.status, 'requested');
    assert.equal(review.summary, 'Please check the indexes.');
    assert.equal(review.deliverableId, s.deliverable.id);
    assert.equal(review.deliverableTitle, 'Work object backend');
    assert.equal(review.requestedBy, s.builder.userId);
    assert.equal(review.decidedBy, null);
    assert.equal(review.decidedAt, null);
    assert.equal(review.decisionNote, null);
    assert.equal(review.commentCount, 0);

    const comment = await app.api('POST', `/api/v1/reviews/${review.id}/comments`, {
      token: s.builder.token,
      body: { body: 'Added the index list.' },
    });
    assert.equal(comment.status, 201, JSON.stringify(comment.body));
    assert.equal(comment.body.comment.reviewId, review.id);
    assert.equal(comment.body.comment.authorUserId, s.builder.userId);

    let detail = await app.api('GET', `/api/v1/reviews/${review.id}`, { token: s.reviewer.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.review.commentCount, 1);
    assert.deepEqual(detail.body.comments.map((c: any) => c.body), ['Added the index list.']);

    // Builder cannot decide (supervisor+); self-decision is reserved for owner/admin.
    const builderDecide = await app.api('POST', `/api/v1/reviews/${review.id}/decision`, {
      token: s.builder.token,
      body: { decision: 'approved' },
    });
    assert.equal(builderDecide.status, 403);
    assert.equal(builderDecide.body.error.code, 'forbidden');
    const reviewerDecide = await app.api('POST', `/api/v1/reviews/${review.id}/decision`, {
      token: s.reviewer.token,
      body: { decision: 'approved' },
    });
    assert.equal(reviewerDecide.status, 403);

    const approved = await app.api('POST', `/api/v1/reviews/${review.id}/decision`, {
      token: s.supervisor.token,
      body: { decision: 'approved', note: 'Looks good.' },
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.review.status, 'approved');
    assert.equal(approved.body.review.decidedBy, s.supervisor.userId);
    assert.ok(approved.body.review.decidedAt);
    assert.equal(approved.body.review.decisionNote, 'Looks good.');
    assert.equal(approved.body.review.commentCount, 1);

    // Decided reviews refuse comments and further decisions.
    const lateComment = await app.api('POST', `/api/v1/reviews/${review.id}/comments`, {
      token: s.builder.token,
      body: { body: 'One more thing.' },
    });
    assert.equal(lateComment.status, 422);
    assert.equal(lateComment.body.error.code, 'review_decided');
    assert.equal(lateComment.body.error.details.reviewId, review.id);
    assert.equal(lateComment.body.error.details.status, 'approved');
    const decidedTwice = await app.api('POST', `/api/v1/reviews/${review.id}/decision`, {
      token: s.owner.token,
      body: { decision: 'changes_requested' },
    });
    assert.equal(decidedTwice.status, 409);
    assert.equal(decidedTwice.body.error.code, 'already_decided');
    assert.equal(decidedTwice.body.error.details.status, 'approved');
    detail = await app.api('GET', `/api/v1/reviews/${review.id}`, { token: s.reviewer.token });
    assert.equal(detail.body.review.status, 'approved');

    const events = (await yardEvents(s.owner.token, s.yard.id)).filter((e) => e.subjectType === 'review');
    const chronological = [...events].reverse();
    assert.deepEqual(chronological.map((e) => e.verb), ['review.requested', 'review.comment_added', 'review.approved']);
    assert.equal(chronological[0].subjectId, review.id);
    assert.deepEqual(chronological[0].payload, { title: 'Migration review', deliverableTitle: 'Work object backend' });
    assert.deepEqual(chronological[1].payload, { title: 'Migration review', commentId: comment.body.comment.id });
    assert.deepEqual(chronological[2].payload, { title: 'Migration review', note: 'Looks good.' });
    assert.ok(chronological.every((e) => e.yardId === s.yard.id && typeof e.actorUserId === 'string'));
  });

  test('reviews: changes_requested, self-decision rule, filters, validation, permissions and archive lock', async () => {
    const s = await makeScene();
    const outsider = await app.register('outsider');

    // Self-decision by a supervisor is refused; an owner may decide their own request.
    const own = await makeReview(s.supervisor.token, s.yard.id, { title: 'Supervisor own review' });
    const selfDecide = await app.api('POST', `/api/v1/reviews/${own.id}/decision`, {
      token: s.supervisor.token,
      body: { decision: 'approved' },
    });
    assert.equal(selfDecide.status, 403);
    assert.equal(selfDecide.body.error.message, 'You cannot decide your own review request.');
    const ownerDecides = await app.api('POST', `/api/v1/reviews/${own.id}/decision`, {
      token: s.owner.token,
      body: { decision: 'approved' },
    });
    assert.equal(ownerDecides.status, 200);

    const ownerOwn = await makeReview(s.owner.token, s.yard.id, { title: 'Owner own review' });
    const ownerSelf = await app.api('POST', `/api/v1/reviews/${ownerOwn.id}/decision`, {
      token: s.owner.token,
      body: { decision: 'changes_requested', note: 'Needs work.' },
    });
    assert.equal(ownerSelf.status, 200, JSON.stringify(ownerSelf.body));
    assert.equal(ownerSelf.body.review.status, 'changes_requested');
    assert.equal(ownerSelf.body.review.decisionNote, 'Needs work.');
    const eventsAfterChanges = (await yardEvents(s.owner.token, s.yard.id)).filter((e) => e.subjectType === 'review');
    assert.deepEqual(
      eventsAfterChanges.map((e) => e.verb),
      ['review.changes_requested', 'review.requested', 'review.approved', 'review.requested']
    );
    assert.deepEqual(eventsAfterChanges[0].payload, { title: 'Owner own review', note: 'Needs work.' });

    // Filters.
    const requested = await app.api('GET', `/api/v1/yards/${s.yard.id}/reviews?status=requested`, { token: s.reviewer.token });
    assert.deepEqual(requested.body.reviews, []);
    const approved = await app.api('GET', `/api/v1/yards/${s.yard.id}/reviews?status=approved`, { token: s.reviewer.token });
    assert.deepEqual(approved.body.reviews.map((r: any) => r.id), [own.id]);
    const changes = await app.api('GET', `/api/v1/yards/${s.yard.id}/reviews?status=changes_requested`, { token: s.reviewer.token });
    assert.deepEqual(changes.body.reviews.map((r: any) => r.id), [ownerOwn.id]);
    const all = await app.api('GET', `/api/v1/yards/${s.yard.id}/reviews`, { token: s.reviewer.token });
    assert.deepEqual(all.body.reviews.map((r: any) => r.id), [ownerOwn.id, own.id], 'newest first');
    const badStatus = await app.api('GET', `/api/v1/yards/${s.yard.id}/reviews?status=done`, { token: s.reviewer.token });
    assert.equal(badStatus.status, 400);
    assert.equal(badStatus.body.error.code, 'invalid_request');
    assert.equal(badStatus.body.error.message, 'status must be one of: requested, approved, changes_requested.');
    const badFilter = await app.api('GET', `/api/v1/yards/${s.yard.id}/reviews?deliverableId=nope`, { token: s.reviewer.token });
    assert.equal(badFilter.status, 400);

    // Validation.
    const shortTitle = await app.api('POST', `/api/v1/yards/${s.yard.id}/reviews`, {
      token: s.builder.token,
      body: { title: 'x' },
    });
    assert.equal(shortTitle.status, 400);
    assert.equal(shortTitle.body.error.code, 'validation_failed');
    const badDecision = await app.api('POST', `/api/v1/reviews/${own.id}/decision`, {
      token: s.supervisor.token,
      body: { decision: 'rejected' },
    });
    assert.equal(badDecision.status, 400);
    assert.equal(badDecision.body.error.code, 'validation_failed');
    const longNote = await app.api('POST', `/api/v1/reviews/${own.id}/decision`, {
      token: s.supervisor.token,
      body: { decision: 'approved', note: 'x'.repeat(2001) },
    });
    assert.equal(longNote.status, 400);
    const unknownReview = await app.api('GET', `/api/v1/reviews/${MISSING}`, { token: s.owner.token });
    assert.equal(unknownReview.status, 404);
    assert.equal(unknownReview.body.error.message, 'Review not found.');
    const unknownComment = await app.api('POST', `/api/v1/reviews/${MISSING}/comments`, { token: s.owner.token, body: { body: 'x' } });
    assert.equal(unknownComment.status, 404);
    const unknownDecision = await app.api('POST', `/api/v1/reviews/${MISSING}/decision`, { token: s.owner.token, body: { decision: 'approved' } });
    assert.equal(unknownDecision.status, 404);

    // A deliverable from another Yard is refused.
    const otherYard = await app.createYard(s.owner.token, s.org.id, 'Other Yard');
    const otherDeliverable = await makeDeliverable(s.owner.token, otherYard.id, 'Elsewhere');
    const badRef = await app.api('POST', `/api/v1/yards/${s.yard.id}/reviews`, {
      token: s.builder.token,
      body: { title: 'Bad ref review', deliverableId: otherDeliverable.id },
    });
    assert.equal(badRef.status, 422);
    assert.equal(badRef.body.error.code, 'invalid_reference');
    assert.equal(badRef.body.error.details.field, 'deliverableId');

    // Permissions: reviewer reads + cannot write; builder comments but cannot decide; outsider refused everywhere.
    const pending = await makeReview(s.builder.token, s.yard.id, { title: 'Pending review' });
    assert.equal((await app.api('GET', `/api/v1/reviews/${pending.id}`, { token: s.reviewer.token })).status, 200);
    assert.equal(
      (await app.api('POST', `/api/v1/yards/${s.yard.id}/reviews`, { token: s.reviewer.token, body: { title: 'Reviewer request' } })).status,
      403
    );
    assert.equal(
      (await app.api('POST', `/api/v1/reviews/${pending.id}/comments`, { token: s.reviewer.token, body: { body: 'x' } })).status,
      403
    );
    assert.equal((await app.api('GET', `/api/v1/yards/${s.yard.id}/reviews`, { token: outsider.token })).status, 403);
    assert.equal((await app.api('GET', `/api/v1/reviews/${pending.id}`, { token: outsider.token })).status, 403);
    assert.equal(
      (await app.api('POST', `/api/v1/reviews/${pending.id}/comments`, { token: outsider.token, body: { body: 'x' } })).status,
      403
    );
    assert.equal(
      (await app.api('POST', `/api/v1/reviews/${pending.id}/decision`, { token: outsider.token, body: { decision: 'approved' } })).status,
      403
    );
    assert.equal((await app.api('GET', `/api/v1/reviews/${pending.id}`)).status, 401);
    assert.equal((await app.api('POST', `/api/v1/reviews/${pending.id}/comments`, { body: { body: 'x' } })).status, 401);
    assert.equal((await app.api('POST', `/api/v1/reviews/${pending.id}/decision`, { body: { decision: 'approved' } })).status, 401);
    const otherOwner = await app.register('other-owner');
    const otherOrg = await app.createOrg(otherOwner.token);
    await app.createYard(otherOwner.token, otherOrg.id, 'Foreign Yard');
    assert.equal((await app.api('GET', `/api/v1/yards/${s.yard.id}/reviews`, { token: otherOwner.token })).status, 403);
    assert.equal((await app.api('GET', `/api/v1/reviews/${pending.id}`, { token: otherOwner.token })).status, 403);
    assert.equal(
      (await app.api('POST', `/api/v1/reviews/${pending.id}/decision`, { token: otherOwner.token, body: { decision: 'approved' } })).status,
      403
    );

    // Archived Yard refuses request, comment and decision; reads still work.
    const archived = await app.api('POST', `/api/v1/yards/${s.yard.id}/archive`, { token: s.owner.token, body: {} });
    assert.equal(archived.status, 200);
    for (const res of [
      await app.api('POST', `/api/v1/yards/${s.yard.id}/reviews`, { token: s.owner.token, body: { title: 'Archived review' } }),
      await app.api('POST', `/api/v1/reviews/${pending.id}/comments`, { token: s.owner.token, body: { body: 'x' } }),
      await app.api('POST', `/api/v1/reviews/${pending.id}/decision`, { token: s.owner.token, body: { decision: 'approved' } }),
    ]) {
      assert.equal(res.status, 422);
      assert.equal(res.body.error.code, 'yard_archived');
    }
    assert.equal((await app.api('GET', `/api/v1/reviews/${pending.id}`, { token: s.reviewer.token })).status, 200);
  });

  test('reviews: detail returns the newest 200 comments in order, with the true total', async () => {
    const s = await makeScene();
    const review = await makeReview(s.builder.token, s.yard.id);
    await app.pool.query(
      `INSERT INTO review_comments (review_id, author_user_id, body)
       SELECT $1, $2, 'note ' || g FROM generate_series(1, 205) AS g`,
      [review.id, s.builder.userId]
    );
    const detail = await app.api('GET', `/api/v1/reviews/${review.id}`, { token: s.owner.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.review.commentCount, 205);
    assert.equal(detail.body.comments.length, 200);
    assert.equal(detail.body.comments[0].body, 'note 6');
    assert.equal(detail.body.comments[199].body, 'note 205');
  });

  // ----- Cross-cutting -------------------------------------------------------

  test('reads are never events, the Logbook stays append-only, and new verbs are Yard-scoped only', async () => {
    const s = await makeScene();
    const thread = await makeThread(s.builder.token, s.yard.id);
    const { document: doc } = await makeDocument(s.builder.token, s.yard.id);
    const decision = await makeDecision(s.builder.token, s.yard.id);
    const review = await makeReview(s.builder.token, s.yard.id);

    async function count() {
      const res = await app.pool.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM events WHERE org_id = $1',
        [s.org.id]
      );
      return res.rows[0]!.n;
    }

    const before = await count();
    for (const path of [
      `/api/v1/yards/${s.yard.id}/threads`,
      `/api/v1/threads/${thread.id}`,
      `/api/v1/yards/${s.yard.id}/documents`,
      `/api/v1/documents/${doc.id}`,
      `/api/v1/documents/${doc.id}/versions/1`,
      `/api/v1/yards/${s.yard.id}/decisions`,
      `/api/v1/yards/${s.yard.id}/reviews`,
      `/api/v1/reviews/${review.id}`,
    ]) {
      const res = await app.api('GET', path, { token: s.reviewer.token });
      assert.equal(res.status, 200, `${path}: ${JSON.stringify(res.body)}`);
    }
    // Refused writes record nothing either.
    const refused = await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.reviewer.token,
      body: { body: 'nope' },
    });
    assert.equal(refused.status, 403);
    const stale = await app.api('PATCH', `/api/v1/documents/${doc.id}`, {
      token: s.builder.token,
      headers: { 'If-Match': '"v9"' },
      body: { body: 'x' },
    });
    assert.equal(stale.status, 409);
    assert.equal(await count(), before, 'reads and refused writes record no events');

    // New verbs appear in the Yard Logbook and in the org Logbook's `all` scope, never in `organization` scope.
    const yardLog = await yardEvents(s.owner.token, s.yard.id);
    const verbs = new Set(yardLog.map((e) => e.verb));
    for (const verb of ['thread.created', 'document.created', 'decision.recorded', 'review.requested']) {
      assert.ok(verbs.has(verb), `${verb} is in the Yard Logbook`);
    }
    assert.equal(decision.status, 'active');
    const orgAll = await app.api('GET', `/api/v1/orgs/${s.org.id}/logbook?limit=100`, { token: s.owner.token });
    assert.equal(orgAll.status, 200);
    assert.ok(orgAll.body.events.some((e: any) => e.verb === 'review.requested'));
    const orgOnly = await app.api('GET', `/api/v1/orgs/${s.org.id}/logbook?limit=100&scope=organization`, {
      token: s.owner.token,
    });
    assert.ok(
      orgOnly.body.events.every((e: any) => !['thread', 'document', 'decision', 'review'].includes(e.subjectType)),
      'work-object events are Yard-scoped only'
    );

    // Comment and version history tables are append-only at the database level.
    const comment = await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.builder.token,
      body: { body: 'Append-only check.' },
    });
    assert.equal(comment.status, 201);
    await assert.rejects(
      app.pool.query('UPDATE thread_comments SET body = $1 WHERE id = $2', ['tampered', comment.body.comment.id]),
      /append-only/
    );
    await assert.rejects(app.pool.query('DELETE FROM thread_comments WHERE id = $1', [comment.body.comment.id]), /append-only/);
    const rcomment = await app.api('POST', `/api/v1/reviews/${review.id}/comments`, {
      token: s.builder.token,
      body: { body: 'Review append-only check.' },
    });
    assert.equal(rcomment.status, 201);
    await assert.rejects(
      app.pool.query('UPDATE review_comments SET body = $1 WHERE id = $2', ['tampered', rcomment.body.comment.id]),
      /append-only/
    );
    await assert.rejects(app.pool.query('DELETE FROM review_comments WHERE id = $1', [rcomment.body.comment.id]), /append-only/);
  });
});
