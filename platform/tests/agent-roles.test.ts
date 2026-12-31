import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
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
  name: string;
}

const SPECIALIST_TOOLS = ['read:yard', 'read:deliverable', 'read:evidence', 'read:repository'];

describe('Next agent roles (M3.6, OD-5) — QA Engineer, Security Reviewer, Documentation Engineer', () => {
  let app: TestApp;
  let owner: Account;
  let sup: Account;
  let builder: Account;
  let reviewer: Account;
  let outsider: Account;
  let orgId: string;
  let yardId: string;
  let otherOrgOwner: Account;
  let otherOrgId: string;
  let otherYardId: string;

  before(async () => {
    app = await setupTestApp();
    owner = await app.register('owner');
    sup = await app.register('sup');
    builder = await app.register('builder');
    reviewer = await app.register('reviewer');
    outsider = await app.register('outsider');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, sup.email, 'supervisor')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, reviewer.email, 'reviewer')).status, 201);
    yardId = (await app.createYard(owner.token, orgId, 'Roles Yard')).id;

    otherOrgOwner = await app.register('other-owner');
    otherOrgId = (await app.createOrg(otherOrgOwner.token)).id;
    otherYardId = (await app.createYard(otherOrgOwner.token, otherOrgId, 'Other Roles Yard')).id;
  });

  after(async () => {
    await app.close();
  });

  // ---- helpers --------------------------------------------------------------

  async function createDeliverableIn(yard: string, title: string, stages: string[] = ['Design', 'Build']): Promise<any> {
    const res = await app.api('POST', `/api/v1/yards/${yard}/deliverables`, {
      token: builder.token,
      body: {
        title,
        contract: {
          domainConstraint: `Within ${title}`,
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

  async function completeStage(stageId: string, completed = true): Promise<void> {
    const res = await app.api('POST', `/api/v1/stages/${stageId}/complete`, {
      token: builder.token,
      body: { completed },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }

  async function moveStatus(deliverableId: string, to: string): Promise<any> {
    const res = await app.api('POST', `/api/v1/deliverables/${deliverableId}/status`, {
      token: builder.token,
      body: { to },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  async function enqueue(body: Record<string, unknown>, token: Account = builder, yard: string = yardId) {
    return app.api('POST', `/api/v1/yards/${yard}/agent-runs`, { token: token.token, body });
  }

  async function startRun(body: Record<string, unknown>, token: Account = builder, yard: string = yardId) {
    const res = await enqueue(body, token, yard);
    assert.equal(res.status, 202, JSON.stringify(res.body));
    const finished = await waitForRun(app, token.token, res.body.run.id);
    return finished.body as { run: any; approval?: any; evidence?: any; evaluation?: any };
  }

  async function decide(approvalId: string, account: Account, decision: 'approved' | 'rejected', note?: string) {
    return app.api('POST', `/api/v1/approvals/${approvalId}/decide`, {
      token: account.token,
      body: { decision, ...(note ? { note } : {}) },
    });
  }

  async function yardLogbook(yard: string = yardId): Promise<any[]> {
    const res = await app.api('GET', `/api/v1/yards/${yard}/logbook?limit=100`, { token: owner.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.events;
  }

  async function documentsIn(yard: string = yardId): Promise<any[]> {
    const res = await app.api('GET', `/api/v1/yards/${yard}/documents?limit=100`, { token: owner.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.documents;
  }

  async function evaluationsIn(org: string = orgId, query = ''): Promise<any[]> {
    const res = await app.api('GET', `/api/v1/orgs/${org}/evaluations?limit=100${query}`, { token: owner.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.evaluations;
  }

  // ---- registry, installs, tables ---------------------------------------------

  test('the registry ships the three specialist roles as approved built-ins installed by default in every Yard', async () => {
    const agents = await app.api('GET', '/api/v1/agents', { token: builder.token });
    assert.equal(agents.status, 200);
    const bySlug = Object.fromEntries(agents.body.agents.map((a: any) => [a.slug, a]));
    const expected: Array<[string, string, string, string, string[]]> = [
      ['qa-engineer', 'QA Engineer', 'builder', 'qa-test-plan', ['test-plan', 'qa-review']],
      ['security-reviewer', 'Security Reviewer', 'reviewer', 'security-risk-review', ['security-review', 'risk-triage']],
      ['documentation-engineer', 'Documentation Engineer', 'builder', 'documentation-draft', ['documentation-draft', 'runbook']],
    ];
    for (const [slug, name, kind, mode, capabilities] of expected) {
      const agent = bySlug[slug];
      assert.ok(agent, `agent ${slug} missing from the registry`);
      assert.equal(agent.name, name);
      assert.equal(agent.kind, kind);
      assert.equal(agent.defaultMode, mode);
      assert.deepEqual(agent.capabilities, capabilities);
      assert.equal(agent.version, '1.0.0');
      assert.deepEqual(agent.tools, SPECIALIST_TOOLS);
      assert.equal(agent.source, 'builtin');
      assert.equal(agent.reviewStatus, 'approved');
    }

    const installs = await app.api('GET', `/api/v1/yards/${yardId}/agent-installs`, { token: builder.token });
    assert.equal(installs.status, 200);
    const installed = Object.fromEntries(installs.body.installs.map((i: any) => [i.agentSlug, i]));
    for (const [slug] of expected) {
      assert.ok(installed[slug], `${slug} should be installed in a new Yard by default`);
      assert.equal(installed[slug].version, '1.0.0');
      assert.deepEqual(installed[slug].tools, SPECIALIST_TOOLS);
      assert.equal(installed[slug].installedBy, owner.userId);
    }

    // A Yard created after the migration also gets all seven built-ins.
    const fresh = await app.createYard(owner.token, orgId, 'Fresh Roles Yard');
    const freshInstalls = await app.api('GET', `/api/v1/yards/${fresh.id}/agent-installs`, { token: builder.token });
    const freshSlugs = freshInstalls.body.installs.map((i: any) => i.agentSlug).sort();
    assert.deepEqual(freshSlugs, [
      'deliverable-auditor',
      'documentation-engineer',
      'qa-engineer',
      'security-reviewer',
      'solution-architect',
      'spec-writer',
      'transition-planner',
    ]);
  });

  test('the autonomy table, context contracts and provider routing include the three new task classes', async () => {
    const autonomy = await app.api('GET', '/api/v1/autonomy', { token: builder.token });
    assert.equal(autonomy.status, 200);
    const rows = autonomy.body.taskClasses;
    assert.equal(rows.length, 6);
    const byMode = Object.fromEntries(rows.map((r: any) => [r.mode, r]));
    assert.equal(byMode['qa-test-plan'].label, 'Write a QA test plan');
    assert.equal(byMode['qa-test-plan'].autonomy, 'autonomous');
    assert.equal(byMode['qa-test-plan'].approvalKind, null);
    assert.equal(byMode['qa-test-plan'].produces, 'evidence:ai_test_plan');
    assert.equal(byMode['security-risk-review'].label, 'Review security risk');
    assert.equal(byMode['security-risk-review'].autonomy, 'autonomous');
    assert.equal(byMode['security-risk-review'].approvalKind, null);
    assert.equal(byMode['security-risk-review'].produces, 'evidence:ai_risk_review');
    assert.equal(byMode['documentation-draft'].label, 'Draft a document');
    assert.equal(byMode['documentation-draft'].autonomy, 'approval_required');
    assert.equal(byMode['documentation-draft'].approvalKind, 'document_draft');
    assert.equal(byMode['documentation-draft'].produces, 'approval:document_draft');

    const contracts = await app.api('GET', '/api/v1/context-contracts', { token: builder.token });
    assert.equal(contracts.status, 200);
    assert.equal(contracts.body.contracts.length, 6);
    const contractByMode = Object.fromEntries(contracts.body.contracts.map((c: any) => [c.mode, c]));
    for (const [mode, label] of [
      ['qa-test-plan', 'Write a QA test plan'],
      ['security-risk-review', 'Review security risk'],
      ['documentation-draft', 'Draft a document'],
    ] as const) {
      assert.equal(contractByMode[mode].label, label);
      assert.deepEqual(
        contractByMode[mode].sources.map((s: any) => s.kind),
        ['yard', 'deliverable', 'evidence', 'repository']
      );
      assert.equal(contractByMode[mode].maxBytes, 131072);
    }

    const providers = await app.api('GET', '/api/v1/providers', { token: builder.token });
    assert.equal(providers.status, 200);
    assert.equal(providers.body.routing.length, 6);
    assert.deepEqual(
      providers.body.routing.map((r: any) => [r.mode, r.label, r.providers]),
      [
        ['draft-deliverable', 'Deliverable draft', ['stub']],
        ['audit-deliverable', 'Deliverable audit', ['stub']],
        ['transition-deliverable', 'Status transition', ['stub']],
        ['qa-test-plan', 'QA test plan', ['stub']],
        ['security-risk-review', 'Security risk review', ['stub']],
        ['documentation-draft', 'Documentation draft', ['stub']],
      ]
    );
  });

  // ---- QA Engineer ------------------------------------------------------------

  test('QA Engineer writes an advisory test plan: ai_test_plan evidence, evaluation and run record', async () => {
    const deliverable = await createDeliverable('Test plan target', ['Design', 'Build']);
    await completeStage(deliverable.stages[0].id);

    const started = await enqueue({ mode: 'qa-test-plan', deliverableId: deliverable.id });
    assert.equal(started.status, 202, JSON.stringify(started.body));
    assert.equal(started.body.run.agentSlug, 'qa-engineer');
    assert.equal(started.body.run.mode, 'qa-test-plan');
    const runId = started.body.run.id;

    const finished = await waitForRun(app, builder.token, runId);
    assert.equal(finished.status, 200);
    const result = finished.body;
    assert.equal(result.run.status, 'succeeded', JSON.stringify(result.run));
    assert.equal(result.run.agentSlug, 'qa-engineer');
    assert.equal(result.run.agentVersion, '1.0.0');
    assert.equal(result.run.mode, 'qa-test-plan');
    assert.equal(result.run.deliverableId, deliverable.id);
    assert.equal(result.run.provider, 'stub');
    assert.equal(result.run.model, 'stub-1');
    assert.equal(result.run.requestedBy, builder.userId);
    assert.equal(result.run.error, null);
    assert.equal(result.approval, undefined, 'an autonomous review creates no approval');
    assert.equal(result.evaluation.agentSlug, 'qa-engineer');
    assert.equal(result.evaluation.mode, 'qa-test-plan');
    assert.equal(result.evaluation.outcome, 'succeeded');
    assert.equal(result.evaluation.verdict, null);
    assert.equal(result.evaluation.evaluator, 'rules-v1');
    assert.equal(result.evaluation.approvalId, null);
    assert.equal(result.evaluation.reviewOutcome, null);

    const ev = result.evidence;
    assert.equal(ev.kind, 'ai_test_plan');
    assert.equal(ev.source, 'foundry');
    assert.equal(ev.externalRef, runId);
    assert.equal(ev.deliverableId, deliverable.id);
    assert.equal(ev.createdBy, builder.userId);
    assert.equal(ev.summary.model, 'stub-1');
    assert.equal(ev.summary.provider, 'stub');
    assert.equal(ev.summary.requestedByUserId, builder.userId);
    assert.equal(ev.summary.requestedByName, builder.name);
    assert.match(ev.summary.summary, /Test plan for "Test plan target" covering 2 cases/);
    assert.equal(ev.summary.cases.length, 2);
    for (const c of ev.summary.cases) {
      assert.ok(typeof c.title === 'string' && c.title.length > 0);
      assert.ok(Array.isArray(c.steps) && c.steps.length >= 1);
      assert.ok(typeof c.expected === 'string' && c.expected.length > 0);
    }

    // The context manifest: only the declared sources, no nextStatus for this task class.
    const manifest = result.run.contextManifest;
    assert.equal(manifest.mode, 'qa-test-plan');
    assert.deepEqual(
      manifest.sources.map((s: any) => s.kind),
      ['yard', 'deliverable', 'evidence', 'repository']
    );
    assert.equal(manifest.contractVersion, 2);
    assert.ok(manifest.contextBytes > 0 && manifest.contextBytes <= manifest.maxContextBytes);

    // GET /agent-runs/:runId returns the same result.
    const again = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: reviewer.token });
    assert.equal(again.status, 200);
    assert.equal(again.body.evidence.id, ev.id);
    assert.equal(again.body.evaluation.id, result.evaluation.id);
    assert.equal(again.body.approval, undefined);

    // Yard runs list records the pinned agent version.
    const runs = await app.api('GET', `/api/v1/yards/${yardId}/agent-runs?limit=100`, { token: owner.token });
    assert.equal(runs.status, 200);
    const listed = runs.body.runs.find((r: any) => r.id === runId);
    assert.equal(listed.agentVersion, '1.0.0');
    assert.equal(listed.mode, 'qa-test-plan');

    // Logbook: the run and its evidence, existing verbs only.
    const events = (await yardLogbook()).filter(
      (e: any) => e.subjectId === runId || e.payload?.agentRunId === runId
    );
    const verbs = events.map((e: any) => e.verb).reverse();
    assert.deepEqual(verbs, ['agent_run.created', 'agent_run.succeeded', 'evidence.recorded']);
    const recorded = events.find((e: any) => e.verb === 'evidence.recorded');
    assert.equal(recorded.subjectId, ev.id);
    assert.equal(recorded.actorAgentSlug, 'qa-engineer');
    assert.deepEqual(recorded.payload, {
      kind: 'ai_test_plan',
      deliverableId: deliverable.id,
      cases: 2,
      agentRunId: runId,
      requestedByUserId: builder.userId,
    });
  });

  // ---- Security Reviewer ----------------------------------------------------------

  test('Security Reviewer records a risk review: ai_risk_review evidence with findings, low risk when nothing is open', async () => {
    const deliverable = await createDeliverable('Risk review target', ['Design', 'Build']);
    await completeStage(deliverable.stages[0].id);

    const open = await startRun({ mode: 'security-risk-review', deliverableId: deliverable.id });
    assert.equal(open.run.status, 'succeeded', JSON.stringify(open.run));
    assert.equal(open.run.agentSlug, 'security-reviewer');
    assert.equal(open.run.agentVersion, '1.0.0');
    assert.equal(open.run.mode, 'security-risk-review');
    assert.equal(open.approval, undefined);
    const ev = open.evidence;
    assert.equal(ev.kind, 'ai_risk_review');
    assert.equal(ev.source, 'foundry');
    assert.equal(ev.externalRef, open.run.id);
    assert.equal(ev.deliverableId, deliverable.id);
    assert.equal(ev.summary.risk, 'medium');
    assert.equal(ev.summary.model, 'stub-1');
    assert.equal(ev.summary.provider, 'stub');
    assert.equal(ev.summary.requestedByUserId, builder.userId);
    assert.equal(ev.summary.requestedByName, builder.name);
    assert.match(ev.summary.summary, /1 of 2 stages of "Risk review target" are still open/);
    assert.equal(ev.summary.findings.length, 1);
    assert.equal(ev.summary.findings[0].title, 'Open stage: Build');
    assert.equal(ev.summary.findings[0].severity, 'medium');
    assert.ok(ev.summary.findings[0].detail.length > 0);
    assert.ok(ev.summary.findings[0].recommendation.length > 0);
    assert.equal(open.evaluation.outcome, 'succeeded');
    assert.equal(open.evaluation.verdict, null);
    assert.equal(open.evaluation.mode, 'security-risk-review');

    const events = (await yardLogbook()).filter(
      (e: any) => e.subjectId === open.run.id || e.payload?.agentRunId === open.run.id
    );
    const recorded = events.find((e: any) => e.verb === 'evidence.recorded');
    assert.deepEqual(recorded.payload, {
      kind: 'ai_risk_review',
      deliverableId: deliverable.id,
      risk: 'medium',
      findings: 1,
      agentRunId: open.run.id,
      requestedByUserId: builder.userId,
    });
    assert.deepEqual(
      events.map((e: any) => e.verb).reverse(),
      ['agent_run.created', 'agent_run.succeeded', 'evidence.recorded']
    );

    // With every stage complete the stub finds no open-stage risk.
    await completeStage(deliverable.stages[1].id);
    const closed = await startRun({ mode: 'security-risk-review', deliverableId: deliverable.id });
    assert.equal(closed.run.status, 'succeeded');
    assert.equal(closed.evidence.kind, 'ai_risk_review');
    assert.equal(closed.evidence.summary.risk, 'low');
    assert.equal(closed.evidence.summary.findings.length, 0);
    assert.match(closed.evidence.summary.summary, /All 2 stages of "Risk review target" are complete/);
  });

  // ---- verification gate ------------------------------------------------------------

  test('advisory evidence never satisfies the verification gate; a passing audit still does', async () => {
    const deliverable = await createDeliverable('Gate check', ['Only stage']);
    await completeStage(deliverable.stages[0].id);

    const plan = await startRun({ mode: 'qa-test-plan', deliverableId: deliverable.id });
    assert.equal(plan.evidence.kind, 'ai_test_plan');
    const review = await startRun({ mode: 'security-risk-review', deliverableId: deliverable.id });
    assert.equal(review.evidence.kind, 'ai_risk_review');

    await moveStatus(deliverable.id, 'executing');
    await moveStatus(deliverable.id, 'checks_passing');

    const blocked = await app.api('POST', `/api/v1/deliverables/${deliverable.id}/status`, {
      token: builder.token,
      body: { to: 'verified' },
    });
    assert.equal(blocked.status, 422, JSON.stringify(blocked.body));
    assert.equal(blocked.body.error.code, 'evidence_required');

    const audit = await startRun({ mode: 'audit-deliverable', deliverableId: deliverable.id });
    assert.equal(audit.evidence.kind, 'ai_audit');
    assert.equal(audit.evidence.summary.verdict, 'pass');

    const verified = await moveStatus(deliverable.id, 'verified');
    assert.equal(verified.status, 'verified');
  });

  // ---- enqueue refusals ----------------------------------------------------------------

  test('enqueue refusals: missing, unknown, foreign or archived deliverable and archived Yard write no run row', async () => {
    const missing = await enqueue({ mode: 'qa-test-plan' });
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error.code, 'invalid_request');

    const unknown = await enqueue({
      mode: 'qa-test-plan',
      deliverableId: '00000000-0000-4000-8000-000000000000',
    });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.code, 'not_found');

    const otherYard = await app.createYard(owner.token, orgId, 'Other Roles Yard A');
    const otherDeliverable = await createDeliverableIn(otherYard.id, 'Elsewhere');
    const wrongYard = await enqueue({ mode: 'security-risk-review', deliverableId: otherDeliverable.id });
    assert.equal(wrongYard.status, 404);
    assert.equal(wrongYard.body.error.code, 'not_found');

    const foreignRes = await app.api('POST', `/api/v1/yards/${otherYardId}/deliverables`, {
      token: otherOrgOwner.token,
      body: {
        title: 'Foreign',
        contract: { domainConstraint: 'a', architecturalBoundary: 'b', definitionOfDone: 'c' },
        stages: [{ title: 'Design' }],
      },
    });
    assert.equal(foreignRes.status, 201, JSON.stringify(foreignRes.body));
    const crossOrgDeliverable = foreignRes.body.deliverable;
    const crossOrg = await enqueue({ mode: 'documentation-draft', deliverableId: crossOrgDeliverable.id });
    assert.equal(crossOrg.status, 404);
    assert.equal(crossOrg.body.error.code, 'not_found');

    const archived = await createDeliverable('Archive before review');
    const archiveRes = await app.api('POST', `/api/v1/deliverables/${archived.id}/archive`, {
      token: builder.token,
      body: { expectedVersion: archived.version },
    });
    assert.equal(archiveRes.status, 200, JSON.stringify(archiveRes.body));
    for (const mode of ['qa-test-plan', 'security-risk-review', 'documentation-draft']) {
      const onArchived = await enqueue({ mode, deliverableId: archived.id });
      assert.equal(onArchived.status, 422, mode);
      assert.equal(onArchived.body.error.code, 'deliverable_archived', mode);
    }

    // Archived Yard: the route refuses before anything is queued.
    const yardToArchive = await app.createYard(owner.token, orgId, 'Roles Archived Yard');
    const y = await app.api('POST', `/api/v1/yards/${yardToArchive.id}/archive`, {
      token: owner.token,
      body: { expectedVersion: yardToArchive.version },
    });
    assert.equal(y.status, 200, JSON.stringify(y.body));
    const onArchivedYard = await enqueue({ mode: 'qa-test-plan', deliverableId: otherDeliverable.id }, builder, yardToArchive.id);
    assert.equal(onArchivedYard.status, 422);
    assert.equal(onArchivedYard.body.error.code, 'yard_archived');

    const refused = await app.pool.query(
      "SELECT count(*)::int AS n FROM agent_runs WHERE mode IN ('qa-test-plan', 'security-risk-review', 'documentation-draft') AND deliverable_id IN ($1, $2)",
      [archived.id, otherDeliverable.id]
    );
    assert.equal(refused.rows[0].n, 0, 'refused requests leave no run row');
  });

  // ---- install and grant refusals ---------------------------------------------------------

  test('install and grant refusals: uninstalled, no agent for mode, narrowed grant, wrong mode, unapproved', async () => {
    const installYard = await app.createYard(owner.token, orgId, 'Roles Install Yard');
    const deliverable = await createDeliverableIn(installYard.id, 'Install target');
    const run = (body: Record<string, unknown>) => enqueue(body, builder, installYard.id);

    // Wrong mode and unknown agents are refused before a run exists.
    const mismatch = await run({ mode: 'qa-test-plan', deliverableId: deliverable.id, agentSlug: 'deliverable-auditor' });
    assert.equal(mismatch.status, 422);
    assert.equal(mismatch.body.error.code, 'agent_mode_mismatch');
    const unknownAgent = await run({ mode: 'qa-test-plan', deliverableId: deliverable.id, agentSlug: 'no-such-agent' });
    assert.equal(unknownAgent.status, 422);
    assert.equal(unknownAgent.body.error.code, 'agent_unavailable');

    // A pending (unapproved) agent cannot run even when installed.
    await app.pool.query("UPDATE agents SET review_status = 'pending' WHERE slug = 'security-reviewer'");
    try {
      const notApproved = await run({
        mode: 'security-risk-review',
        deliverableId: deliverable.id,
        agentSlug: 'security-reviewer',
      });
      assert.equal(notApproved.status, 422);
      assert.equal(notApproved.body.error.code, 'agent_not_approved');
    } finally {
      await app.pool.query("UPDATE agents SET review_status = 'approved' WHERE slug = 'security-reviewer'");
    }

    // Uninstall the QA Engineer: the explicit slug is refused as not installed, and without a
    // slug no agent serves the mode any more.
    const uninstall = await app.api('DELETE', `/api/v1/yards/${installYard.id}/agent-installs/qa-engineer`, {
      token: owner.token,
    });
    assert.equal(uninstall.status, 200, JSON.stringify(uninstall.body));
    const explicit = await run({ mode: 'qa-test-plan', deliverableId: deliverable.id, agentSlug: 'qa-engineer' });
    assert.equal(explicit.status, 422);
    assert.equal(explicit.body.error.code, 'agent_not_installed');
    const implicit = await run({ mode: 'qa-test-plan', deliverableId: deliverable.id });
    assert.equal(implicit.status, 422);
    assert.equal(implicit.body.error.code, 'no_agent_for_mode');

    // A builder cannot install or uninstall: admin and above only.
    const builderReinstall = await app.api('POST', `/api/v1/yards/${installYard.id}/agent-installs`, {
      token: builder.token,
      body: { agentSlug: 'qa-engineer' },
    });
    assert.equal(builderReinstall.status, 403);

    // Reinstall with a narrowed grant: the run is refused until every required tool is granted.
    const narrow = await app.api('POST', `/api/v1/yards/${installYard.id}/agent-installs`, {
      token: owner.token,
      body: { agentSlug: 'qa-engineer', tools: ['read:yard'] },
    });
    assert.equal(narrow.status, 201, JSON.stringify(narrow.body));
    const notGranted = await run({ mode: 'qa-test-plan', deliverableId: deliverable.id, agentSlug: 'qa-engineer' });
    assert.equal(notGranted.status, 422);
    assert.equal(notGranted.body.error.code, 'tool_not_granted');
    assert.deepEqual(notGranted.body.error.details.missing, ['read:deliverable', 'read:evidence', 'read:repository']);

    const full = await app.api('POST', `/api/v1/yards/${installYard.id}/agent-installs`, {
      token: owner.token,
      body: { agentSlug: 'qa-engineer' },
    });
    assert.equal(full.status, 200, JSON.stringify(full.body));
    assert.equal(full.body.updated, true);
    const ok = await run({ mode: 'qa-test-plan', deliverableId: deliverable.id, agentSlug: 'qa-engineer' });
    assert.equal(ok.status, 202, JSON.stringify(ok.body));
    const finished = await waitForRun(app, builder.token, ok.body.run.id);
    assert.equal(finished.body.run.status, 'succeeded');
    assert.equal(finished.body.evidence.kind, 'ai_test_plan');
  });

  // ---- Documentation Engineer: approval flow ------------------------------------------------

  test('a documentation-draft run records one pending document_draft approval and creates no Document until approved', async () => {
    const deliverable = await createDeliverable('Billing engine', ['Design', 'Build']);
    const before = (await documentsIn()).length;

    const result = await startRun({ mode: 'documentation-draft', deliverableId: deliverable.id });
    assert.equal(result.run.status, 'succeeded', JSON.stringify(result.run));
    assert.equal(result.run.agentSlug, 'documentation-engineer');
    assert.equal(result.run.agentVersion, '1.0.0');
    assert.equal(result.run.mode, 'documentation-draft');
    assert.equal(result.run.deliverableId, deliverable.id);
    assert.equal(result.evidence, undefined, 'a draft proposal is not evidence');

    const approval = result.approval;
    assert.ok(approval, 'the run must record an approval');
    assert.equal(approval.kind, 'document_draft');
    assert.equal(approval.status, 'pending');
    assert.equal(approval.yardId, yardId);
    assert.equal(approval.deliverableId, deliverable.id);
    assert.equal(approval.agentRunId, result.run.id);
    assert.equal(approval.requestedBy, builder.userId);
    assert.equal(approval.documentId, null);
    assert.equal(approval.decidedBy, null);
    assert.equal(approval.assignedTo, null);
    assert.equal(approval.summary, 'Document draft: Runbook: Billing engine');
    assert.deepEqual(Object.keys(approval.proposal).sort(), ['body', 'deliverableTitle', 'kind', 'title']);
    assert.equal(approval.proposal.title, 'Runbook: Billing engine');
    assert.equal(approval.proposal.kind, 'runbook');
    assert.equal(approval.proposal.deliverableTitle, 'Billing engine');
    assert.match(approval.proposal.body, /^# Billing engine/);
    assert.ok(approval.proposal.body.includes('Within Billing engine'));
    assert.ok(approval.proposal.body.includes('Definition of done'));
    assert.ok(approval.proposal.body.includes('1. Design — open'));
    assert.ok(approval.proposal.body.includes('2. Build — open'));

    // Nothing is created until a decider approves it.
    assert.equal((await documentsIn()).length, before, 'no Document exists before approval');
    const dbDocs = await app.pool.query('SELECT count(*)::int AS n FROM documents WHERE yard_id = $1 AND title = $2', [
      yardId,
      'Runbook: Billing engine',
    ]);
    assert.equal(dbDocs.rows[0].n, 0);

    // Evaluation: approval-linked and waiting for its review.
    assert.equal(result.evaluation.outcome, 'succeeded');
    assert.equal(result.evaluation.approvalId, approval.id);
    assert.equal(result.evaluation.reviewOutcome, 'pending');
    assert.equal(result.evaluation.verdict, null);

    // The run result endpoint surfaces the same approval.
    const again = await app.api('GET', `/api/v1/agent-runs/${result.run.id}`, { token: builder.token });
    assert.equal(again.status, 200);
    assert.equal(again.body.approval.id, approval.id);
    assert.equal(again.body.evidence, undefined);

    // Logbook: existing verbs only, with the document_draft payload.
    const events = (await yardLogbook()).filter(
      (e: any) => e.subjectId === result.run.id || e.subjectId === approval.id || e.payload?.agentRunId === result.run.id
    );
    assert.deepEqual(
      events.map((e: any) => e.verb).reverse(),
      ['agent_run.created', 'agent_run.succeeded', 'approval.requested']
    );
    const requested = events.find((e: any) => e.verb === 'approval.requested');
    assert.equal(requested.subjectId, approval.id);
    assert.equal(requested.actorAgentSlug, null, 'the approval is requested by the member, like other approvals');
    assert.equal(requested.actorUserId, builder.userId);
    assert.deepEqual(requested.payload, {
      approvalId: approval.id,
      agentRunId: result.run.id,
      deliverableId: deliverable.id,
      kind: 'document_draft',
      documentKind: 'runbook',
      summary: 'Document draft: Runbook: Billing engine',
    });
  });

  test('approving a document_draft creates the Document through Wardroom in the same transaction; the decision is final', async () => {
    const deliverable = await createDeliverable('Ledger service', ['Design', 'Build']);
    const result = await startRun({ mode: 'documentation-draft', deliverableId: deliverable.id });
    const approval = result.approval;
    assert.ok(approval);
    assert.equal(result.run.status, 'succeeded');

    // Builders and reviewers cannot decide.
    const builderApprove = await decide(approval.id, builder, 'approved');
    assert.equal(builderApprove.status, 403);
    const reviewerApprove = await decide(approval.id, reviewer, 'approved');
    assert.equal(reviewerApprove.status, 403);

    // A supervisor can decide; applying creates the Document in the same transaction.
    const approved = await decide(approval.id, sup, 'approved', 'Looks accurate.');
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    const decidedApproval = approved.body.approval;
    const document = approved.body.document;
    assert.ok(document, 'the response carries the created Document');
    assert.equal(decidedApproval.status, 'applied');
    assert.equal(decidedApproval.decidedBy, sup.userId);
    assert.equal(decidedApproval.decisionNote, 'Looks accurate.');
    assert.ok(decidedApproval.decidedAt);
    assert.equal(decidedApproval.documentId, document.id);
    assert.equal(approved.body.deliverable, undefined);
    assert.equal(approved.body.role, 'supervisor');

    assert.equal(document.yardId, yardId);
    assert.equal(document.title, 'Runbook: Ledger service');
    assert.equal(document.kind, 'runbook');
    assert.equal(document.version, 1);
    assert.equal(document.createdBy, sup.userId);
    assert.equal(document.body, approval.proposal.body);

    // Wardroom owns the Document: its first version and logbook event exist.
    const detail = await app.api('GET', `/api/v1/documents/${document.id}`, { token: builder.token });
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    assert.equal(detail.body.document.title, 'Runbook: Ledger service');
    assert.equal(detail.body.versions.length, 1);
    assert.equal(detail.body.versions[0].version, 1);
    assert.equal(detail.body.versions[0].createdBy, sup.userId);
    const listed = (await documentsIn()).find((d: any) => d.id === document.id);
    assert.equal(listed.kind, 'runbook');

    const events = (await yardLogbook()).filter(
      (e: any) => e.subjectId === approval.id || e.subjectId === document.id
    );
    const approvedEvent = events.find((e: any) => e.verb === 'approval.approved');
    assert.deepEqual(approvedEvent.payload, {
      kind: 'document_draft',
      documentId: document.id,
      deliverableId: deliverable.id,
      title: 'Runbook: Ledger service',
    });
    const createdEvent = events.find((e: any) => e.verb === 'document.created');
    assert.equal(createdEvent.subjectType, 'document');
    assert.equal(createdEvent.subjectId, document.id);
    assert.equal(createdEvent.actorUserId, sup.userId);
    assert.equal(createdEvent.payload.kind, 'runbook');
    // No new logbook verbs were introduced: only existing ones appear.
    const verbsInYard = new Set((await yardLogbook()).map((e: any) => e.verb));
    for (const verb of verbsInYard) {
      assert.ok(
        !['qa_test_plan.recorded', 'risk_review.recorded', 'document_draft.approved', 'document_draft.requested'].includes(verb),
        `unexpected new verb ${verb}`
      );
    }

    // Evaluation moved to review applied.
    const evaluation = (await evaluationsIn(orgId)).find((e: any) => e.runId === result.run.id);
    assert.equal(evaluation.approvalId, approval.id);
    assert.equal(evaluation.reviewOutcome, 'applied');

    // DB truth: approvals.document_id points at the new Document.
    const row = await app.pool.query('SELECT document_id, status FROM approvals WHERE id = $1', [approval.id]);
    assert.equal(row.rows[0].document_id, document.id);
    assert.equal(row.rows[0].status, 'applied');

    // The decision is final.
    const again = await decide(approval.id, owner, 'approved');
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'already_decided');
    const docsNow = await app.pool.query('SELECT count(*)::int AS n FROM documents WHERE id = $1', [document.id]);
    assert.equal(docsNow.rows[0].n, 1);
  });

  test('rejecting a document_draft creates nothing and closes its evaluation as rejected', async () => {
    const deliverable = await createDeliverable('Rejected draft', ['Design']);
    const result = await startRun({ mode: 'documentation-draft', deliverableId: deliverable.id });
    const approval = result.approval;
    assert.ok(approval);
    const before = (await documentsIn()).length;

    const rejected = await decide(approval.id, owner, 'rejected', 'Not needed yet.');
    assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
    assert.equal(rejected.body.approval.status, 'rejected');
    assert.equal(rejected.body.approval.documentId, null);
    assert.equal(rejected.body.approval.decidedBy, owner.userId);
    assert.equal(rejected.body.approval.decisionNote, 'Not needed yet.');
    assert.equal(rejected.body.document, undefined);

    assert.equal((await documentsIn()).length, before, 'no Document was created');
    const events = (await yardLogbook()).filter((e: any) => e.subjectId === approval.id);
    assert.deepEqual(events.map((e: any) => e.verb).reverse(), ['approval.requested', 'approval.rejected']);
    const evaluation = (await evaluationsIn(orgId)).find((e: any) => e.runId === result.run.id);
    assert.equal(evaluation.reviewOutcome, 'rejected');

    const again = await decide(approval.id, sup, 'approved');
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'already_decided');
  });

  test('a document_draft approval stays pending when the Yard is archived or the stored proposal is malformed', async () => {
    // Archived Yard at decision time: createDocument refuses, the transaction rolls back.
    const yardToArchive = await app.createYard(owner.token, orgId, 'Roles Doc Draft Yard');
    const deliverable = await createDeliverableIn(yardToArchive.id, 'Archived before decision', ['Design']);
    const result = await startRun({ mode: 'documentation-draft', deliverableId: deliverable.id }, builder, yardToArchive.id);
    const approval = result.approval;
    assert.ok(approval);
    const archived = await app.api('POST', `/api/v1/yards/${yardToArchive.id}/archive`, {
      token: owner.token,
      body: { expectedVersion: yardToArchive.version },
    });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));

    const refused = await decide(approval.id, owner, 'approved');
    assert.equal(refused.status, 422, JSON.stringify(refused.body));
    assert.equal(refused.body.error.code, 'yard_archived');

    const stillPending = await app.pool.query('SELECT status, document_id FROM approvals WHERE id = $1', [approval.id]);
    assert.equal(stillPending.rows[0].status, 'pending');
    assert.equal(stillPending.rows[0].document_id, null);
    const docs = await app.pool.query('SELECT count(*)::int AS n FROM documents WHERE yard_id = $1', [yardToArchive.id]);
    assert.equal(docs.rows[0].n, 0);
    const events = await yardLogbook(yardToArchive.id);
    assert.equal(events.filter((e: any) => e.verb === 'document.created').length, 0);
    assert.equal(events.filter((e: any) => e.verb === 'approval.approved').length, 0);
    const evaluation = (await evaluationsIn(orgId, `&yardId=${yardToArchive.id}`)).find(
      (e: any) => e.runId === result.run.id
    );
    assert.equal(evaluation.reviewOutcome, 'pending');

    // Malformed stored proposal: refused without touching the approval or the Yard.
    const malformedYard = await app.createYard(owner.token, orgId, 'Roles Malformed Yard');
    const malformedDeliverable = await createDeliverableIn(malformedYard.id, 'Malformed proposal', ['Design']);
    const second = await startRun(
      { mode: 'documentation-draft', deliverableId: malformedDeliverable.id },
      builder,
      malformedYard.id
    );
    await app.pool.query(`UPDATE approvals SET proposal = '{"title":"Only a title"}'::jsonb WHERE id = $1`, [
      second.approval.id,
    ]);
    const malformed = await decide(second.approval.id, owner, 'approved');
    assert.equal(malformed.status, 422, JSON.stringify(malformed.body));
    assert.equal(malformed.body.error.code, 'invalid_proposal');
    const row = await app.pool.query('SELECT status FROM approvals WHERE id = $1', [second.approval.id]);
    assert.equal(row.rows[0].status, 'pending');
    assert.equal((await documentsIn(malformedYard.id)).length, 0);
  });

  // ---- permissions and tenancy ----------------------------------------------------------------

  test('permissions and tenancy: anonymous 401, reviewer cannot run, outsider 403, cross-org refused', async () => {
    const deliverable = await createDeliverable('Permissions target', ['Design']);

    const anon = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      body: { mode: 'qa-test-plan', deliverableId: deliverable.id },
    });
    assert.equal(anon.status, 401);

    const reviewerRun = await enqueue({ mode: 'qa-test-plan', deliverableId: deliverable.id }, reviewer);
    assert.equal(reviewerRun.status, 403);
    const outsiderRun = await enqueue({ mode: 'qa-test-plan', deliverableId: deliverable.id }, outsider);
    assert.equal(outsiderRun.status, 403);
    const otherOrgRun = await enqueue({ mode: 'qa-test-plan', deliverableId: deliverable.id }, otherOrgOwner);
    assert.equal(otherOrgRun.status, 403);

    const ok = await startRun({ mode: 'qa-test-plan', deliverableId: deliverable.id });
    const docRun = await startRun({ mode: 'documentation-draft', deliverableId: deliverable.id });
    assert.equal(ok.run.status, 'succeeded');
    assert.ok(docRun.approval);

    // Reader access: the reviewer and any org member can read the run; outsiders and other orgs cannot.
    const readByReviewer = await app.api('GET', `/api/v1/agent-runs/${ok.run.id}`, { token: reviewer.token });
    assert.equal(readByReviewer.status, 200);
    assert.equal(readByReviewer.body.evidence.kind, 'ai_test_plan');
    for (const account of [outsider, otherOrgOwner]) {
      const read = await app.api('GET', `/api/v1/agent-runs/${ok.run.id}`, { token: account.token });
      assert.equal(read.status, 403);
      const installs = await app.api('GET', `/api/v1/yards/${yardId}/agent-installs`, { token: account.token });
      assert.equal(installs.status, 403);
    }

    // Another organization cannot decide this Yard's document draft.
    const foreignDecide = await decide(docRun.approval.id, otherOrgOwner, 'approved');
    assert.equal(foreignDecide.status, 403);

    // Tenant isolation for evaluations: each org sees only its own runs.
    const own = await app.api('GET', `/api/v1/orgs/${orgId}/evaluations?mode=qa-test-plan&limit=100`, { token: owner.token });
    assert.equal(own.status, 200);
    assert.ok(own.body.evaluations.length >= 1);
    assert.ok(own.body.evaluations.every((e: any) => e.orgId === orgId));
    assert.ok(own.body.evaluations.some((e: any) => e.runId === ok.run.id));
    const foreign = await app.api('GET', `/api/v1/orgs/${orgId}/evaluations`, { token: otherOrgOwner.token });
    assert.equal(foreign.status, 403);
    const foreignOrg = await app.api('GET', `/api/v1/orgs/${otherOrgId}/evaluations`, { token: owner.token });
    assert.equal(foreignOrg.status, 403);

    // Nobody outside the org can even read the Yard's evidence listing.
    const evOutsider = await app.api('GET', `/api/v1/yards/${yardId}/evidence`, { token: otherOrgOwner.token });
    assert.equal(evOutsider.status, 403);
  });

  // ---- invalid model output ---------------------------------------------------------------------

  test('invalid model output fails each specialist run with invalid_output and records no evidence, approval or document', async () => {
    const invalid: AiProvider = {
      name: 'invalid',
      model: 'invalid-1',
      available: true,
      async run(): Promise<AiRunOutput> {
        return { structured: { unexpected: true }, tokensIn: 1, tokensOut: 2 };
      },
    };
    const badApp = await setupTestApp({ ai: invalid });
    try {
      const badOwner = await badApp.register('bad-owner');
      const badBuilder = await badApp.register('bad-builder');
      const badOrgId = (await badApp.createOrg(badOwner.token)).id;
      assert.equal((await badApp.addMember(badOwner.token, badOrgId, badBuilder.email, 'builder')).status, 201);
      const badYardId = (await badApp.createYard(badOwner.token, badOrgId, 'Bad Output Yard')).id;
      const created = await badApp.api('POST', `/api/v1/yards/${badYardId}/deliverables`, {
        token: badBuilder.token,
        body: {
          title: 'Bad output target',
          contract: { domainConstraint: 'a', architecturalBoundary: 'b', definitionOfDone: 'c' },
          stages: [{ title: 'Design' }],
        },
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const deliverable = created.body.deliverable;

      for (const mode of ['qa-test-plan', 'security-risk-review', 'documentation-draft']) {
        const started = await badApp.api('POST', `/api/v1/yards/${badYardId}/agent-runs`, {
          token: badBuilder.token,
          body: { mode, deliverableId: deliverable.id },
        });
        assert.equal(started.status, 202, JSON.stringify(started.body));
        const finished = await waitForRun(badApp, badBuilder.token, started.body.run.id);
        const body = finished.body;
        assert.equal(body.run.status, 'failed', `${mode}: ${JSON.stringify(body.run)}`);
        assert.equal(body.run.errorCode, 'invalid_output', mode);
        assert.match(body.run.error, /^Model output failed validation/, mode);
        assert.equal(body.approval, undefined, mode);
        assert.equal(body.evidence, undefined, mode);
        assert.equal(body.evaluation.outcome, 'failed', mode);
        assert.equal(body.evaluation.errorCode, 'invalid_output', mode);
        assert.equal(body.evaluation.verdict, null, mode);
        assert.equal(body.evaluation.reviewOutcome, null, mode);
        assert.equal(body.evaluation.agentSlug, started.body.run.agentSlug, mode);
      }

      const counts = await badApp.pool.query(
        `SELECT
           (SELECT count(*)::int FROM evidence WHERE yard_id = $1) AS evidence,
           (SELECT count(*)::int FROM approvals WHERE yard_id = $1) AS approvals,
           (SELECT count(*)::int FROM documents WHERE yard_id = $1) AS documents`,
        [badYardId]
      );
      assert.deepEqual(counts.rows[0], { evidence: 0, approvals: 0, documents: 0 });

      const logbook = await badApp.api('GET', `/api/v1/yards/${badYardId}/logbook?limit=100`, {
        token: badOwner.token,
      });
      assert.equal(logbook.status, 200);
      const failed = logbook.body.events.filter((e: any) => e.verb === 'agent_run.failed');
      assert.equal(failed.length, 3);
      assert.ok(failed.every((e: any) => e.payload.errorCode === 'invalid_output'));
      assert.equal(
        logbook.body.events.filter((e: any) => ['approval.requested', 'evidence.recorded', 'document.created'].includes(e.verb)).length,
        0
      );
    } finally {
      await badApp.close();
    }
  });

  test('a documentation-draft run whose deliverable is archived while the model works fails without drafting a document', async () => {
    // A provider that stops mid-call until the test releases it, so the deliverable can be
    // archived between the model finishing its work and the run recording the draft.
    class GatedStub implements AiProvider {
      readonly name = 'stub';
      readonly model = 'stub-1';
      readonly available = true;
      entered = false;
      private releaseGate: (() => void) | null = null;
      private readonly inner = new StubProvider(0);
      release(): void {
        this.releaseGate?.();
      }
      async run(input: AiRunInput): Promise<AiRunOutput> {
        const output = await this.inner.run(input);
        this.entered = true;
        await new Promise<void>((resolve) => {
          this.releaseGate = resolve;
        });
        return output;
      }
    }
    const gated = new GatedStub();
    const slowApp = await setupTestApp({ ai: gated });
    try {
      const slowOwner = await slowApp.register('slow-owner');
      const slowBuilder = await slowApp.register('slow-builder');
      const slowOrgId = (await slowApp.createOrg(slowOwner.token)).id;
      assert.equal((await slowApp.addMember(slowOwner.token, slowOrgId, slowBuilder.email, 'builder')).status, 201);
      const slowYardId = (await slowApp.createYard(slowOwner.token, slowOrgId, 'Slow Doc Yard')).id;
      const created = await slowApp.api('POST', `/api/v1/yards/${slowYardId}/deliverables`, {
        token: slowBuilder.token,
        body: {
          title: 'Archived mid-run',
          contract: { domainConstraint: 'a', architecturalBoundary: 'b', definitionOfDone: 'c' },
          stages: [{ title: 'Design' }],
        },
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const deliverable = created.body.deliverable;

      const started = await slowApp.api('POST', `/api/v1/yards/${slowYardId}/agent-runs`, {
        token: slowBuilder.token,
        body: { mode: 'documentation-draft', deliverableId: deliverable.id },
      });
      assert.equal(started.status, 202, JSON.stringify(started.body));
      const deadline = Date.now() + 5000;
      while (!gated.entered && Date.now() < deadline) await delay(10);
      assert.ok(gated.entered, 'the worker should have reached the provider');
      const archived = await slowApp.api('POST', `/api/v1/deliverables/${deliverable.id}/archive`, {
        token: slowBuilder.token,
        body: { expectedVersion: deliverable.version },
      });
      assert.equal(archived.status, 200, JSON.stringify(archived.body));
      const archivedRow = await slowApp.pool.query('SELECT archived_at FROM deliverables WHERE id = $1', [
        deliverable.id,
      ]);
      assert.ok(archivedRow.rows[0].archived_at, 'the deliverable must be archived before the run resumes');
      gated.release();

      const finished = await waitForRun(slowApp, slowBuilder.token, started.body.run.id);
      const body = finished.body;
      assert.equal(body.run.status, 'failed', JSON.stringify(body.run));
      assert.equal(body.run.errorCode, 'invalid_output');
      assert.match(body.run.error, /so no document can be drafted for it/);
      assert.equal(body.approval, undefined);
      assert.equal(body.evaluation.outcome, 'failed');

      const counts = await slowApp.pool.query(
        `SELECT
           (SELECT count(*)::int FROM approvals WHERE yard_id = $1) AS approvals,
           (SELECT count(*)::int FROM documents WHERE yard_id = $1) AS documents`,
        [slowYardId]
      );
      assert.deepEqual(counts.rows[0], { approvals: 0, documents: 0 });
    } finally {
      await slowApp.close();
    }
  });
});
