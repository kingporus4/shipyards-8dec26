import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import {
  StubProvider,
  type AiProvider,
  type AiRunInput,
  type AiRunOutput,
} from '../src/modules/foundry/provider.ts';
import { setupTestApp, waitForRun, type TestApp } from './helpers.ts';

interface Account {
  token: string;
  userId: string;
  email: string;
}

describe('Approval gate depth — autonomy table, transition proposals, assignment (OD-42, OD-47)', () => {
  let app: TestApp;
  let owner: Account;
  let admin: Account;
  let supA: Account;
  let supB: Account;
  let builder: Account;
  let reviewer: Account;
  let outsider: Account;
  let orgId: string;
  let yardId: string;

  before(async () => {
    app = await setupTestApp();
    owner = await app.register('owner');
    admin = await app.register('admin');
    supA = await app.register('supA');
    supB = await app.register('supB');
    builder = await app.register('builder');
    reviewer = await app.register('reviewer');
    outsider = await app.register('outsider');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, admin.email, 'admin')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, supA.email, 'supervisor')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, supB.email, 'supervisor')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, reviewer.email, 'reviewer')).status, 201);
    yardId = (await app.createYard(owner.token, orgId, 'Gate Yard')).id;
  });

  after(async () => {
    await app.close();
  });

  // ---- helpers --------------------------------------------------------------

  async function createDeliverableIn(
    yard: string,
    title: string,
    stages: string[] = ['Design', 'Build']
  ): Promise<any> {
    const res = await app.api('POST', `/api/v1/yards/${yard}/deliverables`, {
      token: builder.token,
      body: {
        title,
        contract: {
          domainConstraint: 'Within the gate yard',
          architecturalBoundary: 'Test module only',
          definitionOfDone: 'All stages complete and audited',
        },
        stages: stages.map((t) => ({ title: t })),
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  const createDeliverable = (title: string, stages?: string[]) => createDeliverableIn(yardId, title, stages);

  async function moveStatus(deliverableId: string, to: string): Promise<any> {
    const res = await app.api('POST', `/api/v1/deliverables/${deliverableId}/status`, {
      token: builder.token,
      body: { to },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  async function startRun(body: Record<string, unknown>, token: Account = builder) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, { token: token.token, body });
    assert.equal(res.status, 202, JSON.stringify(res.body));
    const finished = await waitForRun(app, token.token, res.body.run.id);
    return finished.body as { run: any; approval?: any; evidence?: any };
  }

  const proposeTransition = (deliverableId: string, token: Account = builder) =>
    startRun({ mode: 'transition-deliverable', deliverableId }, token);

  async function decide(approvalId: string, account: Account, decision: 'approved' | 'rejected', note?: string) {
    return app.api('POST', `/api/v1/approvals/${approvalId}/decide`, {
      token: account.token,
      body: { decision, ...(note ? { note } : {}) },
    });
  }

  async function assign(approvalId: string, account: Account, assigneeId: string | null) {
    return app.api('POST', `/api/v1/approvals/${approvalId}/assign`, {
      token: account.token,
      body: { assigneeId },
    });
  }

  async function allApprovals(
    token: Account = owner,
    query: string = ''
  ): Promise<any[]> {
    const res = await app.api('GET', `/api/v1/orgs/${orgId}/approvals?limit=100${query}`, { token: token.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.approvals;
  }

  async function yardLogbook(query = '?limit=100'): Promise<any[]> {
    const res = await app.api('GET', `/api/v1/yards/${yardId}/logbook${query}`, { token: owner.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.events;
  }

  async function approvalEvents(approvalId: string): Promise<any[]> {
    return (await yardLogbook()).filter((e: any) => e.subjectId === approvalId).reverse();
  }

  async function deliverableStatus(id: string): Promise<{ status: string; version: number }> {
    const res = await app.api('GET', `/api/v1/yards/${yardId}`, { token: owner.token });
    assert.equal(res.status, 200);
    const all = [...res.body.deliverables, ...(res.body.archivedDeliverables ?? [])];
    const found = all.find((d: any) => d.id === id);
    assert.ok(found, `deliverable ${id} not found in yard detail`);
    return found;
  }

  // ---- autonomy table (OD-42) --------------------------------------------------

  describe('the autonomy table', () => {
    test('GET /api/v1/autonomy lists one row per task class; requires a session', async () => {
      const anonymous = await app.api('GET', '/api/v1/autonomy');
      assert.equal(anonymous.status, 401);

      const res = await app.api('GET', '/api/v1/autonomy', { token: reviewer.token });
      assert.equal(res.status, 200);
      const rows: any[] = res.body.taskClasses;
      assert.equal(rows.length, 6);
      const byMode = Object.fromEntries(rows.map((r) => [r.mode, r]));
      assert.equal(byMode['draft-deliverable'].autonomy, 'approval_required');
      assert.equal(byMode['draft-deliverable'].approvalKind, 'deliverable_draft');
      assert.equal(byMode['audit-deliverable'].autonomy, 'autonomous');
      assert.equal(byMode['audit-deliverable'].approvalKind, null);
      assert.equal(byMode['transition-deliverable'].autonomy, 'approval_required');
      assert.equal(byMode['transition-deliverable'].approvalKind, 'status_transition');
      assert.equal(byMode['qa-test-plan'].autonomy, 'autonomous');
      assert.equal(byMode['qa-test-plan'].approvalKind, null);
      assert.equal(byMode['security-risk-review'].autonomy, 'autonomous');
      assert.equal(byMode['security-risk-review'].approvalKind, null);
      assert.equal(byMode['documentation-draft'].autonomy, 'approval_required');
      assert.equal(byMode['documentation-draft'].approvalKind, 'document_draft');
      for (const row of rows) {
        assert.ok(row.label.length > 0, `${row.mode} label`);
        assert.ok(row.rationale.length > 0, `${row.mode} rationale`);
        assert.ok(row.produces.length > 0, `${row.mode} produces`);
        assert.equal(row.autonomy === 'autonomous', row.approvalKind === null);
      }
    });
  });

  // ---- per task class: autonomous creates none, gated always creates one -----

  describe('per task class: allowed without approval creates no approval; requiring approval always does', () => {
    const cases: Array<{
      mode: 'draft-deliverable' | 'audit-deliverable' | 'transition-deliverable';
      gated: boolean;
      approvalKind: string | null;
    }> = [
      { mode: 'draft-deliverable', gated: true, approvalKind: 'deliverable_draft' },
      { mode: 'audit-deliverable', gated: false, approvalKind: null },
      { mode: 'transition-deliverable', gated: true, approvalKind: 'status_transition' },
    ];

    for (const c of cases) {
      test(`${c.mode} → ${c.gated ? `always one pending ${c.approvalKind} approval` : 'no approval'}`, async () => {
        const deliverable =
          c.mode === 'draft-deliverable' ? null : await createDeliverable(`Class ${c.mode}`);
        const approvalsBefore = await allApprovals();
        const evidenceBefore = await app.api('GET', `/api/v1/yards/${yardId}/evidence`, { token: owner.token });

        const result = await startRun({
          mode: c.mode,
          ...(deliverable ? { deliverableId: deliverable.id } : { prompt: `Scope for ${c.mode}` }),
        });
        assert.equal(result.run.status, 'succeeded', JSON.stringify(result.run));
        assert.equal(result.run.mode, c.mode);
        assert.equal(result.run.provider, 'stub');

        const approvalsAfter = await allApprovals();
        if (c.gated) {
          assert.equal(approvalsAfter.length, approvalsBefore.length + 1, `${c.mode} must create exactly one approval`);
          const created = approvalsAfter.find((a: any) => a.agentRunId === result.run.id);
          assert.ok(created, 'the approval is linked to the run');
          assert.equal(created.kind, c.approvalKind);
          assert.equal(created.status, 'pending');
          assert.equal(result.approval.id, created.id);
          assert.equal(result.evidence, undefined);
        } else {
          assert.equal(approvalsAfter.length, approvalsBefore.length, `${c.mode} must not create an approval`);
          assert.equal(result.approval, undefined);
        }

        if (c.mode === 'draft-deliverable') {
          // The gate holds: nothing landed in the yard.
          assert.equal(result.approval.deliverableId, null);
        } else if (c.mode === 'audit-deliverable') {
          assert.equal(result.evidence.kind, 'ai_audit');
          assert.equal(result.evidence.deliverableId, deliverable.id);
          assert.equal(result.evidence.externalRef, result.run.id);
          const evidenceAfter = await app.api('GET', `/api/v1/yards/${yardId}/evidence`, { token: owner.token });
          assert.equal(evidenceAfter.body.evidence.length, evidenceBefore.body.evidence.length + 1);
          assert.equal((await deliverableStatus(deliverable.id)).status, 'scoped');
        } else {
          // The gate holds: the proposal waits, the Deliverable has not moved.
          assert.equal(result.approval.deliverableId, deliverable.id);
          assert.equal(result.approval.proposal.from, 'scoped');
          assert.equal(result.approval.proposal.to, 'executing');
          assert.equal(result.approval.proposal.deliverableTitle, `Class ${c.mode}`);
          assert.ok(result.run.output.rationale.length > 0);
          assert.equal((await deliverableStatus(deliverable.id)).status, 'scoped');
        }
      });
    }
  });

  // ---- transition proposals ---------------------------------------------------

  describe('transition-deliverable runs', () => {
    test('a succeeded run records a pending status_transition approval with from → to and leaves the status unchanged', async () => {
      const deliverable = await createDeliverable('Transition me');
      const result = await proposeTransition(deliverable.id);
      assert.equal(result.run.status, 'succeeded', JSON.stringify(result.run));
      assert.equal(result.run.agentSlug, 'transition-planner');
      assert.equal(result.run.deliverableId, deliverable.id);
      assert.equal(result.run.requestedBy, builder.userId);
      assert.equal(result.run.input.context.deliverable.nextStatus, 'executing');

      const approval = result.approval;
      assert.equal(approval.kind, 'status_transition');
      assert.equal(approval.status, 'pending');
      assert.equal(approval.deliverableId, deliverable.id);
      assert.equal(approval.agentRunId, result.run.id);
      assert.equal(approval.requestedBy, builder.userId);
      assert.equal(approval.summary, 'Status transition: "Transition me" scoped → executing');
      assert.deepEqual(Object.keys(approval.proposal).sort(), ['deliverableTitle', 'from', 'rationale', 'to']);
      assert.equal(approval.proposal.from, 'scoped');
      assert.equal(approval.proposal.to, 'executing');
      assert.equal(approval.proposal.deliverableTitle, 'Transition me');
      assert.ok(approval.proposal.rationale.length > 0);
      assert.equal(approval.assignedTo, null);
      assert.equal(approval.assignedBy, null);
      assert.equal(approval.assignedAt, null);

      assert.equal((await deliverableStatus(deliverable.id)).status, 'scoped');

      const events = await yardLogbook();
      const verbs = events.map((e: any) => e.verb).reverse();
      assert.deepEqual(verbs.slice(-3), ['agent_run.created', 'agent_run.succeeded', 'approval.requested']);
      const requested = events.find((e: any) => e.verb === 'approval.requested' && e.subjectId === approval.id);
      assert.equal(requested.payload.kind, 'status_transition');
      assert.equal(requested.payload.deliverableId, deliverable.id);
      assert.equal(requested.payload.from, 'scoped');
      assert.equal(requested.payload.to, 'executing');
      assert.equal(requested.actorAgentSlug, null);
      assert.equal(requested.actorUserId, builder.userId);
    });

    test('enqueue refusals: missing id, unknown id, another Yard, archived and verified deliverables create no run', async () => {
      const missing = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
        token: builder.token,
        body: { mode: 'transition-deliverable' },
      });
      assert.equal(missing.status, 400);
      assert.equal(missing.body.error.code, 'invalid_request');

      const unknown = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
        token: builder.token,
        body: { mode: 'transition-deliverable', deliverableId: '00000000-0000-4000-8000-000000000000' },
      });
      assert.equal(unknown.status, 404);
      assert.equal(unknown.body.error.code, 'not_found');

      const otherYard = await app.createYard(owner.token, orgId, 'Other Gate Yard');
      const otherDeliverable = await createDeliverableIn(otherYard.id, 'Elsewhere');
      const wrongYard = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
        token: builder.token,
        body: { mode: 'transition-deliverable', deliverableId: otherDeliverable.id },
      });
      assert.equal(wrongYard.status, 404);
      assert.equal(wrongYard.body.error.code, 'not_found');

      // Archived deliverable.
      const archived = await createDeliverable('Archive before proposal');
      const archiveRes = await app.api('POST', `/api/v1/deliverables/${archived.id}/archive`, {
        token: builder.token,
        body: { expectedVersion: archived.version },
      });
      assert.equal(archiveRes.status, 200, JSON.stringify(archiveRes.body));
      const onArchived = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
        token: builder.token,
        body: { mode: 'transition-deliverable', deliverableId: archived.id },
      });
      assert.equal(onArchived.status, 422);
      assert.equal(onArchived.body.error.code, 'deliverable_archived');

      // Verified (frozen) deliverable: drive the real lifecycle through the gate.
      const verified = await createDeliverable('Already verified', ['Only stage']);
      const stageDone = await app.api('POST', `/api/v1/stages/${verified.stages[0].id}/complete`, {
        token: builder.token,
        body: { completed: true },
      });
      assert.equal(stageDone.status, 200);
      const audit = await startRun({ mode: 'audit-deliverable', deliverableId: verified.id });
      assert.equal(audit.run.status, 'succeeded');
      assert.equal(audit.evidence.summary.verdict, 'pass');
      await moveStatus(verified.id, 'executing');
      await moveStatus(verified.id, 'checks_passing');
      await moveStatus(verified.id, 'verified');

      const runsBefore = await app.pool.query('SELECT count(*)::int AS n FROM agent_runs WHERE deliverable_id = $1', [
        verified.id,
      ]);
      const onVerified = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
        token: builder.token,
        body: { mode: 'transition-deliverable', deliverableId: verified.id },
      });
      assert.equal(onVerified.status, 422);
      assert.equal(onVerified.body.error.code, 'deliverable_frozen');
      assert.equal(onVerified.body.error.details.status, 'verified');
      const runsAfter = await app.pool.query('SELECT count(*)::int AS n FROM agent_runs WHERE deliverable_id = $1', [
        verified.id,
      ]);
      assert.equal(runsAfter.rows[0].n, runsBefore.rows[0].n, 'a refused request leaves no run row');
    });
  });

  // ---- deciding a status transition --------------------------------------------

  describe('deciding a status_transition approval', () => {
    test('approving moves the deliverable through Keel in the same transaction; the decision is final', async () => {
      const deliverable = await createDeliverable('Approve transition');
      const proposed = await proposeTransition(deliverable.id);
      const approvalId = proposed.approval.id;

      // Wrong role refused.
      const byBuilder = await decide(approvalId, builder, 'approved');
      assert.equal(byBuilder.status, 403);
      assert.equal(byBuilder.body.error.code, 'forbidden');
      const byReviewer = await decide(approvalId, reviewer, 'approved');
      assert.equal(byReviewer.status, 403);
      assert.equal(byReviewer.body.error.code, 'forbidden');
      const byOutsider = await decide(approvalId, outsider, 'approved');
      assert.equal(byOutsider.status, 403);
      assert.equal(byOutsider.body.error.code, 'forbidden');
      assert.equal((await deliverableStatus(deliverable.id)).status, 'scoped', 'a refused decision changes nothing');

      const approved = await decide(approvalId, supA, 'approved', 'Ready to start');
      assert.equal(approved.status, 200, JSON.stringify(approved.body));
      assert.equal(approved.body.approval.status, 'applied');
      assert.equal(approved.body.approval.decidedBy, supA.userId);
      assert.equal(approved.body.approval.decisionNote, 'Ready to start');
      assert.equal(approved.body.role, 'supervisor');
      assert.equal(approved.body.deliverable.id, deliverable.id);
      assert.equal(approved.body.deliverable.status, 'executing');

      const after = await deliverableStatus(deliverable.id);
      assert.equal(after.status, 'executing');
      assert.equal(after.version, deliverable.version + 1);

      const events = await approvalEvents(approvalId);
      const appended = await yardLogbook();
      const moved = appended.find(
        (e: any) => e.verb === 'deliverable.status_changed' && e.subjectId === deliverable.id
      );
      assert.ok(moved, 'Keel recorded the status change');
      assert.deepEqual(moved.payload, { from: 'scoped', to: 'executing', version: deliverable.version + 1 });
      assert.equal(moved.actorUserId, supA.userId, 'the decider is the actor of the applied change');
      const approvedEvent = events.find((e: any) => e.verb === 'approval.approved');
      assert.deepEqual(approvedEvent.payload, {
        deliverableId: deliverable.id,
        kind: 'status_transition',
        from: 'scoped',
        to: 'executing',
      });

      // Decided is final.
      const again = await decide(approvalId, supA, 'approved');
      assert.equal(again.status, 409);
      assert.equal(again.body.error.code, 'already_decided');
      assert.equal((await deliverableStatus(deliverable.id)).status, 'executing');
    });

    test('rejecting a transition leaves the deliverable untouched; the approval is final', async () => {
      const deliverable = await createDeliverable('Reject transition');
      const proposed = await proposeTransition(deliverable.id);
      const rejected = await decide(proposed.approval.id, supA, 'rejected', 'Not yet');
      assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
      assert.equal(rejected.body.approval.status, 'rejected');
      assert.equal(rejected.body.approval.decisionNote, 'Not yet');
      assert.equal(rejected.body.deliverable, undefined);
      assert.equal((await deliverableStatus(deliverable.id)).status, 'scoped');

      const again = await decide(proposed.approval.id, supA, 'approved');
      assert.equal(again.status, 409);
      assert.equal(again.body.error.code, 'already_decided');

      const events = await approvalEvents(proposed.approval.id);
      assert.ok(events.some((e: any) => e.verb === 'approval.rejected' && e.payload.note === 'Not yet'));
      assert.equal(
        events.some((e: any) => e.verb === 'approval.approved'),
        false
      );
    });

    test('the verification gate still rules: approving a blocked transition is refused and the approval stays pending', async () => {
      const deliverable = await createDeliverable('Gate blocked', ['Only stage']);
      await moveStatus(deliverable.id, 'executing');
      await moveStatus(deliverable.id, 'checks_passing');

      // checks_passing → verified with an open stage and no evidence.
      const proposed = await proposeTransition(deliverable.id);
      assert.equal(proposed.run.status, 'succeeded');
      assert.equal(proposed.approval.proposal.to, 'verified');

      const stagesIncomplete = await decide(proposed.approval.id, supA, 'approved');
      assert.equal(stagesIncomplete.status, 422);
      assert.equal(stagesIncomplete.body.error.code, 'stages_incomplete');

      const complete = await app.api('POST', `/api/v1/stages/${deliverable.stages[0].id}/complete`, {
        token: builder.token,
        body: { completed: true },
      });
      assert.equal(complete.status, 200);

      const evidenceRequired = await decide(proposed.approval.id, supA, 'approved');
      assert.equal(evidenceRequired.status, 422);
      assert.equal(evidenceRequired.body.error.code, 'evidence_required');

      assert.equal((await deliverableStatus(deliverable.id)).status, 'checks_passing', 'the deliverable did not move');
      const pendingIds = (await allApprovals(owner, '&status=pending')).map((a: any) => a.id);
      assert.ok(pendingIds.includes(proposed.approval.id), 'the approval is still pending after the refusals');
      const events = await approvalEvents(proposed.approval.id);
      assert.equal(
        events.some((e: any) => e.verb === 'approval.approved' || e.verb === 'approval.rejected'),
        false
      );

      const rejected = await decide(proposed.approval.id, supA, 'rejected', 'Needs evidence');
      assert.equal(rejected.status, 200);
      assert.equal(rejected.body.approval.status, 'rejected');
    });

    test('a proposal whose lifecycle moved on cannot be applied (422 invalid_transition)', async () => {
      const deliverable = await createDeliverable('Moved on');
      const proposed = await proposeTransition(deliverable.id);
      assert.equal(proposed.approval.proposal.to, 'executing');
      await moveStatus(deliverable.id, 'executing');

      const stale = await decide(proposed.approval.id, supA, 'approved');
      assert.equal(stale.status, 422);
      assert.equal(stale.body.error.code, 'invalid_transition');
      assert.equal(stale.body.error.details.from, 'executing');
      assert.equal(stale.body.error.details.to, 'executing');
      assert.equal(stale.body.error.details.allowedNext, 'checks_passing');

      const still = (await allApprovals(owner, '&status=pending')).find((a: any) => a.id === proposed.approval.id);
      assert.ok(still, 'the approval remains pending');
      assert.equal((await deliverableStatus(deliverable.id)).status, 'executing');

      const rejected = await decide(proposed.approval.id, supA, 'rejected');
      assert.equal(rejected.status, 200);
    });

    test('a malformed stored transition proposal is refused with 422 invalid_proposal', async () => {
      const deliverable = await createDeliverable('Malformed proposal');
      const inserted = await app.pool.query<{ id: string }>(
        `INSERT INTO approvals (yard_id, deliverable_id, kind, summary, proposal, requested_by)
         VALUES ($1, $2, 'status_transition', 'Malformed transition', $3::jsonb, $4)
         RETURNING id`,
        [yardId, deliverable.id, JSON.stringify({ to: 'executing' }), builder.userId]
      );
      const malformed = await decide(inserted.rows[0]!.id, supA, 'approved');
      assert.equal(malformed.status, 422);
      assert.equal(malformed.body.error.code, 'invalid_proposal');
      assert.equal((await deliverableStatus(deliverable.id)).status, 'scoped');
      const rejected = await decide(inserted.rows[0]!.id, supA, 'rejected');
      assert.equal(rejected.status, 200);
    });
  });

  // ---- assignment (OD-47) -------------------------------------------------------

  describe('assigning an approval (OD-47)', () => {
    test('an assigned approval can only be decided by its assignee until a supervisor reassigns it', async () => {
      const deliverable = await createDeliverable('Assign me');
      const proposed = await proposeTransition(deliverable.id);
      const approvalId = proposed.approval.id;

      // Only supervisor+ may assign.
      const byBuilder = await assign(approvalId, builder, supB.userId);
      assert.equal(byBuilder.status, 403);
      assert.equal(byBuilder.body.error.code, 'forbidden');
      const byReviewer = await assign(approvalId, reviewer, supB.userId);
      assert.equal(byReviewer.status, 403);
      const byOutsider = await assign(approvalId, outsider, supB.userId);
      assert.equal(byOutsider.status, 403);
      assert.equal(byOutsider.body.error.code, 'forbidden');

      // supA assigns to supB.
      const assigned = await assign(approvalId, supA, supB.userId);
      assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
      assert.equal(assigned.body.approval.assignedTo, supB.userId);
      assert.equal(assigned.body.approval.assignedBy, supA.userId);
      assert.ok(assigned.body.approval.assignedAt);
      const assignedEvents = (await approvalEvents(approvalId)).filter((e: any) => e.verb === 'approval.assigned');
      assert.equal(assignedEvents.length, 1);
      assert.deepEqual(assignedEvents[0].payload, { assigneeId: supB.userId, previousAssigneeId: null });
      assert.equal(assignedEvents[0].actorUserId, supA.userId);

      // Repeating the same assignment is a no-op: no second event.
      const noop = await assign(approvalId, supA, supB.userId);
      assert.equal(noop.status, 200);
      assert.equal(
        (await approvalEvents(approvalId)).filter((e: any) => e.verb === 'approval.assigned').length,
        1
      );

      // The assigner (a supervisor) and an owner are both refused while it is assigned to supB.
      for (const account of [supA, owner, admin]) {
        const refused = await decide(approvalId, account, 'approved');
        assert.equal(refused.status, 403, `${account.email} must be refused`);
        assert.equal(refused.body.error.code, 'forbidden');
        assert.equal(refused.body.error.message, 'This approval is assigned to another decider.');
      }
      assert.equal((await deliverableStatus(deliverable.id)).status, 'scoped');

      // Reassigning to the owner lets the owner decide; the assignment record follows.
      const toOwner = await assign(approvalId, supA, owner.userId);
      assert.equal(toOwner.status, 200);
      assert.equal(toOwner.body.approval.assignedTo, owner.userId);
      assert.equal(toOwner.body.approval.assignedBy, supA.userId);
      const secondEvent = (await approvalEvents(approvalId)).filter((e: any) => e.verb === 'approval.assigned')[1];
      assert.deepEqual(secondEvent.payload, { assigneeId: owner.userId, previousAssigneeId: supB.userId });

      // Back to supB, who decides.
      assert.equal((await assign(approvalId, owner, supB.userId)).status, 200);
      const decided = await decide(approvalId, supB, 'approved');
      assert.equal(decided.status, 200, JSON.stringify(decided.body));
      assert.equal(decided.body.approval.status, 'applied');
      assert.equal(decided.body.approval.decidedBy, supB.userId);
      assert.equal(decided.body.approval.assignedTo, supB.userId);
      assert.equal(decided.body.deliverable.status, 'executing');

      // A decided approval cannot be reassigned.
      const onDecided = await assign(approvalId, supA, supA.userId);
      assert.equal(onDecided.status, 409);
      assert.equal(onDecided.body.error.code, 'already_decided');
    });

    test('returning an approval to the pool clears the assignment and lets any supervisor decide', async () => {
      const deliverable = await createDeliverable('Pool return');
      const proposed = await proposeTransition(deliverable.id);
      const approvalId = proposed.approval.id;

      assert.equal((await assign(approvalId, supA, supB.userId)).status, 200);
      const pooled = await assign(approvalId, supA, null);
      assert.equal(pooled.status, 200, JSON.stringify(pooled.body));
      assert.equal(pooled.body.approval.assignedTo, null);
      assert.equal(pooled.body.approval.assignedBy, null);
      assert.equal(pooled.body.approval.assignedAt, null);

      const events = (await approvalEvents(approvalId)).filter((e: any) => e.verb === 'approval.assigned');
      assert.equal(events.length, 2);
      assert.deepEqual(events[1].payload, { assigneeId: null, previousAssigneeId: supB.userId });
      assert.equal(events[1].actorUserId, supA.userId);

      // Already in the pool → no-op, no event.
      const again = await assign(approvalId, supB, null);
      assert.equal(again.status, 200);
      assert.equal((await approvalEvents(approvalId)).filter((e: any) => e.verb === 'approval.assigned').length, 2);

      // supA (the other supervisor) can now decide.
      const decided = await decide(approvalId, supA, 'approved');
      assert.equal(decided.status, 200, JSON.stringify(decided.body));
      assert.equal(decided.body.deliverable.status, 'executing');
    });

    test('assignment eligibility, tenancy and validation', async () => {
      const deliverable = await createDeliverable('Eligibility');
      const proposed = await proposeTransition(deliverable.id);
      const approvalId = proposed.approval.id;

      const toBuilder = await assign(approvalId, supA, builder.userId);
      assert.equal(toBuilder.status, 422);
      assert.equal(toBuilder.body.error.code, 'assignee_not_eligible');
      const toReviewer = await assign(approvalId, supA, reviewer.userId);
      assert.equal(toReviewer.status, 422);
      assert.equal(toReviewer.body.error.code, 'assignee_not_eligible');
      const toOutsider = await assign(approvalId, supA, outsider.userId);
      assert.equal(toOutsider.status, 422);
      assert.equal(toOutsider.body.error.code, 'assignee_not_eligible');
      const toGhost = await assign(approvalId, supA, '00000000-0000-4000-8000-000000000000');
      assert.equal(toGhost.status, 422);
      assert.equal(toGhost.body.error.code, 'assignee_not_eligible');
      assert.equal((await allApprovals(owner, '&status=pending')).find((a: any) => a.id === approvalId).assignedTo, null);

      // Validation.
      const emptyBody = await app.api('POST', `/api/v1/approvals/${approvalId}/assign`, {
        token: supA.token,
        body: {},
      });
      assert.equal(emptyBody.status, 400);
      assert.equal(emptyBody.body.error.code, 'validation_failed');
      const badId = await app.api('POST', '/api/v1/approvals/not-a-uuid/assign', {
        token: supA.token,
        body: { assigneeId: null },
      });
      assert.equal(badId.status, 400);
      assert.equal(badId.body.error.code, 'validation_failed');
      const unknown = await assign('00000000-0000-4000-8000-000000000000', supA, null);
      assert.equal(unknown.status, 404);
      assert.equal(unknown.body.error.code, 'not_found');

      // Tenancy: a supervisor of another organization cannot assign this approval,
      // and org1 cannot touch an approval that belongs to another organization.
      const otherOwner = await app.register('otherOwner');
      const otherOrg = await app.createOrg(otherOwner.token);
      const otherYard = await app.createYard(otherOwner.token, otherOrg.id, 'Foreign Yard');
      const foreign = await app.pool.query<{ id: string }>(
        `INSERT INTO approvals (yard_id, kind, summary, proposal, requested_by)
         VALUES ($1, 'deliverable_draft', 'Foreign draft', $2::jsonb, $3)
         RETURNING id`,
        [otherYard.id, JSON.stringify({ title: 'Foreign' }), otherOwner.userId]
      );
      const foreignAssign = await assign(foreign.rows[0]!.id, supA, supA.userId);
      assert.equal(foreignAssign.status, 403);
      assert.equal(foreignAssign.body.error.code, 'forbidden');
      const foreignApprove = await decide(foreign.rows[0]!.id, supA, 'approved');
      assert.equal(foreignApprove.status, 403);
      const foreignList = await app.api('GET', `/api/v1/orgs/${otherOrg.id}/approvals?limit=100`, {
        token: otherOwner.token,
      });
      assert.equal(foreignList.status, 200);
      assert.deepEqual(
        foreignList.body.approvals.map((a: any) => a.id),
        [foreign.rows[0]!.id]
      );

      // Clean up the pending approval through rejection.
      assert.equal((await decide(approvalId, supA, 'rejected')).status, 200);
    });

    test('the self-approval rule is unchanged by assignment: a supervisor still cannot decide their own request', async () => {
      // supA runs the draft themselves → supA is the requester.
      const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
        token: supA.token,
        body: { mode: 'draft-deliverable', prompt: 'Self approval check' },
      });
      assert.equal(queued.status, 202, JSON.stringify(queued.body));
      const finished = await waitForRun(app, supA.token, queued.body.run.id);
      const approvalId = finished.body.approval.id;

      // Even assigned to themselves, self-approval is refused.
      const selfAssigned = await assign(approvalId, supA, supA.userId);
      assert.equal(selfAssigned.status, 200, JSON.stringify(selfAssigned.body));
      const selfDecide = await decide(approvalId, supA, 'approved');
      assert.equal(selfDecide.status, 403);
      assert.equal(selfDecide.body.error.code, 'forbidden');
      assert.equal(selfDecide.body.error.message, 'You cannot decide your own approval request.');

      // Another supervisor assigned to the approval can decide it.
      assert.equal((await assign(approvalId, supA, supB.userId)).status, 200);
      const bySupB = await decide(approvalId, supB, 'approved');
      assert.equal(bySupB.status, 200, JSON.stringify(bySupB.body));
      assert.equal(bySupB.body.approval.status, 'applied');
      assert.equal(bySupB.body.deliverable.title, 'Draft: Self approval check');
      assert.equal(bySupB.body.deliverable.status, 'scoped');
    });

    test('the approvals list filters by assignedTo=me, none and a user id', async () => {
      const mine = await createDeliverable('Filter me');
      const proposed = await proposeTransition(mine.id);
      const approvalId = proposed.approval.id;
      assert.equal((await assign(approvalId, supA, supB.userId)).status, 200);

      const forSupB = await app.api('GET', `/api/v1/orgs/${orgId}/approvals?assignedTo=me&limit=100`, {
        token: supB.token,
      });
      assert.equal(forSupB.status, 200);
      assert.ok(forSupB.body.approvals.some((a: any) => a.id === approvalId));
      assert.ok(forSupB.body.approvals.every((a: any) => a.assignedTo === supB.userId));

      const forSupA = await app.api('GET', `/api/v1/orgs/${orgId}/approvals?assignedTo=me&limit=100`, {
        token: supA.token,
      });
      assert.equal(forSupA.status, 200);
      assert.equal(
        forSupA.body.approvals.some((a: any) => a.id === approvalId),
        false
      );

      const pool = await app.api('GET', `/api/v1/orgs/${orgId}/approvals?assignedTo=none&limit=100`, {
        token: supA.token,
      });
      assert.equal(pool.status, 200);
      assert.ok(pool.body.approvals.every((a: any) => a.assignedTo === null));
      assert.equal(
        pool.body.approvals.some((a: any) => a.id === approvalId),
        false
      );

      const byUserId = await app.api('GET', `/api/v1/orgs/${orgId}/approvals?assignedTo=${supB.userId}&limit=100`, {
        token: supA.token,
      });
      assert.equal(byUserId.status, 200);
      assert.ok(byUserId.body.approvals.some((a: any) => a.id === approvalId));

      const invalid = await app.api('GET', `/api/v1/orgs/${orgId}/approvals?assignedTo=someone`, {
        token: supA.token,
      });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.body.error.code, 'validation_failed');

      assert.equal((await decide(approvalId, supB, 'rejected')).status, 200);
    });
  });
});

