import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setupTestApp, type TestApp } from './helpers.ts';

const fullContract = {
  domainConstraint: 'Within yard scope',
  architecturalBoundary: 'Target module only',
  definitionOfDone: 'All stages done and passing evidence recorded',
};

const MISSING = '00000000-0000-4000-8000-000000000000';

describe('Handover — Yard handovers (M2.5, OD-39)', () => {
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

  async function makeDeliverable(token: string, yardId: string, title: string, stages: string[] = ['Design', 'Build']) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token,
      body: { title, contract: fullContract, stages: stages.map((t) => ({ title: t })) },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  async function setOwner(token: string, deliverable: any, ownerUserId: string | null) {
    const res = await app.api('PUT', `/api/v1/deliverables/${deliverable.id}/owner`, {
      token,
      headers: { 'if-match': `"v${deliverable.version}"` },
      body: { ownerUserId },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  async function addDependency(token: string, deliverable: any, dependsOnId: string) {
    const res = await app.api('POST', `/api/v1/deliverables/${deliverable.id}/dependencies`, {
      token,
      headers: { 'if-match': `"v${deliverable.version}"` },
      body: { dependsOnId },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  async function completeStage(token: string, stageId: string) {
    const res = await app.api('POST', `/api/v1/stages/${stageId}/complete`, { token, body: { completed: true } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }

  async function moveStatus(token: string, deliverableId: string, to: string) {
    const res = await app.api('POST', `/api/v1/deliverables/${deliverableId}/status`, { token, body: { to } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  async function makeScene() {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const supervisor = await member(owner.token, org.id, 'supervisor');
    const builder = await member(owner.token, org.id, 'builder');
    const reviewer = await member(owner.token, org.id, 'reviewer');
    const outsider = await app.register('outsider');
    const yard = await app.createYard(owner.token, org.id, 'Harbor Ops');
    return { owner, org, supervisor, builder, reviewer, outsider, yard };
  }

  async function yardEvents(token: string, yardId: string) {
    const res = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.events as any[];
  }

  async function generate(token: string, yardId: string, body?: Record<string, unknown>) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/handovers`, { token, body });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.handover;
  }

  // ----- Generation and snapshot ----------------------------------------------

  test('generates a structured snapshot from the Yard record, with evidence links, and records handover.generated', async () => {
    const s = await makeScene();
    const { yard } = s;

    // Deliverables: one checks_passing with an owner, one in build blocked by it, one archived.
    const d1 = await makeDeliverable(s.builder.token, yard.id, 'Berth planner API', ['Design', 'Build']);
    await setOwner(s.builder.token, d1, s.builder.userId);
    await completeStage(s.builder.token, d1.stages[0].id);
    await moveStatus(s.builder.token, d1.id, 'executing');
    await moveStatus(s.builder.token, d1.id, 'checks_passing');

    const d2 = await makeDeliverable(s.builder.token, yard.id, 'Exports worker', ['Design', 'Build']);
    await addDependency(s.builder.token, d2, d1.id);
    await moveStatus(s.builder.token, d2.id, 'executing');

    const d3 = await makeDeliverable(s.builder.token, yard.id, 'Legacy importer', ['One']);
    const archived = await app.api('POST', `/api/v1/deliverables/${d3.id}/archive`, {
      token: s.builder.token,
      body: {},
    });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));

    // Evidence: a yard-level GitHub check (has a url) and a manual sign-off on d1 (no url).
    const githubRes = await app.api('POST', `/api/v1/yards/${yard.id}/evidence/github-check`, {
      token: s.builder.token,
      body: { repo: 'vercel/next.js' },
    });
    assert.equal(githubRes.status, 201, JSON.stringify(githubRes.body));
    const githubEvidence = githubRes.body.evidence;
    assert.equal(githubEvidence.url, 'https://github.com/vercel/next.js');

    const signoffRes = await app.api('POST', `/api/v1/yards/${yard.id}/evidence/manual-signoff`, {
      token: s.owner.token,
      body: { deliverableId: d1.id, note: 'Checked the berth planner by hand against the brief.' },
    });
    assert.equal(signoffRes.status, 201, JSON.stringify(signoffRes.body));
    const signoff = signoffRes.body.evidence;

    // Work objects: one open thread (with a reply) and one resolved; two documents
    // including a hand-written handover note; one active decision (the other
    // superseded); one requested review (the other approved).
    const thread = (
      await app.api('POST', `/api/v1/yards/${yard.id}/threads`, {
        token: s.builder.token,
        body: { title: 'Signed URLs for uploads?', body: 'Should uploads use signed URLs?', deliverableId: d2.id },
      })
    ).body.thread;
    const reply = await app.api('POST', `/api/v1/threads/${thread.id}/comments`, {
      token: s.owner.token,
      body: { body: 'Yes — short-lived signed URLs.' },
    });
    assert.equal(reply.status, 201, JSON.stringify(reply.body));

    const resolvedThread = (
      await app.api('POST', `/api/v1/yards/${yard.id}/threads`, {
        token: s.builder.token,
        body: { title: 'Resolved question', body: 'Already answered.' },
      })
    ).body.thread;
    const resolved = await app.api('POST', `/api/v1/threads/${resolvedThread.id}/resolve`, { token: s.builder.token });
    assert.equal(resolved.status, 200, JSON.stringify(resolved.body));

    const runbook = (
      await app.api('POST', `/api/v1/yards/${yard.id}/documents`, {
        token: s.builder.token,
        body: { title: 'Runbook: exports', kind: 'runbook', body: 'How to restart the exports worker.' },
      })
    ).body.document;
    const writtenNote = (
      await app.api('POST', `/api/v1/yards/${yard.id}/documents`, {
        token: s.owner.token,
        body: { title: 'Handover note: what to watch first', kind: 'handover', body: 'The exports queue is the risk.' },
      })
    ).body.document;

    const firstDecision = (
      await app.api('POST', `/api/v1/yards/${yard.id}/decisions`, {
        token: s.builder.token,
        body: {
          title: 'Use Postgres advisory locks',
          rationale: 'Serialise migrations without a separate lock service.',
          deliverableId: d1.id,
          threadId: thread.id,
        },
      })
    ).body.decision;
    const secondDecision = (
      await app.api('POST', `/api/v1/yards/${yard.id}/decisions`, {
        token: s.builder.token,
        body: {
          title: 'Use one advisory lock key for all migrations',
          rationale: 'One key is simpler to reason about.',
          deliverableId: d1.id,
          supersedesId: firstDecision.id,
        },
      })
    ).body.decision;
    assert.equal(secondDecision.status, 'active');

    const openReview = (
      await app.api('POST', `/api/v1/yards/${yard.id}/reviews`, {
        token: s.builder.token,
        body: { title: 'Schema review', summary: 'Please review the migration.', deliverableId: d2.id },
      })
    ).body.review;
    const decidedReview = (
      await app.api('POST', `/api/v1/yards/${yard.id}/reviews`, {
        token: s.builder.token,
        body: { title: 'Old review', summary: 'Already decided.' },
      })
    ).body.review;
    const decided = await app.api('POST', `/api/v1/reviews/${decidedReview.id}/decision`, {
      token: s.supervisor.token,
      body: { decision: 'approved', note: 'Looks good.' },
    });
    assert.equal(decided.status, 200, JSON.stringify(decided.body));

    const eventsBefore = await yardEvents(s.owner.token, yard.id);
    const latestBefore = eventsBefore[0];

    const handover = await generate(s.builder.token, yard.id, { note: '  Next owner: start with the exports worker.  ' });

    // Envelope
    assert.equal(handover.yardId, yard.id);
    assert.equal(handover.note, 'Next owner: start with the exports worker.');
    assert.equal(handover.generatedBy, s.builder.userId);
    assert.equal(handover.generatedByName, 'builder');
    assert.equal(typeof handover.createdAt, 'string');

    const snap = handover.snapshot;
    assert.equal(snap.yard.id, yard.id);
    assert.equal(snap.yard.name, 'Harbor Ops');
    assert.equal(snap.yard.slug, yard.slug);
    assert.equal(snap.yard.productBrief, yard.productBrief);
    assert.equal(snap.yard.status, 'in_dry_dock');
    assert.equal(snap.yard.archivedAt, null);

    // Counts and momentum cover the whole active record, archived included in its own total.
    assert.equal(snap.counts.deliverables, 2);
    assert.deepEqual(snap.counts.deliverablesByStatus, { scoped: 0, executing: 1, checks_passing: 1, verified: 0 });
    assert.equal(snap.counts.archivedDeliverables, 1);
    assert.equal(snap.counts.evidence, 2);
    assert.equal(snap.counts.activeDecisions, 1);
    assert.equal(snap.counts.openThreads, 1);
    assert.equal(snap.counts.requestedReviews, 1);
    assert.equal(snap.counts.documents, 2);
    assert.equal(snap.counts.logbookEvents, eventsBefore.length);
    assert.equal(snap.momentum.totalDeliverables, 2);
    assert.equal(snap.momentum.checksPassingCount, 1);
    assert.equal(snap.momentum.inBuildCount, 1);
    assert.equal(snap.momentum.stepsDone, 1);
    assert.equal(snap.momentum.stepsTotal, 4);

    // Deliverables: active only, position order, owner, stages, progress, review state, blockers.
    assert.deepEqual(snap.deliverables.map((d: any) => d.id), [d1.id, d2.id]);
    const [h1, h2] = snap.deliverables;
    assert.equal(h1.title, 'Berth planner API');
    assert.equal(h1.status, 'checks_passing');
    assert.deepEqual(h1.owner, { userId: s.builder.userId, name: 'builder', email: s.builder.email });
    assert.deepEqual(h1.contract, fullContract);
    assert.deepEqual(
      h1.stages.map((st: any) => ({ title: st.title, completed: st.completed })),
      [
        { title: 'Design', completed: true },
        { title: 'Build', completed: false },
      ]
    );
    assert.equal(h1.stages[0].completedAt !== null, true);
    assert.equal(h1.stages[1].completedAt, null);
    assert.deepEqual(h1.progress, { completed: 1, total: 2 });
    assert.equal(h1.reviewState, 'evidence_on_record');
    assert.equal(h1.blocked, false);
    assert.deepEqual(h1.dependsOn, []);
    assert.deepEqual(h1.blockedBy, []);
    assert.equal(h1.evidence.length, 1);
    assert.deepEqual(h1.evidence[0], {
      evidenceId: signoff.id,
      deliverableId: d1.id,
      kind: 'manual_signoff',
      source: 'manual',
      externalRef: d1.id,
      url: null,
      observedAt: signoff.observedAt,
    });

    assert.equal(h2.title, 'Exports worker');
    assert.equal(h2.status, 'executing');
    assert.equal(h2.owner, null);
    assert.deepEqual(h2.progress, { completed: 0, total: 2 });
    assert.equal(h2.reviewState, 'not_in_review');
    assert.equal(h2.blocked, true);
    assert.deepEqual(h2.dependsOn, [{ id: d1.id, title: 'Berth planner API', status: 'checks_passing' }]);
    assert.deepEqual(h2.blockedBy, [{ id: d1.id, title: 'Berth planner API', status: 'checks_passing' }]);
    assert.deepEqual(h2.evidence, []);

    // Evidence links: both rows, each keeping its own evidence id and url.
    assert.equal(snap.evidence.length, 2);
    const githubLink = snap.evidence.find((l: any) => l.evidenceId === githubEvidence.id);
    assert.deepEqual(githubLink, {
      evidenceId: githubEvidence.id,
      deliverableId: null,
      kind: 'github_repo',
      source: 'github',
      externalRef: 'vercel/next.js',
      url: 'https://github.com/vercel/next.js',
      observedAt: githubEvidence.observedAt,
    });
    const signoffLink = snap.evidence.find((l: any) => l.evidenceId === signoff.id);
    assert.equal(signoffLink.deliverableId, d1.id);
    assert.equal(signoffLink.kind, 'manual_signoff');
    assert.equal(signoffLink.url, null);

    // Decisions: active only (the superseded first decision is history, not a standing decision).
    assert.equal(snap.decisions.length, 1);
    assert.equal(snap.decisions[0].id, secondDecision.id);
    assert.equal(snap.decisions[0].title, 'Use one advisory lock key for all migrations');
    assert.equal(snap.decisions[0].deliverableId, d1.id);
    assert.equal(snap.decisions[0].deliverableTitle, 'Berth planner API');
    assert.equal(snap.decisions[0].sourceThreadId, null);
    assert.deepEqual(snap.decisions[0].createdBy, { userId: s.builder.userId, name: 'builder' });

    // Threads: open only, with reply count.
    assert.equal(snap.threads.length, 1);
    assert.equal(snap.threads[0].id, thread.id);
    assert.equal(snap.threads[0].title, 'Signed URLs for uploads?');
    assert.equal(snap.threads[0].deliverableId, d2.id);
    assert.equal(snap.threads[0].deliverableTitle, 'Exports worker');
    assert.equal(snap.threads[0].commentCount, 1);
    assert.deepEqual(snap.threads[0].createdBy, { userId: s.builder.userId, name: 'builder' });

    // Reviews: requested only.
    assert.equal(snap.reviews.length, 1);
    assert.equal(snap.reviews[0].id, openReview.id);
    assert.equal(snap.reviews[0].title, 'Schema review');
    assert.equal(snap.reviews[0].summary, 'Please review the migration.');
    assert.equal(snap.reviews[0].deliverableId, d2.id);
    assert.equal(snap.reviews[0].deliverableTitle, 'Exports worker');
    assert.deepEqual(snap.reviews[0].requestedBy, { userId: s.builder.userId, name: 'builder' });

    // Documents: every kind, newest first, including the hand-written handover note.
    assert.equal(snap.documents.length, 2);
    assert.equal(snap.documents[0].id, writtenNote.id);
    assert.equal(snap.documents[0].kind, 'handover');
    assert.equal(snap.documents[0].version, 1);
    assert.deepEqual(snap.documents[0].updatedBy, { userId: s.owner.userId, name: 'owner' });
    assert.equal(snap.documents[1].id, runbook.id);
    assert.equal(snap.documents[1].kind, 'runbook');

    assert.deepEqual(snap.truncated, {
      deliverables: false,
      evidence: false,
      decisions: false,
      threads: false,
      reviews: false,
      documents: false,
    });

    // Logbook cursor: taken just before the generation event is written.
    assert.deepEqual(snap.logbook, {
      eventCount: eventsBefore.length,
      latestEventId: latestBefore.id,
      latestEventAt: latestBefore.createdAt,
    });

    // The generation is one Logbook event, in the same transaction as the row.
    const eventsAfter = await yardEvents(s.owner.token, yard.id);
    assert.equal(eventsAfter.length, eventsBefore.length + 1);
    const recorded = eventsAfter[0];
    assert.equal(recorded.verb, 'handover.generated');
    assert.equal(recorded.subjectType, 'handover');
    assert.equal(recorded.subjectId, handover.id);
    assert.equal(recorded.actorUserId, s.builder.userId);
    assert.deepEqual(recorded.payload, {
      hasNote: true,
      deliverables: 2,
      evidenceLinks: 2,
      logbookEventId: latestBefore.id,
    });
    assert.equal(recorded.id > latestBefore.id, true);

    // Reads: detail returns the same snapshot to a reviewer; list returns summaries.
    const detail = await app.api('GET', `/api/v1/handovers/${handover.id}`, { token: s.reviewer.token });
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    assert.deepEqual(detail.body.handover, handover);

    const listed = await app.api('GET', `/api/v1/yards/${yard.id}/handovers`, { token: s.reviewer.token });
    assert.equal(listed.status, 200, JSON.stringify(listed.body));
    assert.equal(listed.body.handovers.length, 1);
    const summary = listed.body.handovers[0];
    assert.equal('snapshot' in summary, false);
    assert.deepEqual(summary, {
      id: handover.id,
      yardId: yard.id,
      note: handover.note,
      generatedBy: s.builder.userId,
      generatedByName: 'builder',
      createdAt: handover.createdAt,
      counts: snap.counts,
      logbook: snap.logbook,
    });

    // Reads record no events: the Logbook still holds exactly the one generation event.
    const eventsAfterReads = await yardEvents(s.owner.token, yard.id);
    assert.equal(eventsAfterReads.length, eventsAfter.length);
  });

  // ----- Immutability and successive snapshots ---------------------------------

  test('handovers are immutable snapshots: later changes never rewrite them, and a new handover is a new row', async () => {
    const s = await makeScene();
    const { yard } = s;

    const d1 = await makeDeliverable(s.builder.token, yard.id, 'Berth planner API', ['Design']);
    const first = await generate(s.builder.token, yard.id);
    assert.equal(first.note, '');
    assert.equal(first.snapshot.deliverables.length, 1);
    assert.deepEqual(first.snapshot.counts.deliverablesByStatus, {
      scoped: 1,
      executing: 0,
      checks_passing: 0,
      verified: 0,
    });

    // Move the record on: complete the stage, advance status, add a deliverable and a decision.
    await completeStage(s.builder.token, d1.stages[0].id);
    await moveStatus(s.builder.token, d1.id, 'executing');
    await makeDeliverable(s.builder.token, yard.id, 'Exports worker', ['One']);
    const decision = await app.api('POST', `/api/v1/yards/${yard.id}/decisions`, {
      token: s.builder.token,
      body: { title: 'Keep the exports worker separate', rationale: 'Independent failure domain.' },
    });
    assert.equal(decision.status, 201, JSON.stringify(decision.body));

    const second = await generate(s.builder.token, yard.id, { note: 'Second look.' });
    assert.notEqual(second.id, first.id);
    assert.equal(second.snapshot.counts.deliverables, 2);
    assert.equal(second.snapshot.decisions.length, 1);
    assert.equal(second.snapshot.deliverables[0].progress.completed, 1);
    assert.equal(second.snapshot.logbook.latestEventId! > first.snapshot.logbook.latestEventId!, true);

    // The first handover still reads exactly as it was generated.
    const firstAgain = await app.api('GET', `/api/v1/handovers/${first.id}`, { token: s.owner.token });
    assert.equal(firstAgain.status, 200);
    assert.deepEqual(firstAgain.body.handover, first);

    // List is newest first and honours limit.
    const all = await app.api('GET', `/api/v1/yards/${yard.id}/handovers`, { token: s.reviewer.token });
    assert.deepEqual(all.body.handovers.map((h: any) => h.id), [second.id, first.id]);
    const limited = await app.api('GET', `/api/v1/yards/${yard.id}/handovers?limit=1`, { token: s.reviewer.token });
    assert.deepEqual(limited.body.handovers.map((h: any) => h.id), [second.id]);
    const fallback = await app.api('GET', `/api/v1/yards/${yard.id}/handovers?limit=0`, { token: s.reviewer.token });
    assert.deepEqual(fallback.body.handovers.map((h: any) => h.id), [second.id, first.id]);
    const junk = await app.api('GET', `/api/v1/yards/${yard.id}/handovers?limit=abc`, { token: s.reviewer.token });
    assert.deepEqual(junk.body.handovers.map((h: any) => h.id), [second.id, first.id]);

    // Two generations, two Logbook events.
    const events = await yardEvents(s.owner.token, yard.id);
    const generations = events.filter((e) => e.verb === 'handover.generated');
    assert.deepEqual(
      generations.map((e) => e.subjectId),
      [second.id, first.id]
    );

    // The table is append-only at the database level (same guard as comment and version rows).
    await assert.rejects(
      app.pool.query('UPDATE handovers SET note = $2 WHERE id = $1', [first.id, 'rewritten']),
      /handovers is append-only/
    );
    await assert.rejects(app.pool.query('DELETE FROM handovers WHERE id = $1', [first.id]), /handovers is append-only/);
    const untouched = await app.pool.query('SELECT note, snapshot FROM handovers WHERE id = $1', [first.id]);
    assert.equal(untouched.rowCount, 1);
    assert.equal(untouched.rows[0].note, '');
  });

  // ----- Permissions, archive lock, tenancy ------------------------------------

  test('permissions: builder+ generates, reviewer+ reads; anonymous, reviewer, outsider, unknown and archived are refused as specified', async () => {
    const s = await makeScene();
    const { yard } = s;
    await makeDeliverable(s.builder.token, yard.id, 'Berth planner API', ['Design']);

    const generated = await generate(s.builder.token, yard.id, { note: 'Builder handover.' });
    // supervisor and owner are above builder and may generate too.
    const bySupervisor = await generate(s.supervisor.token, yard.id);
    const byOwner = await generate(s.owner.token, yard.id);
    assert.equal(bySupervisor.snapshot.counts.deliverables, 1);
    assert.equal(byOwner.snapshot.counts.deliverables, 1);

    // Anonymous: 401 on every handover route.
    for (const [method, path] of [
      ['POST', `/api/v1/yards/${yard.id}/handovers`],
      ['GET', `/api/v1/yards/${yard.id}/handovers`],
      ['GET', `/api/v1/handovers/${generated.id}`],
    ] as const) {
      const res = await app.api(method, path, method === 'POST' ? { body: {} } : {});
      assert.equal(res.status, 401, `${method} ${path}`);
      assert.equal(res.body.error.code, 'unauthenticated');
    }

    // Reviewer reads but cannot generate.
    for (const [method, path] of [
      ['GET', `/api/v1/yards/${yard.id}/handovers`],
      ['GET', `/api/v1/handovers/${generated.id}`],
    ] as const) {
      const res = await app.api(method, path, { token: s.reviewer.token });
      assert.equal(res.status, 200, `${method} ${path}`);
    }
    const reviewerPost = await app.api('POST', `/api/v1/yards/${yard.id}/handovers`, {
      token: s.reviewer.token,
      body: {},
    });
    assert.equal(reviewerPost.status, 403);
    assert.equal(reviewerPost.body.error.code, 'forbidden');
    assert.equal(reviewerPost.body.error.message, 'This action requires the builder role or higher.');

    // Outsider: 403 on generate, list and detail.
    const outsiderPost = await app.api('POST', `/api/v1/yards/${yard.id}/handovers`, { token: s.outsider.token, body: {} });
    assert.equal(outsiderPost.status, 403);
    assert.equal(outsiderPost.body.error.code, 'forbidden');
    const outsiderList = await app.api('GET', `/api/v1/yards/${yard.id}/handovers`, { token: s.outsider.token });
    assert.equal(outsiderList.status, 403);
    assert.equal(outsiderList.body.error.message, 'You are not a member of this organization.');
    const outsiderDetail = await app.api('GET', `/api/v1/handovers/${generated.id}`, { token: s.outsider.token });
    assert.equal(outsiderDetail.status, 403);
    assert.equal(outsiderDetail.body.error.code, 'forbidden');

    // Unknown and malformed ids.
    const unknownYard = await app.api('GET', `/api/v1/yards/${MISSING}/handovers`, { token: s.owner.token });
    assert.equal(unknownYard.status, 404);
    assert.equal(unknownYard.body.error.code, 'not_found');
    const unknownYardPost = await app.api('POST', `/api/v1/yards/${MISSING}/handovers`, { token: s.owner.token, body: {} });
    assert.equal(unknownYardPost.status, 404);
    const unknownHandover = await app.api('GET', `/api/v1/handovers/${MISSING}`, { token: s.owner.token });
    assert.equal(unknownHandover.status, 404);
    assert.equal(unknownHandover.body.error.message, 'Handover not found.');
    const malformed = await app.api('GET', '/api/v1/handovers/not-a-uuid', { token: s.owner.token });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, 'validation_failed');

    // Archived Yard: read-only for generation, still readable.
    const parked = await app.api('POST', `/api/v1/yards/${yard.id}/archive`, { token: s.owner.token, body: {} });
    assert.equal(parked.status, 200, JSON.stringify(parked.body));
    const before = await yardEvents(s.owner.token, yard.id);
    const refused = await app.api('POST', `/api/v1/yards/${yard.id}/handovers`, {
      token: s.builder.token,
      body: { note: 'Should not be written.' },
    });
    assert.equal(refused.status, 422);
    assert.equal(refused.body.error.code, 'yard_archived');
    const after = await yardEvents(s.owner.token, yard.id);
    assert.equal(after.length, before.length, 'a refused generation writes nothing');
    const stillListed = await app.api('GET', `/api/v1/yards/${yard.id}/handovers`, { token: s.reviewer.token });
    assert.equal(stillListed.status, 200);
    assert.deepEqual(
      stillListed.body.handovers.map((h: any) => h.id),
      [byOwner.id, bySupervisor.id, generated.id]
    );
    const stillReadable = await app.api('GET', `/api/v1/handovers/${generated.id}`, { token: s.reviewer.token });
    assert.equal(stillReadable.status, 200);
    // The snapshot is frozen from before the archive — generating one while archived is refused.
    assert.equal(stillReadable.body.handover.snapshot.yard.archivedAt, null);
  });

  test('tenancy: a handover belongs to one Yard and one organization — other organizations cannot see or generate it', async () => {
    const a = await makeScene();
    await makeDeliverable(a.builder.token, a.yard.id, 'Yard A deliverable', ['Design']);
    const hA = await generate(a.builder.token, a.yard.id, { note: 'Org A handover.' });

    const ownerB = await app.register('owner-b');
    const orgB = await app.createOrg(ownerB.token);
    const builderB = await member(ownerB.token, orgB.id, 'builder');
    const yardB = await app.createYard(ownerB.token, orgB.id, 'Other Harbor');
    const hB = await generate(builderB.token, yardB.id);

    // A member of org A (even the owner) cannot read or generate in org B's Yard.
    const list = await app.api('GET', `/api/v1/yards/${yardB.id}/handovers`, { token: a.owner.token });
    assert.equal(list.status, 403);
    assert.equal(list.body.error.code, 'forbidden');
    const detail = await app.api('GET', `/api/v1/handovers/${hB.id}`, { token: a.owner.token });
    assert.equal(detail.status, 403);
    assert.equal(detail.body.error.code, 'forbidden');
    const post = await app.api('POST', `/api/v1/yards/${yardB.id}/handovers`, { token: a.owner.token, body: {} });
    assert.equal(post.status, 403);

    // And the other way round: org B cannot see org A's handover.
    const reverse = await app.api('GET', `/api/v1/handovers/${hA.id}`, { token: ownerB.token });
    assert.equal(reverse.status, 403);
    const reverseList = await app.api('GET', `/api/v1/yards/${a.yard.id}/handovers`, { token: ownerB.token });
    assert.equal(reverseList.status, 403);

    // Each Yard lists only its own handovers.
    const listA = await app.api('GET', `/api/v1/yards/${a.yard.id}/handovers`, { token: a.owner.token });
    assert.deepEqual(listA.body.handovers.map((h: any) => h.id), [hA.id]);
    const listB = await app.api('GET', `/api/v1/yards/${yardB.id}/handovers`, { token: ownerB.token });
    assert.deepEqual(listB.body.handovers.map((h: any) => h.id), [hB.id]);
  });

  // ----- Validation and bounds -------------------------------------------------

  test('validation: note bounds, strict body, and empty or missing bodies', async () => {
    const s = await makeScene();
    const { yard } = s;

    const tooLong = await app.api('POST', `/api/v1/yards/${yard.id}/handovers`, {
      token: s.builder.token,
      body: { note: 'x'.repeat(4001) },
    });
    assert.equal(tooLong.status, 400);
    assert.equal(tooLong.body.error.code, 'validation_failed');

    const wrongType = await app.api('POST', `/api/v1/yards/${yard.id}/handovers`, {
      token: s.builder.token,
      body: { note: 42 },
    });
    assert.equal(wrongType.status, 400);

    const unknownKey = await app.api('POST', `/api/v1/yards/${yard.id}/handovers`, {
      token: s.builder.token,
      body: { note: 'Fine.', snapshot: { forged: true } },
    });
    assert.equal(unknownKey.status, 400);
    assert.equal(unknownKey.body.error.code, 'validation_failed');

    // Blank notes are stored as '' — the snapshot is the structured part either way.
    const blank = await generate(s.builder.token, yard.id, { note: '   ' });
    assert.equal(blank.note, '');
    const noBody = await generate(s.builder.token, yard.id);
    assert.equal(noBody.note, '');
    // Exactly at the limit is accepted.
    const atLimit = await generate(s.builder.token, yard.id, { note: 'y'.repeat(4000) });
    assert.equal(atLimit.note.length, 4000);

    const events = await yardEvents(s.owner.token, yard.id);
    const generations = events.filter((e) => e.verb === 'handover.generated');
    assert.equal(generations.length, 3, 'refused requests wrote no events');
    assert.deepEqual(
      generations.map((e) => e.payload.hasNote),
      [true, false, false]
    );
    assert.equal(generations[0].subjectId, atLimit.id);
    assert.equal(generations[1].subjectId, noBody.id);
    assert.equal(generations[2].subjectId, blank.id);
  });

  test('bounded snapshot lists: 51 active decisions list 50 with the true total and truncated flag', async () => {
    const s = await makeScene();
    const { yard } = s;
    for (let i = 1; i <= 51; i += 1) {
      const res = await app.api('POST', `/api/v1/yards/${yard.id}/decisions`, {
        token: s.builder.token,
        body: { title: `Decision ${i}`, rationale: `Rationale for decision ${i}.` },
      });
      assert.equal(res.status, 201, JSON.stringify(res.body));
    }
    const handover = await generate(s.builder.token, yard.id);
    const snap = handover.snapshot;
    assert.equal(snap.counts.activeDecisions, 51);
    assert.equal(snap.decisions.length, 50);
    assert.equal(snap.truncated.decisions, true);
    // Newest first: decision 51 is first, decision 2 is last; decision 1 fell off the list.
    assert.equal(snap.decisions[0].title, 'Decision 51');
    assert.equal(snap.decisions[49].title, 'Decision 2');
    assert.equal(snap.truncated.threads, false);
    assert.equal(snap.truncated.reviews, false);
    assert.equal(snap.truncated.documents, false);
    assert.equal(snap.truncated.evidence, false);
    assert.equal(snap.truncated.deliverables, false);
  });
});
