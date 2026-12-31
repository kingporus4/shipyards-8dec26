import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EvidenceCard } from '../src/features/yard/EvidenceCard.tsx';
import { ApprovalsTab } from '../src/features/yard/ApprovalsTab.tsx';
import { DeliverableRoles } from '../src/features/yard/DeliverableRoles.tsx';
import { DeliverableDetail } from '../src/features/yard/DeliverableDetail.tsx';
import { api } from '../src/lib/api.ts';
import {
  APPROVAL_KIND_LABEL,
  MODE_LABEL,
  asAiRiskReview,
  asAiTestPlan,
  asDocumentDraftProposal,
  describeEvent,
  evidenceKindLabel,
  gateStateFor,
  isPassingEvidence,
} from '../src/lib/describe.ts';
import { ToastProvider } from '../src/state/toast.tsx';
import type {
  Agent,
  Approval,
  Deliverable,
  DocumentDraftProposal,
  Evidence,
  LogbookEvent,
  Member,
} from '../src/lib/types.ts';

const origFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = origFetch;
});

const members: Member[] = [
  { userId: 'user-owner', email: 'grace@test.local', name: 'Grace Owner', role: 'owner', joinedAt: '2026-12-20T09:00:00.000Z' },
  { userId: 'user-builder', email: 'ada@test.local', name: 'Ada Builder', role: 'builder', joinedAt: '2026-12-21T09:00:00.000Z' },
];

const qaAgent: Agent = {
  slug: 'qa-engineer',
  name: 'QA Engineer',
  kind: 'builder',
  capabilities: ['test-plan', 'qa-review'],
  defaultMode: 'qa-test-plan',
  enabled: true,
  version: '1.0.0',
  tools: ['read:yard', 'read:deliverable', 'read:evidence'],
  source: 'builtin',
  reviewStatus: 'approved',
};

const securityAgent: Agent = {
  slug: 'security-reviewer',
  name: 'Security Reviewer',
  kind: 'reviewer',
  capabilities: ['security-review', 'risk-triage'],
  defaultMode: 'security-risk-review',
  enabled: true,
  version: '1.0.0',
  tools: ['read:yard', 'read:deliverable', 'read:evidence'],
  source: 'builtin',
  reviewStatus: 'approved',
};

const docsAgent: Agent = {
  slug: 'documentation-engineer',
  name: 'Documentation Engineer',
  kind: 'builder',
  capabilities: ['documentation-draft', 'runbook'],
  defaultMode: 'documentation-draft',
  enabled: true,
  version: '1.0.0',
  tools: ['read:yard', 'read:deliverable', 'read:evidence'],
  source: 'builtin',
  reviewStatus: 'approved',
};

function evidence(kind: Evidence['kind'], summary: Record<string, unknown>, overrides: Partial<Evidence> = {}): Evidence {
  return {
    id: 'ev-1',
    yardId: 'yard-1',
    deliverableId: 'del-1',
    kind,
    source: 'foundry',
    externalRef: 'run-1234abcd-0000',
    url: null,
    summary,
    observedAt: '2026-12-31T10:00:00.000Z',
    createdBy: 'user-builder',
    ...overrides,
  };
}

const testPlan = {
  summary: 'Covers the ledger invariants and the reconciliation entry point.',
  cases: [
    { title: 'Ledger balances after import', steps: ['Import a statement', 'Open the ledger'], expected: 'Balances match the statement.' },
    { title: 'Per-broker totals reconcile', steps: ['Filter by broker'], expected: 'Totals equal the statement lines.' },
    { title: 'Duplicate import is rejected', steps: ['Import the same file twice'], expected: 'The second import is refused.' },
    { title: 'Empty statement is accepted', steps: ['Import an empty file'], expected: 'No rows are written.' },
  ],
  model: 'stub-1',
  provider: 'stub',
  requestedByName: 'Ada Builder',
};