/** Answers transition runs from a fixed script so wrong proposals can be tested. */
class ProposeProvider implements AiProvider {
  readonly name = 'scripted';
  readonly model = 'scripted-1';
  readonly available = true;
  private readonly inner = new StubProvider();

  async run(input: AiRunInput): Promise<AiRunOutput> {
    if (input.mode === 'transition-deliverable') {
      if (input.prompt.includes('[bad-status]')) {
        return { structured: { to: 'verified', rationale: 'Jump straight to verified.' }, tokensIn: 1, tokensOut: 1 };
      }
      if (input.prompt.includes('[bad-schema]')) {
        return { structured: { to: 'shipped', rationale: 'Unknown status.' }, tokensIn: 1, tokensOut: 1 };
      }
    }
    return this.inner.run(input);
  }
}

describe('Approval gate depth — a proposal that is not the next status fails the run', () => {
  let app: TestApp;
  let owner: Account;
  let builder: Account;
  let orgId: string;
  let yardId: string;

  before(async () => {
    app = await setupTestApp({ ai: new ProposeProvider() });
    owner = await app.register('owner');
    builder = await app.register('builder');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    yardId = (await app.createYard(owner.token, orgId, 'Scripted Gate Yard')).id;
  });

  after(async () => {
    await app.close();
  });

  async function scopedDeliverable(title: string) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token: builder.token,
      body: {
        title,
        contract: {
          domainConstraint: 'Within the scripted yard',
          architecturalBoundary: 'Test module only',
          definitionOfDone: 'All stages complete',
        },
        stages: [{ title: 'Only stage' }],
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  test('a wrong or schema-invalid "to" fails the run with invalid_output, records no approval and writes agent_run.failed', async () => {
    const deliverable = await scopedDeliverable('Wrong status');
    const approvalsBefore = await app.pool.query('SELECT count(*)::int AS n FROM approvals');

    const wrongStatus = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'transition-deliverable', deliverableId: deliverable.id, prompt: 'Propose [bad-status]' },
    });
    assert.equal(wrongStatus.status, 202);
    const failed = await waitForRun(app, builder.token, wrongStatus.body.run.id);
    assert.equal(failed.body.run.status, 'failed');
    assert.equal(failed.body.run.errorCode, 'invalid_output');
    assert.ok(failed.body.run.error.startsWith('Model output failed validation:'), failed.body.run.error);
    assert.ok(failed.body.run.error.includes('"verified" is not the next status'), failed.body.run.error);
    assert.equal(failed.body.approval, undefined);

    const badSchema = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'transition-deliverable', deliverableId: deliverable.id, prompt: 'Propose [bad-schema]' },
    });
    assert.equal(badSchema.status, 202);
    const failedSchema = await waitForRun(app, builder.token, badSchema.body.run.id);
    assert.equal(failedSchema.body.run.status, 'failed');
    assert.equal(failedSchema.body.run.errorCode, 'invalid_output');
    assert.equal(failedSchema.body.approval, undefined);

    const approvalsAfter = await app.pool.query('SELECT count(*)::int AS n FROM approvals');
    assert.equal(approvalsAfter.rows[0].n, approvalsBefore.rows[0].n, 'no approval is created by a failed proposal');

    const detail = await app.api('GET', `/api/v1/yards/${yardId}`, { token: owner.token });
    assert.equal(detail.body.deliverables[0].status, 'scoped');

    const logbook = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token: owner.token });
    const failedEvents = logbook.body.events.filter((e: any) => e.verb === 'agent_run.failed');
    assert.equal(failedEvents.length, 2);
    assert.equal(failedEvents[0].payload.errorCode, 'invalid_output');
    assert.equal(failedEvents[0].payload.mode, 'transition-deliverable');
    assert.equal(failedEvents[0].actorAgentSlug, 'transition-planner');
  });

  test('the autonomy table still holds for scripted runs: a valid next-status proposal creates its approval', async () => {
    const deliverable = await scopedDeliverable('Right status');
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'transition-deliverable', deliverableId: deliverable.id, prompt: 'Propose the next step' },
    });
    assert.equal(queued.status, 202);
    const finished = await waitForRun(app, builder.token, queued.body.run.id);
    assert.equal(finished.body.run.status, 'succeeded', JSON.stringify(finished.body.run));
    assert.equal(finished.body.approval.kind, 'status_transition');
    assert.equal(finished.body.approval.proposal.from, 'scoped');
    assert.equal(finished.body.approval.proposal.to, 'executing');
  });
});
