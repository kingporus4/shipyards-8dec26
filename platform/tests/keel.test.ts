import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setupTestApp, type TestApp } from './helpers.ts';

describe('Keel — yards, deliverables, lifecycle, verification gate', () => {
  let app: TestApp;

  before(async () => {
    app = await setupTestApp();
  });

  after(async () => {
    await app.close();
  });

  async function freshYard(name = 'PropPulse AI') {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const yard = await app.createYard(owner.token, org.id, name);
    return { owner, org, yard };
  }

  const fullContract = {
    domainConstraint: 'Within yard scope',
    architecturalBoundary: 'Target module only',
    definitionOfDone: 'All stages done and passing evidence recorded',
  };

  async function makeDeliverable(token: string, yardId: string, body: Record<string, unknown>) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token,
      body: { contract: fullContract, ...body },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return { deliverable: res.body.deliverable, etag: res.headers.get('etag') };
  }

  test('yard slugs: derived + suffixed + explicit + duplicate 409 + list momentum', async () => {
    const { owner, org } = await freshYard('placeholder');

    const a = await app.createYard(owner.token, org.id, 'PropPulse AI');
    assert.equal(a.slug, 'proppulse-ai');
    const b = await app.createYard(owner.token, org.id, 'PropPulse AI');
    assert.equal(b.slug, 'proppulse-ai-2');

    const explicit = await app.api('POST', `/api/v1/orgs/${org.id}/yards`, {
      token: owner.token,
      body: { name: 'Custom Yard', slug: 'my-yard' },
    });
    assert.equal(explicit.status, 201);
    assert.equal(explicit.body.yard.slug, 'my-yard');

    const dup = await app.api('POST', `/api/v1/orgs/${org.id}/yards`, {
      token: owner.token,
      body: { name: 'Another', slug: 'my-yard' },
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'slug_taken');

    const invalid = await app.api('POST', `/api/v1/orgs/${org.id}/yards`, {
      token: owner.token,
      body: { name: 'Bad', slug: 'Bad Slug!' },
    });
    assert.equal(invalid.status, 400);

    const list = await app.api('GET', `/api/v1/orgs/${org.id}/yards`, { token: owner.token });
    assert.equal(list.status, 200);
    assert.equal(list.body.yards.length, 4);
    for (const y of list.body.yards) {
      assert.equal(y.momentum.totalDeliverables, 0);
      assert.equal(y.momentum.completionPct, 0);
      assert.equal(y.momentum.readinessLabel, 'Ready to scope');
      assert.equal(y.momentum.readinessTone, 'neutral');
    }
  });

  test('deliverables: contract, ordered stages, positions, momentum, stage toggle', async () => {
    const { owner, yard } = await freshYard();
    const { deliverable, etag } = await makeDeliverable(owner.token, yard.id, {
      title: 'Billing engine',
      contract: {
        domainConstraint: 'Payments only',
        architecturalBoundary: 'src/modules/billing',
        definitionOfDone: 'Invoice generated and reconciled',
      },
      stages: [{ title: 'Design' }, { title: 'Build' }, { title: 'Verify' }],
    });
    assert.equal(etag, '"v1"');
    assert.equal(deliverable.status, 'scoped');
    assert.equal(deliverable.version, 1);
    assert.equal(deliverable.position, 0);
    assert.equal(deliverable.sourceRunId, null);
    assert.deepEqual(deliverable.contract, {
      domainConstraint: 'Payments only',
      architecturalBoundary: 'src/modules/billing',
      definitionOfDone: 'Invoice generated and reconciled',
    });
    assert.deepEqual(
      deliverable.stages.map((s: any) => [s.title, s.position, s.completed, s.completedAt]),
      [
        ['Design', 0, false, null],
        ['Build', 1, false, null],
        ['Verify', 2, false, null],
      ]
    );

    const second = await makeDeliverable(owner.token, yard.id, { title: 'Notifications' });
    assert.equal(second.deliverable.position, 1);
    assert.deepEqual(second.deliverable.stages, []);

    const detail = await app.api('GET', `/api/v1/yards/${yard.id}`, { token: owner.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.deliverables.length, 2);
    assert.equal(detail.body.momentum.totalDeliverables, 2);
    assert.equal(detail.body.momentum.scopedCount, 2);
    assert.equal(detail.body.momentum.stepsTotal, 3);
    assert.equal(detail.body.momentum.stepsDone, 0);
    assert.equal(detail.body.momentum.completionPct, 0);
    assert.equal(detail.body.momentum.readinessLabel, '2 scoped');

    const firstStage = deliverable.stages[0];
    const done = await app.api('POST', `/api/v1/stages/${firstStage.id}/complete`, {
      token: owner.token,
      body: { completed: true },
    });
    assert.equal(done.status, 200);
    assert.equal(done.body.stage.completed, true);
    assert.ok(typeof done.body.stage.completedAt === 'string');

    const again = await app.api('POST', `/api/v1/stages/${firstStage.id}/complete`, {
      token: owner.token,
      body: { completed: true },
    });
    assert.equal(again.status, 200);
    assert.equal(again.body.stage.completedAt, done.body.stage.completedAt, 'idempotent re-complete keeps timestamp');

    const mid = await app.api('GET', `/api/v1/yards/${yard.id}`, { token: owner.token });
    assert.equal(mid.body.momentum.stepsDone, 1);
    assert.equal(mid.body.momentum.completionPct, 33);

    const reopened = await app.api('POST', `/api/v1/stages/${firstStage.id}/complete`, {
      token: owner.token,
      body: { completed: false },
    });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.body.stage.completed, false);
    assert.equal(reopened.body.stage.completedAt, null);
  });

  test('optimistic concurrency: If-Match required, stale versions 409, version bumps', async () => {
    const { owner, yard } = await freshYard();
    const { deliverable } = await makeDeliverable(owner.token, yard.id, {
      title: 'Billing engine',
      contract: { domainConstraint: 'A', architecturalBoundary: 'B', definitionOfDone: 'C' },
    });
    const path = `/api/v1/deliverables/${deliverable.id}`;

    const noHeader = await app.api('PATCH', path, { token: owner.token, body: { title: 'New title' } });
    assert.equal(noHeader.status, 422);
    assert.equal(noHeader.body.error.code, 'precondition_required');

    const wrongVersion = await app.api('PATCH', path, {
      token: owner.token,
      body: { title: 'New title' },
      headers: { 'if-match': '"v99"' },
    });
    assert.equal(wrongVersion.status, 409);
    assert.equal(wrongVersion.body.error.code, 'version_conflict');
    assert.equal(wrongVersion.body.error.details.currentVersion, 1);

    const ok = await app.api('PATCH', path, {
      token: owner.token,
      body: { title: 'Billing engine v2' },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.deliverable.version, 2);
    assert.equal(ok.body.deliverable.title, 'Billing engine v2');
    assert.equal(ok.headers.get('etag'), '"v2"');
    assert.equal(ok.body.deliverable.contract.definitionOfDone, 'C');

    const stale = await app.api('PATCH', path, {
      token: owner.token,
      body: { title: 'Lost update' },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'version_conflict');
    assert.equal(stale.body.error.details.currentVersion, 2);

    const contractPatch = await app.api('PATCH', path, {
      token: owner.token,
      body: { contract: { definitionOfDone: 'D2' } },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(contractPatch.status, 200);
    assert.equal(contractPatch.body.deliverable.version, 3);
    assert.equal(contractPatch.body.deliverable.contract.domainConstraint, 'A');
    assert.equal(contractPatch.body.deliverable.contract.definitionOfDone, 'D2');

    const empty = await app.api('PATCH', path, {
      token: owner.token,
      body: {},
      headers: { 'if-match': '"v3"' },
    });
    assert.equal(empty.status, 400);
    assert.equal(empty.body.error.code, 'invalid_request');

    // Banner without quotes is tolerated.
    const lenient = await app.api('PATCH', path, {
      token: owner.token,
      body: { title: 'Billing engine v3' },
      headers: { 'if-match': 'v3' },
    });
    assert.equal(lenient.status, 200);
    assert.equal(lenient.body.deliverable.version, 4);
  });

  test('lifecycle is forward-only; verified requires linked passing evidence', async () => {
    const { owner, yard } = await freshYard();
    const { deliverable } = await makeDeliverable(owner.token, yard.id, {
      title: 'Billing engine',
      stages: [{ title: 'Ship it' }],
    });
    const statusPath = `/api/v1/deliverables/${deliverable.id}/status`;

    const skip = await app.api('POST', statusPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(skip.status, 422);
    assert.equal(skip.body.error.code, 'invalid_transition');
    assert.equal(skip.body.error.details.allowedNext, 'executing');

    const stale = await app.api('POST', statusPath, {
      token: owner.token,
      body: { to: 'executing', expectedVersion: 99 },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'version_conflict');

    const executing = await app.api('POST', statusPath, { token: owner.token, body: { to: 'executing' } });
    assert.equal(executing.status, 200);
    assert.equal(executing.body.deliverable.status, 'executing');
    assert.equal(executing.body.deliverable.version, 2);
    assert.equal(executing.headers.get('etag'), '"v2"');

    const skip2 = await app.api('POST', statusPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(skip2.status, 422);
    assert.equal(skip2.body.error.code, 'invalid_transition');
    assert.equal(skip2.body.error.details.allowedNext, 'checks_passing');

    const checks = await app.api('POST', statusPath, { token: owner.token, body: { to: 'checks_passing' } });
    assert.equal(checks.status, 200);
    assert.equal(checks.body.deliverable.version, 3);

    // Stage is still incomplete → gate refuses with stages_incomplete first (OD-26).
    const openStage = await app.api('POST', statusPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(openStage.status, 422);
    assert.equal(openStage.body.error.code, 'stages_incomplete');

    // Complete the stage before checking evidence_required.
    const doneStage = await app.api('POST', `/api/v1/stages/${deliverable.stages[0].id}/complete`, {
      token: owner.token,
      body: { completed: true },
    });
    assert.equal(doneStage.status, 200);

    const noEvidence = await app.api('POST', statusPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(noEvidence.status, 422);
    assert.equal(noEvidence.body.error.code, 'evidence_required');

    const insertEvidence = (deliverableId: string | null, kind: string, summary: unknown) =>
      app.pool.query(
        `INSERT INTO evidence (yard_id, deliverable_id, kind, source, external_ref, summary, created_by)
         VALUES ($1, $2, $3, 'test', 'ref', $4::jsonb, $5)`,
        [yard.id, deliverableId, kind, JSON.stringify(summary), owner.userId]
      );

    // Evidence linked to a different deliverable (or none) must not unlock the gate.
    await insertEvidence(null, 'ai_audit', { verdict: 'pass' });
    const stillBlocked = await app.api('POST', statusPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(stillBlocked.status, 422);
    assert.equal(stillBlocked.body.error.code, 'evidence_required');

    await insertEvidence(deliverable.id, 'manual_signoff', { note: 'Founder reviewed' });
    const verified = await app.api('POST', statusPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(verified.status, 200);
    assert.equal(verified.body.deliverable.status, 'verified');
    assert.equal(verified.body.deliverable.version, 4);

    const backwards = await app.api('POST', statusPath, { token: owner.token, body: { to: 'scoped' } });
    assert.equal(backwards.status, 422);
    assert.equal(backwards.body.error.code, 'invalid_transition');

    const unknown = await app.api('POST', statusPath, { token: owner.token, body: { to: 'shipped' } });
    assert.equal(unknown.status, 422);
    assert.equal(unknown.body.error.code, 'invalid_status');

    // A failing audit does not unlock the gate; a passing one does.
    const second = await makeDeliverable(owner.token, yard.id, { title: 'Search index' });
    const secondPath = `/api/v1/deliverables/${second.deliverable.id}/status`;
    await app.api('POST', secondPath, { token: owner.token, body: { to: 'executing' } });
    await app.api('POST', secondPath, { token: owner.token, body: { to: 'checks_passing' } });

    await insertEvidence(second.deliverable.id, 'ai_audit', { verdict: 'needs-work' });
    const failingAudit = await app.api('POST', secondPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(failingAudit.status, 422);
    assert.equal(failingAudit.body.error.code, 'evidence_required');

    await insertEvidence(second.deliverable.id, 'ai_audit', { verdict: 'pass' });
    const passingAudit = await app.api('POST', secondPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(passingAudit.status, 200);
    assert.equal(passingAudit.body.deliverable.status, 'verified');
  });

  test('RBAC: reviewers read but cannot mutate; outsiders are rejected; unknown ids 404', async () => {
    const { owner, org, yard } = await freshYard();
    const { deliverable } = await makeDeliverable(owner.token, yard.id, {
      title: 'Billing engine',
      stages: [{ title: 'Stage 1' }],
    });
    const reviewer = await app.register('reviewer');
    const added = await app.addMember(owner.token, org.id, reviewer.email, 'reviewer');
    assert.equal(added.status, 201);

    const read = await app.api('GET', `/api/v1/yards/${yard.id}`, { token: reviewer.token });
    assert.equal(read.status, 200);

    const create = await app.api('POST', `/api/v1/yards/${yard.id}/deliverables`, {
      token: reviewer.token,
      body: { title: 'Nope' },
    });
    assert.equal(create.status, 403);
    assert.equal(create.body.error.code, 'forbidden');

    const patch = await app.api('PATCH', `/api/v1/deliverables/${deliverable.id}`, {
      token: reviewer.token,
      body: { title: 'Nope' },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(patch.status, 403);

    const status = await app.api('POST', `/api/v1/deliverables/${deliverable.id}/status`, {
      token: reviewer.token,
      body: { to: 'executing' },
    });
    assert.equal(status.status, 403);

    const stage = await app.api('POST', `/api/v1/stages/${deliverable.stages[0].id}/complete`, {
      token: reviewer.token,
      body: { completed: true },
    });
    assert.equal(stage.status, 403);

    const outsider = await app.register('outsider');
    const denied = await app.api('GET', `/api/v1/yards/${yard.id}`, { token: outsider.token });
    assert.equal(denied.status, 403);

    const missing = await app.api('GET', '/api/v1/yards/00000000-0000-4000-8000-000000000000', {
      token: owner.token,
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, 'not_found');
  });

  test('OD-24: contract completeness enforced on create, patch, and leaving scoped', async () => {
    const { owner, yard } = await freshYard();

    // Missing contract object on manual create → 422 contract_incomplete.
    const noContract = await app.api('POST', `/api/v1/yards/${yard.id}/deliverables`, {
      token: owner.token,
      body: { title: 'Incomplete deliverable' },
    });
    assert.equal(noContract.status, 422);
    assert.equal(noContract.body.error.code, 'contract_incomplete');
    assert.deepEqual(noContract.body.error.details.missingFields, [
      'domainConstraint',
      'architecturalBoundary',
      'definitionOfDone',
    ]);

    // Whitespace-only contract field on create → 422 contract_incomplete.
    const blankField = await app.api('POST', `/api/v1/yards/${yard.id}/deliverables`, {
      token: owner.token,
      body: {
        title: 'Blank field deliverable',
        contract: { domainConstraint: 'Payments', architecturalBoundary: '   ', definitionOfDone: 'Tests pass' },
      },
    });
    assert.equal(blankField.status, 422);
    assert.equal(blankField.body.error.code, 'contract_incomplete');
    assert.deepEqual(blankField.body.error.details.missingFields, ['architecturalBoundary']);

    // Complete deliverable allowed, then blanking a field via PATCH is refused.
    const { deliverable } = await makeDeliverable(owner.token, yard.id, { title: 'Complete scope' });
    const blankPatch = await app.api('PATCH', `/api/v1/deliverables/${deliverable.id}`, {
      token: owner.token,
      body: { contract: { definitionOfDone: '  ' } },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(blankPatch.status, 422);
    assert.equal(blankPatch.body.error.code, 'contract_incomplete');
    assert.deepEqual(blankPatch.body.error.details.missingFields, ['definitionOfDone']);

    // Simulate a pre-existing incomplete deliverable in DB: cannot leave scoped until completed.
    const legacy = await app.pool.query<{ id: string }>(
      `INSERT INTO deliverables
         (yard_id, title, contract_domain_constraint, contract_architectural_boundary,
          contract_definition_of_done, position, created_by)
       VALUES ($1, 'Legacy draft', 'Domain only', '', '', 9, $2)
       RETURNING id`,
      [yard.id, owner.userId]
    );
    const legacyId = legacy.rows[0]!.id;
    const blocked = await app.api('POST', `/api/v1/deliverables/${legacyId}/status`, {
      token: owner.token,
      body: { to: 'executing' },
    });
    assert.equal(blocked.status, 422);
    assert.equal(blocked.body.error.code, 'contract_incomplete');
    assert.deepEqual(blocked.body.error.details.missingFields, ['architecturalBoundary', 'definitionOfDone']);

    // Filling the missing contract fields allows advancing past scoped.
    const fixed = await app.api('PATCH', `/api/v1/deliverables/${legacyId}`, {
      token: owner.token,
      body: {
        contract: {
          architecturalBoundary: 'src/legacy',
          definitionOfDone: 'Verified end to end',
        },
      },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(fixed.status, 200);
    const advanced = await app.api('POST', `/api/v1/deliverables/${legacyId}/status`, {
      token: owner.token,
      body: { to: 'executing' },
    });
    assert.equal(advanced.status, 200);
    assert.equal(advanced.body.deliverable.status, 'executing');
  });

  test('OD-26: verification gate refuses incomplete stages with stages_incomplete even when evidence exists', async () => {
    const { owner, yard } = await freshYard();
    const { deliverable } = await makeDeliverable(owner.token, yard.id, {
      title: 'Gated deliverable',
      stages: [{ title: 'Stage A' }, { title: 'Stage B' }],
    });
    const statusPath = `/api/v1/deliverables/${deliverable.id}/status`;
    await app.api('POST', statusPath, { token: owner.token, body: { to: 'executing' } });
    await app.api('POST', statusPath, { token: owner.token, body: { to: 'checks_passing' } });

    // Record passing manual sign-off before completing stages.
    const signoff = await app.api('POST', `/api/v1/yards/${yard.id}/evidence/manual-signoff`, {
      token: owner.token,
      body: { deliverableId: deliverable.id, note: 'Reviewed spec and ready after stages.' },
    });
    assert.equal(signoff.status, 201);

    // Complete only Stage A → Stage B remains incomplete.
    await app.api('POST', `/api/v1/stages/${deliverable.stages[0].id}/complete`, {
      token: owner.token,
      body: { completed: true },
    });

    const blocked = await app.api('POST', statusPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(blocked.status, 422);
    assert.equal(blocked.body.error.code, 'stages_incomplete');
    assert.deepEqual(
      blocked.body.error.details.incompleteStages.map((s: any) => s.title),
      ['Stage B']
    );

    // Complete Stage B → manual sign-off + complete stages unlocks verified.
    await app.api('POST', `/api/v1/stages/${deliverable.stages[1].id}/complete`, {
      token: owner.token,
      body: { completed: true },
    });
    const verified = await app.api('POST', statusPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(verified.status, 200);
    assert.equal(verified.body.deliverable.status, 'verified');
  });

  test('OD-28: verified deliverables freeze title, contract, and stages', async () => {
    const { owner, yard } = await freshYard();
    const { deliverable } = await makeDeliverable(owner.token, yard.id, {
      title: 'Frozen deliverable',
      stages: [{ title: 'Ship it' }],
    });
    const statusPath = `/api/v1/deliverables/${deliverable.id}/status`;
    await app.api('POST', `/api/v1/stages/${deliverable.stages[0].id}/complete`, {
      token: owner.token,
      body: { completed: true },
    });
    await app.api('POST', statusPath, { token: owner.token, body: { to: 'executing' } });
    await app.api('POST', statusPath, { token: owner.token, body: { to: 'checks_passing' } });
    await app.api('POST', `/api/v1/yards/${yard.id}/evidence/manual-signoff`, {
      token: owner.token,
      body: { deliverableId: deliverable.id, note: 'Approved for freeze test.' },
    });
    const verified = await app.api('POST', statusPath, { token: owner.token, body: { to: 'verified' } });
    assert.equal(verified.status, 200);
    const v = verified.body.deliverable.version;

    // PATCH title/contract with current version → 422 deliverable_frozen.
    const patchTitle = await app.api('PATCH', `/api/v1/deliverables/${deliverable.id}`, {
      token: owner.token,
      body: { title: 'Post-verification rename' },
      headers: { 'if-match': `"v${v}"` },
    });
    assert.equal(patchTitle.status, 422);
    assert.equal(patchTitle.body.error.code, 'deliverable_frozen');

    const patchContract = await app.api('PATCH', `/api/v1/deliverables/${deliverable.id}`, {
      token: owner.token,
      body: { contract: { definitionOfDone: 'Moving the goalposts' } },
      headers: { 'if-match': `"v${v}"` },
    });
    assert.equal(patchContract.status, 422);
    assert.equal(patchContract.body.error.code, 'deliverable_frozen');

    // Stale version still reports 409 version_conflict first.
    const stale = await app.api('PATCH', `/api/v1/deliverables/${deliverable.id}`, {
      token: owner.token,
      body: { title: 'Stale edit' },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'version_conflict');

    // Stage toggle on verified deliverable → 422 deliverable_frozen.
    const reopen = await app.api('POST', `/api/v1/stages/${deliverable.stages[0].id}/complete`, {
      token: owner.token,
      body: { completed: false },
    });
    assert.equal(reopen.status, 422);
    assert.equal(reopen.body.error.code, 'deliverable_frozen');
  });
});