const riskReview = {
  risk: 'high',
  summary: 'Two open stages leave the release path unverified.',
  findings: [
    { title: 'No access control review', severity: 'critical', detail: 'The contract does not name who may import statements.', recommendation: 'Name the roles allowed to import.' },
    { title: 'Stage still open', severity: 'medium', detail: 'Build is not complete.', recommendation: 'Complete the Build stage.' },
    { title: 'No runbook', severity: 'low', detail: 'Operators have no recovery steps.', recommendation: 'Draft a runbook.' },
  ],
  model: 'stub-1',
  provider: 'stub',
  requestedByName: 'Ada Builder',
};

describe('agent roles (M3.6, OD-5) — evidence cards, approvals, specialist agents panel', () => {
  it('renders a QA test plan evidence card with cases, steps, expected results and footer (full and compact)', () => {
    const full = renderToStaticMarkup(
      createElement(EvidenceCard, { evidence: evidence('ai_test_plan', testPlan), deliverables: [] })
    );
    assert.ok(full.includes('QA test plan'));
    assert.ok(full.includes('advisory'));
    assert.ok(full.includes(testPlan.summary));
    assert.ok(full.includes('4 cases'));
    assert.ok(full.includes('Ledger balances after import'));
    assert.ok(full.includes('Import a statement'));
    assert.ok(full.includes('Balances match the statement.'));
    assert.ok(full.includes('Duplicate import is rejected'));
    assert.ok(full.includes('qa-engineer'));
    assert.ok(full.includes('Ada Builder'));
    assert.ok(full.includes('stub · stub-1'));
    assert.ok(full.includes('run-1234'));

    const compact = renderToStaticMarkup(
      createElement(EvidenceCard, { evidence: evidence('ai_test_plan', testPlan), compact: true })
    );
    assert.ok(compact.includes('4 cases · showing 3'));
    assert.ok(compact.includes('Duplicate import is rejected'));
    assert.ok(!compact.includes('Empty statement is accepted'));
    assert.ok(compact.includes('+1 more in the Evidence tab.'));
    assert.ok(!compact.includes('qa-engineer'));
  });

  it('renders a security risk review evidence card with the risk level and findings (full, compact, empty)', () => {
    const full = renderToStaticMarkup(
      createElement(EvidenceCard, { evidence: evidence('ai_risk_review', riskReview), deliverables: [] })
    );
    assert.ok(full.includes('Risk · high'));
    assert.ok(full.includes('advisory'));
    assert.ok(full.includes('3 findings'));
    assert.ok(full.includes('No access control review'));
    assert.ok(full.includes('critical'));
    assert.ok(full.includes('Name the roles allowed to import.'));
    assert.ok(full.includes('security-reviewer'));

    const compact = renderToStaticMarkup(
      createElement(EvidenceCard, { evidence: evidence('ai_risk_review', riskReview), compact: true })
    );
    assert.ok(compact.includes('3 findings · showing 2'));
    assert.ok(!compact.includes('No runbook'));
    assert.ok(compact.includes('+1 more in the Evidence tab.'));

    const clean = renderToStaticMarkup(
      createElement(EvidenceCard, {
        evidence: evidence('ai_risk_review', { risk: 'low', summary: 'Nothing outstanding.', findings: [] }),
        compact: true,
      })
    );
    assert.ok(clean.includes('Risk · low'));
    assert.ok(clean.includes('No findings were raised.'));
  });

  it('labels, normalisers and the verification gate treat advisory evidence as non-passing', () => {
    assert.equal(MODE_LABEL['qa-test-plan'], 'QA test plan');
    assert.equal(MODE_LABEL['security-risk-review'], 'Security risk review');
    assert.equal(MODE_LABEL['documentation-draft'], 'Documentation draft');
    assert.equal(APPROVAL_KIND_LABEL.document_draft, 'Document draft');
    assert.equal(evidenceKindLabel('ai_test_plan'), 'QA test plan');
    assert.equal(evidenceKindLabel('ai_risk_review'), 'Security risk review');

    const plan = asAiTestPlan({ summary: 's', cases: [{ title: 't', steps: ['a', 2], expected: 'e' }, 'junk'] });
    assert.equal(plan.cases.length, 1);
    assert.deepEqual(plan.cases[0]!.steps, ['a', '2']);
    assert.equal(asAiTestPlan({}).cases.length, 0);

    const review = asAiRiskReview({ risk: 'bogus', findings: [{ title: 'f', severity: 'bogus' }] });
    assert.equal(review.risk, 'medium');
    assert.equal(review.findings[0]!.severity, 'medium');
    assert.equal(asAiRiskReview({ risk: 'low' }).findings.length, 0);

    const proposal = asDocumentDraftProposal({ title: 'Runbook: Billing', kind: 'runbook', body: '# Steps', deliverableTitle: 'Billing engine' });
    assert.deepEqual(proposal, { title: 'Runbook: Billing', kind: 'runbook', body: '# Steps', deliverableTitle: 'Billing engine' });
    assert.equal(asDocumentDraftProposal({ title: 'x', kind: 'weird', body: 'b' })!.kind, 'note');
    assert.equal(asDocumentDraftProposal({ title: 'x', body: '' }), null);
    assert.equal(asDocumentDraftProposal({}), null);

    const testPlanEv = evidence('ai_test_plan', testPlan);
    const riskEv = evidence('ai_risk_review', riskReview);
    const auditPass = evidence('ai_audit', { verdict: 'pass', summary: 'ok', gaps: [] });
    assert.equal(isPassingEvidence(testPlanEv), false);
    assert.equal(isPassingEvidence(riskEv), false);
    assert.equal(isPassingEvidence(auditPass), true);

    const deliverable = {
      id: 'del-1',
      stages: [{ id: 's1', deliverableId: 'del-1', position: 0, title: 'Design', completed: true, completedAt: '2026-12-31T10:00:00.000Z' }],
    } as unknown as Deliverable;
    assert.equal(gateStateFor(deliverable, [testPlanEv, riskEv]).satisfied, false);
    assert.equal(gateStateFor(deliverable, [testPlanEv, riskEv]).evidenceSatisfied, false);
    assert.equal(gateStateFor(deliverable, [testPlanEv, riskEv, auditPass]).satisfied, true);
  });

  it('describes the new logbook events in plain language', () => {
    const base = { id: 1, orgId: 'org-1', yardId: 'yard-1', actorUserId: null, actorName: null, subjectType: null, subjectId: null, createdAt: '2026-12-31T10:00:00.000Z' };
    const planEv = describeEvent({ ...base, verb: 'evidence.recorded', payload: { kind: 'ai_test_plan', cases: 4 } } as unknown as LogbookEvent);
    assert.equal(planEv.title, 'QA test plan recorded');
    assert.equal(planEv.detail, '4 cases · advisory evidence');
    assert.equal(planEv.tone, 'neutral');

    const riskEv = describeEvent({ ...base, verb: 'evidence.recorded', payload: { kind: 'ai_risk_review', risk: 'high', findings: 3 } } as unknown as LogbookEvent);
    assert.equal(riskEv.title, 'Security risk review recorded');
    assert.equal(riskEv.detail, 'Risk: high · 3 findings · advisory evidence');
    assert.equal(riskEv.tone, 'warn');

    const auditEv = describeEvent({ ...base, verb: 'evidence.recorded', payload: { verdict: 'pass' } } as unknown as LogbookEvent);
    assert.equal(auditEv.title, 'Audit evidence recorded');
    assert.equal(auditEv.detail, 'Verdict: pass');

    const approved = describeEvent({
      ...base,
      verb: 'approval.approved',
      payload: { kind: 'document_draft', documentId: 'abcd1234-0000', title: 'Runbook: Billing engine' },
    } as unknown as LogbookEvent);
    assert.equal(approved.title, 'Document draft approved');
    assert.equal(approved.detail, 'Document created: Runbook: Billing engine');
    assert.equal(approved.tone, 'ok');

    const draftApproved = describeEvent({ ...base, verb: 'approval.approved', payload: { kind: 'deliverable_draft' } } as unknown as LogbookEvent);
    assert.equal(draftApproved.detail, 'Draft applied to the yard');
  });

  const docProposal: DocumentDraftProposal = {
    title: 'Runbook: Billing engine',
    kind: 'runbook',
    body: '# Runbook\n\n1. Import statements.\n2. Reconcile per broker.',
    deliverableTitle: 'Billing engine',
  };

  function docApproval(overrides: Partial<Approval> = {}): Approval {
    return {
      id: 'ap-doc',
      yardId: 'yard-1',
      agentRunId: 'run-doc-12345678',
      deliverableId: 'del-1',
      kind: 'document_draft',
      summary: 'Document draft: Runbook: Billing engine',
      proposal: { ...docProposal },
      status: 'pending',
      requestedBy: 'user-builder',
      decidedBy: null,
      decisionNote: null,
      decidedAt: null,
      assignedTo: null,
      assignedBy: null,
      assignedAt: null,
      documentId: null,
      createdAt: '2026-12-31T10:00:00.000Z',
      ...overrides,
    };
  }

  function renderApprovals(approvals: Approval[], role: 'owner' | 'supervisor' | 'builder' = 'owner') {
    return renderToStaticMarkup(
      createElement(
        ToastProvider,
        null,
        createElement(ApprovalsTab, {
          approvals,
          loading: false,
          error: null,
          onRetry: () => undefined,
          role,
          currentUserId: 'user-owner',
          members,
          onChanged: () => undefined,
        })
      )
    );
  }

  it('renders a pending document draft approval with its proposed document and the right approve label', () => {
    const html = renderApprovals([docApproval()]);
    assert.ok(html.includes('Document draft'));
    assert.ok(html.includes('Proposed document'));
    assert.ok(html.includes('Runbook'));
    assert.ok(html.includes('for Billing engine'));
    assert.ok(html.includes('# Runbook'));
    assert.ok(html.includes('Approve &amp; create document'));
    assert.ok(html.includes('Approving creates the document in Documents; rejecting leaves the yard unchanged.'));
    assert.ok(!html.includes('Approve &amp; create deliverable'));
    assert.ok(html.includes('Requested by Ada Builder'));
  });

  it('shows the created document id on an applied document draft and survives a malformed proposal', () => {
    const applied = renderApprovals([
      docApproval({ status: 'applied', decidedBy: 'user-owner', decidedAt: '2026-12-31T10:05:00.000Z', documentId: 'doc-9876abcd-1111' }),
    ]);
    assert.ok(applied.includes('Approved &amp; applied by Grace Owner'));
    assert.ok(applied.includes('document doc-9876'));
    assert.ok(!applied.includes('Approve &amp; create document'));

    const malformed = renderApprovals([docApproval({ proposal: { title: 'Only a title' } })]);
    assert.ok(malformed.includes('Document draft: Runbook: Billing engine'));
    assert.ok(!malformed.includes('Proposed document'));
  });

  it('tells a requesting supervisor that a document draft needs another decider', () => {
    const html = renderToStaticMarkup(
      createElement(
        ToastProvider,
        null,
        createElement(ApprovalsTab, {
          approvals: [docApproval()],
          loading: false,
          error: null,
          onRetry: () => undefined,
          role: 'supervisor',
          currentUserId: 'user-builder',
          members,
          onChanged: () => undefined,
        })
      )
    );
    assert.ok(html.includes('You requested this document draft'));
  });

  it('renders the Specialist agents panel with one card per role and enables the actions', () => {
    const html = renderSpecialist({ agents: [qaAgent, securityAgent, docsAgent] });
    assert.ok(html.includes('Specialist agents'));
    assert.ok(html.includes('QA Engineer'));
    assert.ok(html.includes('Security Reviewer'));
    assert.ok(html.includes('Documentation Engineer'));
    assert.ok(html.includes('Write test plan'));
    assert.ok(html.includes('Run risk review'));
    assert.ok(html.includes('Draft document'));
    assert.ok(html.includes('advisory evidence'));
    assert.ok(!html.includes('title="AI gateway not configured"'));
    assert.ok(!html.includes('title="No QA Engineer agent installed in this Yard"'));
    assert.ok(!/title="Requires the builder role"/.test(html));
  });

  it('disables specialist actions with a reason when AI is off, the agent is missing, the role is wrong or the deliverable is read-only', () => {
    const noAi = renderSpecialist({ agents: [qaAgent, securityAgent, docsAgent], aiAvailable: false });
    assert.ok(noAi.includes('title="AI gateway not configured"'));
    assert.match(noAi, /disabled=""[^>]*title="AI gateway not configured"|title="AI gateway not configured"[^>]*disabled=""/);

    const missing = renderSpecialist({ agents: [] });
    assert.ok(missing.includes('title="No QA Engineer agent installed in this Yard"'));
    assert.ok(missing.includes('title="No Security Reviewer agent installed in this Yard"'));
    assert.ok(missing.includes('title="No Documentation Engineer agent installed in this Yard"'));

    const reviewer = renderSpecialist({ agents: [qaAgent], canBuild: false });
    assert.ok(reviewer.includes('Running specialist agents requires the builder role.'));

    const readOnly = renderSpecialist({ agents: [qaAgent, securityAgent, docsAgent], readOnly: true });
    assert.ok(readOnly.includes('title="This deliverable is read-only"'));
  });

  it('renders the Specialist agents section inside DeliverableDetail', () => {
    const deliverable = {
      id: 'del-1',
      yardId: 'yard-1',
      position: 0,
      title: 'Billing engine',
      status: 'scoped',
      version: 2,
      contract: { domainConstraint: 'a', architecturalBoundary: 'b', definitionOfDone: 'c' },
      stages: [],
      sourceRunId: null,
      archivedAt: null,
      owner: null,
      dependsOn: [],
      blockedBy: [],
      blocked: false,
      blocks: [],
      reviewState: 'not_in_review',
      createdAt: '2026-12-30T08:00:00.000Z',
      updatedAt: '2026-12-30T08:05:00.000Z',
    } as unknown as Deliverable;
    const html = renderToStaticMarkup(
      createElement(
        ToastProvider,
        null,
        createElement(DeliverableDetail, {
          yardId: 'yard-1',
          deliverable,
          evidence: [],
          canBuild: true,
          agents: [qaAgent, securityAgent, docsAgent],
          aiAvailable: true,
          members,
          yardDeliverables: [],
          yardArchived: false,
          onLocalChange: () => undefined,
          onChanged: () => undefined,
        })
      )
    );
    assert.ok(html.includes('Specialist agents'));
    assert.ok(html.includes('Write test plan'));
    assert.ok(html.includes('Run risk review'));
    assert.ok(html.includes('Draft document'));
  });

  it('api client decides a document draft approval and returns the created document', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return new Response(
        JSON.stringify({
          approval: docApproval({ status: 'applied', documentId: 'doc-1' }),
          document: { id: 'doc-1', yardId: 'yard-1', title: 'Runbook: Billing engine', kind: 'runbook', body: '# Runbook', version: 1, createdBy: 'user-owner', updatedBy: 'user-owner', createdAt: '2026-12-31T10:05:00.000Z', updatedAt: '2026-12-31T10:05:00.000Z' },
          role: 'owner',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as typeof fetch;
    const res = await api.decideApproval('ap-doc', { decision: 'approved' });
    assert.equal(calls[0]!.url, '/api/v1/approvals/ap-doc/decide');
    assert.equal(calls[0]!.init?.method, 'POST');
    assert.equal(res.document?.title, 'Runbook: Billing engine');
    assert.equal(res.approval.documentId, 'doc-1');
  });
});

function renderSpecialist(opts: {
  agents: Agent[];
  aiAvailable?: boolean;
  canBuild?: boolean;
  readOnly?: boolean;
}) {
  return renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(DeliverableRoles, {
        yardId: 'yard-1',
        deliverableId: 'del-1',
        canBuild: opts.canBuild ?? true,
        agents: opts.agents,
        aiAvailable: opts.aiAvailable ?? true,
        readOnly: opts.readOnly ?? false,
        onChanged: () => undefined,
      })
    )
  );
}
