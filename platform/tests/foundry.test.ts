import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { UnconfiguredProvider } from '../src/modules/foundry/provider.ts';
import { setupTestApp, waitForRun, type TestApp } from './helpers.ts';

describe('Foundry — agents, runs, approval gate, AI audit', () => {
  let app: TestApp;
  let owner: { token: string; userId: string; email: string };
  let supervisor: { token: string; userId: string; email: string };
  let builder: { token: string; userId: string; email: string };
  let orgId: string;
  let yardId: string;

  before(async () => {
    app = await setupTestApp();
    owner = await app.register('owner');
    supervisor = await app.register('supervisor');
    builder = await app.register('builder');
    const org = await app.createOrg(owner.token);
    orgId = org.id;
    assert.equal((await app.addMember(owner.token, orgId, supervisor.email, 'supervisor')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    const yard = await app.createYard(owner.token, orgId, 'PropPulse AI');
    yardId = yard.id;
  });

  after(async () => {
    await app.close();
  });

  test('GET /agents lists the seeded registry', async () => {
    const res = await app.api('GET', '/api/v1/agents', { token: builder.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.agents.length, 9);
    const bySlug = Object.fromEntries(res.body.agents.map((a: any) => [a.slug, a]));
    assert.equal(bySlug['solution-architect'].defaultMode, 'draft-deliverable');
    assert.equal(bySlug['spec-writer'].defaultMode, 'draft-deliverable');
    assert.equal(bySlug['deliverable-auditor'].defaultMode, 'audit-deliverable');
    assert.equal(bySlug['deliverable-auditor'].kind, 'reviewer');
    assert.equal(bySlug['transition-planner'].defaultMode, 'transition-deliverable');
    assert.equal(bySlug['transition-planner'].kind, 'builder');
  });

  test('draft run produces a pending approval; nothing lands until a supervisor approves', async () => {
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Billing engine' },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    assert.equal(queued.body.run.status, 'queued');
    assert.equal(queued.body.approval, undefined);
    const runRes = await waitForRun(app, builder.token, queued.body.run.id);
    const { run, approval } = runRes.body;
    assert.equal(run.status, 'succeeded');
    assert.equal(run.provider, 'stub');
    assert.equal(run.model, 'stub-1');
    assert.equal(run.mode, 'draft-deliverable');
    assert.equal(run.agentSlug, 'solution-architect');
    assert.equal(run.requestedBy, builder.userId);
    assert.ok(run.finishedAt);
    assert.equal(run.output.title, 'Draft: Billing engine');

    assert.equal(approval.status, 'pending');
    assert.equal(approval.kind, 'deliverable_draft');
    assert.equal(approval.agentRunId, run.id);
    assert.equal(approval.requestedBy, builder.userId);
    assert.equal(approval.summary, 'Draft deliverable: Draft: Billing engine');
    assert.equal(approval.proposal.title, 'Draft: Billing engine');
    assert.equal(approval.proposal.stages.length, 3);
    assert.ok(approval.proposal.contract.definitionOfDone.length > 0);

    // Gate holds: no deliverable yet.
    const detail = await app.api('GET', `/api/v1/yards/${yardId}`, { token: owner.token });
    assert.equal(detail.body.deliverables.length, 0);

    const pending = await app.api('GET', `/api/v1/orgs/${orgId}/approvals?status=pending`, {
      token: supervisor.token,
    });
    assert.equal(pending.status, 200);
    assert.equal(pending.body.approvals.length, 1);
    assert.equal(pending.body.approvals[0].id, approval.id);

    // Builder lacks the supervisor role.
    const builderDecide = await app.api('POST', `/api/v1/approvals/${approval.id}/decide`, {
      token: builder.token,
      body: { decision: 'approved' },
    });
    assert.equal(builderDecide.status, 403);

    const decided = await app.api('POST', `/api/v1/approvals/${approval.id}/decide`, {
      token: supervisor.token,
      body: { decision: 'approved', note: 'Ship it' },
    });
    assert.equal(decided.status, 200);
    assert.equal(decided.body.approval.status, 'applied');
    assert.equal(decided.body.approval.decidedBy, supervisor.userId);
    assert.equal(decided.body.approval.decisionNote, 'Ship it');
    assert.equal(decided.body.role, 'supervisor');
    const deliverable = decided.body.deliverable;
    assert.equal(deliverable.title, 'Draft: Billing engine');
    assert.equal(deliverable.status, 'scoped');
    assert.equal(deliverable.sourceRunId, run.id);
    assert.equal(deliverable.stages.length, 3);
    assert.deepEqual(
      deliverable.stages.map((s: any) => s.title),
      ['Scope confirmed', 'Implementation', 'Checks pass']
    );

    const after = await app.api('GET', `/api/v1/yards/${yardId}`, { token: owner.token });
    assert.equal(after.body.deliverables.length, 1);
    assert.equal(after.body.deliverables[0].sourceRunId, run.id);
    assert.equal(after.body.deliverables[0].id, deliverable.id);

    const noLongerPending = await app.api('GET', `/api/v1/orgs/${orgId}/approvals?status=pending`, {
      token: supervisor.token,
    });
    assert.equal(noLongerPending.body.approvals.length, 0);

    const twice = await app.api('POST', `/api/v1/approvals/${approval.id}/decide`, {
      token: supervisor.token,
      body: { decision: 'approved' },
    });
    assert.equal(twice.status, 409);
    assert.equal(twice.body.error.code, 'already_decided');

    const logbook = await app.api('GET', `/api/v1/yards/${yardId}/logbook`, { token: owner.token });
    const verbs = logbook.body.events.map((e: any) => e.verb).reverse();
    assert.deepEqual(verbs, [
      'yard.created',
      'agent_run.created',
      'agent_run.succeeded',
      'approval.requested',
      'deliverable.created',
      'approval.approved',
    ]);
    const created = logbook.body.events.find((e: any) => e.verb === 'deliverable.created');
    assert.equal(created.payload.sourceRunId, run.id);
    assert.equal(created.actorUserId, supervisor.userId);
  });

  test('a supervisor cannot approve their own request; an owner can', async () => {
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: supervisor.token,
      body: { mode: 'draft-deliverable', prompt: 'Self draft' },
    });
    assert.equal(queued.status, 202);
    const runRes = await waitForRun(app, supervisor.token, queued.body.run.id);
    assert.equal(runRes.body.run.status, 'succeeded');
    const approvalId = runRes.body.approval.id;

    const self = await app.api('POST', `/api/v1/approvals/${approvalId}/decide`, {
      token: supervisor.token,
      body: { decision: 'approved' },
    });
    assert.equal(self.status, 403);
    assert.equal(self.body.error.code, 'forbidden');

    const byOwner = await app.api('POST', `/api/v1/approvals/${approvalId}/decide`, {
      token: owner.token,
      body: { decision: 'approved' },
    });
    assert.equal(byOwner.status, 200);
    assert.equal(byOwner.body.approval.status, 'applied');
    assert.equal(byOwner.body.deliverable.title, 'Draft: Self draft');
  });

  test('rejecting an approval leaves the yard untouched; decided approvals are final', async () => {
    const before = await app.api('GET', `/api/v1/yards/${yardId}`, { token: owner.token });
    const countBefore = before.body.deliverables.length;

    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Rejected draft' },
    });
    assert.equal(queued.status, 202);
    const runRes = await waitForRun(app, builder.token, queued.body.run.id);
    assert.equal(runRes.body.run.status, 'succeeded');
    const approvalId = runRes.body.approval.id;

    const rejected = await app.api('POST', `/api/v1/approvals/${approvalId}/decide`, {
      token: supervisor.token,
      body: { decision: 'rejected', note: 'Too vague' },
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.body.approval.status, 'rejected');
    assert.equal(rejected.body.approval.decisionNote, 'Too vague');
    assert.equal(rejected.body.deliverable, undefined);

    const after = await app.api('GET', `/api/v1/yards/${yardId}`, { token: owner.token });
    assert.equal(after.body.deliverables.length, countBefore);

    const again = await app.api('POST', `/api/v1/approvals/${approvalId}/decide`, {
      token: supervisor.token,
      body: { decision: 'approved' },
    });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'already_decided');
  });

  test('audit-deliverable: needs-work until stages complete, then pass; passing evidence unlocks verification', async () => {
    const created = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token: builder.token,
      body: {
        title: 'Search index',
        contract: {
          domainConstraint: 'Index workspace documents only',
          architecturalBoundary: 'Search module',
          definitionOfDone: 'Indexer and query API stages complete with passing audit',
        },
        stages: [{ title: 'Indexer' }, { title: 'Query API' }],
      },
    });
    assert.equal(created.status, 201);
    const deliverable = created.body.deliverable;

    const firstQueued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'audit-deliverable', deliverableId: deliverable.id },
    });
    assert.equal(firstQueued.status, 202, JSON.stringify(firstQueued.body));
    const firstAudit = await waitForRun(app, builder.token, firstQueued.body.run.id);
    assert.equal(firstAudit.body.run.status, 'succeeded');
    assert.equal(firstAudit.body.run.agentSlug, 'deliverable-auditor');
    assert.equal(firstAudit.body.run.deliverableId, deliverable.id);
    assert.equal(firstAudit.body.run.requestedBy, builder.userId);
    const ev1 = firstAudit.body.evidence;
    assert.equal(ev1.kind, 'ai_audit');
    assert.equal(ev1.deliverableId, deliverable.id);
    assert.equal(ev1.externalRef, firstAudit.body.run.id);
    assert.equal(ev1.summary.verdict, 'needs-work');
    assert.equal(ev1.summary.requestedByUserId, builder.userId);
    assert.ok(typeof ev1.summary.requestedByName === 'string' && ev1.summary.requestedByName.length > 0);
    assert.deepEqual(ev1.summary.gaps, ['Stage not completed: Indexer', 'Stage not completed: Query API']);

    for (const stage of deliverable.stages) {
      const done = await app.api('POST', `/api/v1/stages/${stage.id}/complete`, {
        token: builder.token,
        body: { completed: true },
      });
      assert.equal(done.status, 200);
    }

    const secondQueued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'audit-deliverable', deliverableId: deliverable.id },
    });
    assert.equal(secondQueued.status, 202);
    const secondAudit = await waitForRun(app, builder.token, secondQueued.body.run.id);
    assert.equal(secondAudit.body.run.status, 'succeeded');
    assert.equal(secondAudit.body.evidence.summary.verdict, 'pass');
    assert.deepEqual(secondAudit.body.evidence.summary.gaps, []);

    const statusPath = `/api/v1/deliverables/${deliverable.id}/status`;
    assert.equal((await app.api('POST', statusPath, { token: builder.token, body: { to: 'executing' } })).status, 200);
    assert.equal(
      (await app.api('POST', statusPath, { token: builder.token, body: { to: 'checks_passing' } })).status,
      200
    );
    const verified = await app.api('POST', statusPath, { token: builder.token, body: { to: 'verified' } });
    assert.equal(verified.status, 200);
    assert.equal(verified.body.deliverable.status, 'verified');

    const evidenceList = await app.api('GET', `/api/v1/yards/${yardId}/evidence`, { token: owner.token });
    const audits = evidenceList.body.evidence.filter((e: any) => e.kind === 'ai_audit');
    assert.equal(audits.length, 2);

    const runs = await app.api('GET', `/api/v1/yards/${yardId}/agent-runs?limit=50`, { token: owner.token });
    assert.ok(runs.body.runs.length >= 2);
    assert.ok(runs.body.runs.some((r: any) => r.mode === 'audit-deliverable' && r.requestedBy === builder.userId));

    const logbook = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=50`, { token: owner.token });
    const recorded = logbook.body.events.find((e: any) => e.verb === 'evidence.recorded');
    assert.equal(recorded.payload.requestedByUserId, builder.userId);
  });

  test('OD-24: approving a draft proposal with missing or blank contract fields returns 422 contract_incomplete', async () => {
    const inserted = await app.pool.query<{ id: string }>(
      `INSERT INTO approvals (yard_id, kind, summary, proposal, requested_by)
       VALUES ($1, 'deliverable_draft', 'Incomplete draft', $2::jsonb, $3)
       RETURNING id`,
      [
        yardId,
        JSON.stringify({
          title: 'Bad Draft',
          contract: {
            domainConstraint: 'Defined',
            architecturalBoundary: '   ',
            definitionOfDone: '',
          },
          stages: [{ title: 'Step 1' }],
        }),
        builder.userId,
      ]
    );
    const res = await app.api('POST', `/api/v1/approvals/${inserted.rows[0]!.id}/decide`, {
      token: supervisor.token,
      body: { decision: 'approved' },
    });
    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, 'contract_incomplete');
    assert.deepEqual(res.body.error.details.missingFields, ['architecturalBoundary', 'definitionOfDone']);
  });

  test('run validation: missing/unknown input is 4xx, never a 500', async () => {
    const invalidMode = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'take-over-the-world' },
    });
    assert.equal(invalidMode.status, 400);
    assert.equal(invalidMode.body.error.code, 'validation_failed');

    const missingDeliverable = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'audit-deliverable' },
    });
    assert.equal(missingDeliverable.status, 400);
    assert.equal(missingDeliverable.body.error.code, 'invalid_request');

    const unknownDeliverable = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'audit-deliverable', deliverableId: '00000000-0000-4000-8000-000000000000' },
    });
    assert.equal(unknownDeliverable.status, 404);
    assert.equal(unknownDeliverable.body.error.code, 'not_found');

    const mismatch = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', agentSlug: 'deliverable-auditor' },
    });
    assert.equal(mismatch.status, 422);
    assert.equal(mismatch.body.error.code, 'agent_mode_mismatch');

    const unknownAgent = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', agentSlug: 'ghost-agent' },
    });
    assert.equal(unknownAgent.status, 422);
    assert.equal(unknownAgent.body.error.code, 'agent_unavailable');
  });

  test('AI not configured: 503 ai_not_configured and no run row is created', async () => {
    const app2 = await setupTestApp({ ai: new UnconfiguredProvider() });
    try {
      const u = await app2.register('unconf');
      const org = await app2.createOrg(u.token);
      const yard = await app2.createYard(u.token, org.id);

      const meta = await app2.api('GET', '/api/v1/meta');
      assert.equal(meta.status, 200);
      assert.equal(meta.body.capabilities.ai.available, false);

      const res = await app2.api('POST', `/api/v1/yards/${yard.id}/agent-runs`, {
        token: u.token,
        body: { mode: 'draft-deliverable', prompt: 'Anything' },
      });
      assert.equal(res.status, 503);
      assert.equal(res.body.error.code, 'ai_not_configured');

      const count = await app2.pool.query('SELECT count(*)::int AS n FROM agent_runs');
      assert.equal(count.rows[0].n, 0);
    } finally {
      await app2.close();
    }
  });

  test('agent runs are rate limited per user', async () => {
    const app3 = await setupTestApp({ config: { aiRateLimitPerMin: 2 } });
    try {
      const u = await app3.register('limited');
      const org = await app3.createOrg(u.token);
      const yard = await app3.createYard(u.token, org.id);
      const body = { mode: 'draft-deliverable', prompt: 'Rate limit me' };

      for (let i = 0; i < 2; i += 1) {
        const ok = await app3.api('POST', `/api/v1/yards/${yard.id}/agent-runs`, { token: u.token, body });
        assert.equal(ok.status, 202, `request ${i + 1}`);
      }
      const limited = await app3.api('POST', `/api/v1/yards/${yard.id}/agent-runs`, { token: u.token, body });
      assert.equal(limited.status, 429);
      assert.equal(limited.body.error.code, 'rate_limited');
      assert.ok(Number(limited.headers.get('retry-after')) > 0);
    } finally {
      await app3.close();
    }
  });
});
