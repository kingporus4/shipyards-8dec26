import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setupTestApp, waitForRun, type TestApp } from './helpers.ts';

describe('Spine — day-one flow end to end', () => {
  let app: TestApp;
  let founder: { token: string; userId: string; email: string };
  let supervisor: { token: string; userId: string; email: string };
  let builder: { token: string; userId: string; email: string };
  let orgId: string;
  let yardId: string;

  before(async () => {
    app = await setupTestApp();
  });

  after(async () => {
    await app.close();
  });

  test('health and meta report real state', async () => {
    const health = await app.api('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');
    assert.equal(health.body.name, 'ShipYards Platform');
    assert.equal(health.body.db.ok, true);
    assert.equal(health.body.ai.configured, true);
    assert.equal(health.body.ai.provider, 'stub');
    assert.ok(health.headers.get('x-request-id'));

    const meta = await app.api('GET', '/api/v1/meta');
    assert.equal(meta.status, 200);
    assert.deepEqual(meta.body.modules, ['helm', 'keel', 'foundry', 'evidence', 'logbook', 'wardroom']);
    assert.equal(meta.body.api, 'v1');
    assert.equal(meta.body.capabilities.ai.available, true);

    const missing = await app.api('GET', '/api/v1/nope');
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, 'not_found');
  });

  test('idea → org → yard → agent draft → approval → build → audit → verified → evidence → logbook', async () => {
    founder = await app.register('founder');
    supervisor = await app.register('supervisor');
    builder = await app.register('builder');

    const orgRes = await app.api('POST', '/api/v1/orgs', {
      token: founder.token,
      body: { name: 'Northwind Studios', slug: `northwind-${Date.now()}` },
    });
    assert.equal(orgRes.status, 201);
    orgId = orgRes.body.organization.id;
    assert.equal((await app.addMember(founder.token, orgId, supervisor.email, 'supervisor')).status, 201);
    assert.equal((await app.addMember(founder.token, orgId, builder.email, 'builder')).status, 201);

    const yardRes = await app.api('POST', `/api/v1/orgs/${orgId}/yards`, {
      token: builder.token,
      body: { name: 'PropPulse AI', productBrief: 'AI deal underwriting for independent real-estate brokers.' },
    });
    assert.equal(yardRes.status, 201);
    yardId = yardRes.body.yard.id;
    assert.equal(yardRes.body.yard.slug, 'proppulse-ai');

    // 1 — agent drafts a deliverable; approval gate holds.
    const draft = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Billing engine' },
    });
    assert.equal(draft.status, 202);
    const runId = draft.body.run.id;
    assert.equal(draft.body.run.status, 'queued');
    const drafted = await waitForRun(app, builder.token, runId);
    assert.equal(drafted.body.run.status, 'succeeded');
    const approvalId = drafted.body.approval.id;
    assert.equal(drafted.body.approval.status, 'pending');

    // 2 — supervisor approves; deliverable + stages land with source run linkage.
    const approved = await app.api('POST', `/api/v1/approvals/${approvalId}/decide`, {
      token: supervisor.token,
      body: { decision: 'approved', note: 'Clear scope' },
    });
    assert.equal(approved.status, 200);
    const deliverable = approved.body.deliverable;
    assert.equal(deliverable.title, 'Draft: Billing engine');
    assert.equal(deliverable.sourceRunId, runId);
    assert.equal(deliverable.stages.length, 3);

    // 3 — builder completes all stages.
    for (const stage of deliverable.stages) {
      const done = await app.api('POST', `/api/v1/stages/${stage.id}/complete`, {
        token: builder.token,
        body: { completed: true },
      });
      assert.equal(done.status, 200);
    }
    let detail = await app.api('GET', `/api/v1/yards/${yardId}`, { token: founder.token });
    assert.equal(detail.body.momentum.completionPct, 100);
    assert.equal(detail.body.momentum.stepsDone, 3);
    assert.equal(detail.body.momentum.stepsTotal, 3);
    assert.equal(detail.body.momentum.readinessLabel, '1 scoped');

    // 4 — move through the lifecycle; verified is refused until evidence exists.
    const statusPath = `/api/v1/deliverables/${deliverable.id}/status`;
    assert.equal((await app.api('POST', statusPath, { token: builder.token, body: { to: 'executing' } })).status, 200);
    detail = await app.api('GET', `/api/v1/yards/${yardId}`, { token: founder.token });
    assert.equal(detail.body.momentum.readinessLabel, '1 in build');
    assert.equal(detail.body.momentum.readinessTone, 'amber');

    assert.equal(
      (await app.api('POST', statusPath, { token: builder.token, body: { to: 'checks_passing' } })).status,
      200
    );
    detail = await app.api('GET', `/api/v1/yards/${yardId}`, { token: founder.token });
    assert.equal(detail.body.momentum.readinessLabel, '1 awaiting sign-off');
    assert.equal(detail.body.momentum.readinessTone, 'emerald');

    const gate = await app.api('POST', statusPath, { token: builder.token, body: { to: 'verified' } });
    assert.equal(gate.status, 422);
    assert.equal(gate.body.error.code, 'evidence_required');

    // 5 — AI audit records passing evidence; verification unlocks.
    const audit = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'audit-deliverable', deliverableId: deliverable.id },
    });
    assert.equal(audit.status, 202);
    const audited = await waitForRun(app, builder.token, audit.body.run.id);
    assert.equal(audited.body.run.status, 'succeeded');
    assert.equal(audited.body.evidence.summary.verdict, 'pass');

    const verified = await app.api('POST', statusPath, { token: builder.token, body: { to: 'verified' } });
    assert.equal(verified.status, 200);
    assert.equal(verified.body.deliverable.status, 'verified');

    detail = await app.api('GET', `/api/v1/yards/${yardId}`, { token: founder.token });
    assert.equal(detail.body.momentum.verifiedCount, 1);
    assert.equal(detail.body.momentum.readinessLabel, 'All verified');
    assert.equal(detail.body.momentum.readinessTone, 'emerald');
    assert.equal(detail.body.momentum.completionPct, 100);

    const yardList = await app.api('GET', `/api/v1/orgs/${orgId}/yards`, { token: founder.token });
    assert.equal(yardList.body.yards.length, 1);
    assert.equal(yardList.body.yards[0].momentum.readinessLabel, 'All verified');

    // 6 — GitHub evidence observed.
    const gh = await app.api('POST', `/api/v1/yards/${yardId}/evidence/github-check`, {
      token: builder.token,
      body: { repo: 'vercel/next.js' },
    });
    assert.equal(gh.status, 201);
    assert.equal(gh.body.status.ok, true);

    // 7 — Logbook holds the complete, ordered trail.
    const logbook = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token: founder.token });
    assert.equal(logbook.status, 200);
    const events = logbook.body.events;
    const chronological = [...events].reverse();
    assert.deepEqual(
      chronological.map((e: any) => e.verb),
      [
        'yard.created',
        'agent_run.created',
        'agent_run.succeeded',
        'approval.requested',
        'deliverable.created',
        'approval.approved',
        'stage.completed',
        'stage.completed',
        'stage.completed',
        'deliverable.status_changed',
        'deliverable.status_changed',
        'agent_run.created',
        'agent_run.succeeded',
        'evidence.recorded',
        'deliverable.status_changed',
        'evidence.github_checked',
      ]
    );
    for (let i = 1; i < events.length; i += 1) {
      assert.ok(events[i - 1].id > events[i].id, 'events are returned newest-first');
    }
    const statusEvents = chronological.filter((e: any) => e.verb === 'deliverable.status_changed');
    assert.deepEqual(
      statusEvents.map((e: any) => [e.payload.from, e.payload.to]),
      [
        ['scoped', 'executing'],
        ['executing', 'checks_passing'],
        ['checks_passing', 'verified'],
      ]
    );
    const auditRunEvents = chronological.filter(
      (e: any) => e.verb === 'agent_run.created' && e.payload.mode === 'audit-deliverable'
    );
    assert.equal(auditRunEvents.length, 1);
    assert.equal(auditRunEvents[0].actorAgentSlug, 'deliverable-auditor');

    // 8 — Logbook pagination is stable and complete.
    const seen: number[] = [];
    let before: number | undefined;
    for (let guard = 0; guard < 20; guard += 1) {
      const qs = `/api/v1/yards/${yardId}/logbook?limit=5${before ? `&before=${before}` : ''}`;
      const page = await app.api('GET', qs, { token: founder.token });
      assert.equal(page.status, 200);
      for (const e of page.body.events) seen.push(e.id);
      if (!page.body.nextBefore) break;
      before = page.body.nextBefore;
    }
    assert.deepEqual(seen, events.map((e: any) => e.id));
  });

  test('Idempotency-Key: replay returns the first response, reuse with a different body is 422, races collapse', async () => {
    const yard = await app.createYard(builder.token, orgId, 'Idempotent Yard');
    const path = `/api/v1/yards/${yard.id}/deliverables`;
    const body = {
      title: 'Invoice PDF export',
      contract: {
        domainConstraint: 'Invoices only',
        architecturalBoundary: 'Billing export module',
        definitionOfDone: 'PDF generated and verified',
      },
      stages: [{ title: 'Template' }],
    };
    const key = `idem-${Date.now()}`;

    const first = await app.api('POST', path, {
      token: builder.token,
      body,
      headers: { 'idempotency-key': key },
    });
    assert.equal(first.status, 201);
    assert.equal(first.headers.get('idempotent-replayed'), null);

    const replay = await app.api('POST', path, {
      token: builder.token,
      body,
      headers: { 'idempotency-key': key },
    });
    assert.equal(replay.status, 201);
    assert.equal(replay.headers.get('idempotent-replayed'), 'true');
    assert.equal(replay.body.deliverable.id, first.body.deliverable.id);

    const reuse = await app.api('POST', path, {
      token: builder.token,
      body: {
        title: 'Something else',
        contract: {
          domainConstraint: 'Different scope',
          architecturalBoundary: 'Other module',
          definitionOfDone: 'Other criteria',
        },
      },
      headers: { 'idempotency-key': key },
    });
    assert.equal(reuse.status, 422);
    assert.equal(reuse.body.error.code, 'idempotency_key_reuse');

    // Concurrent requests with the same key + body collapse to one resource.
    const raceKey = `race-${Date.now()}`;
    const raceBody = {
      title: 'Receipt email',
      contract: {
        domainConstraint: 'Receipts only',
        architecturalBoundary: 'Notifications module',
        definitionOfDone: 'Receipt email dispatched',
      },
    };
    const [a, b] = await Promise.all([
      app.api('POST', path, { token: builder.token, body: raceBody, headers: { 'idempotency-key': raceKey } }),
      app.api('POST', path, { token: builder.token, body: raceBody, headers: { 'idempotency-key': raceKey } }),
    ]);
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    assert.equal(a.body.deliverable.id, b.body.deliverable.id);

    const detail = await app.api('GET', `/api/v1/yards/${yard.id}`, { token: builder.token });
    assert.deepEqual(
      detail.body.deliverables.map((d: any) => d.title),
      ['Invoice PDF export', 'Receipt email']
    );
  });

  test('Logbook is append-only at the database level', async () => {
    const res = await app.pool.query('SELECT id FROM events LIMIT 1');
    assert.ok(res.rowCount && res.rowCount > 0);
    const id = res.rows[0].id;

    await assert.rejects(
      app.pool.query(`UPDATE events SET verb = 'tampered' WHERE id = $1`, [id]),
      /append-only/
    );
    await assert.rejects(app.pool.query('DELETE FROM events WHERE id = $1', [id]), /append-only/);

    const check = await app.pool.query('SELECT verb FROM events WHERE id = $1', [id]);
    assert.notEqual(check.rows[0].verb, 'tampered');
  });
});
