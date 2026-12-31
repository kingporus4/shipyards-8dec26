import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EvaluationsTab } from '../src/features/yard/EvaluationsTab.tsx';
import { api } from '../src/lib/api.ts';
import {
  EVALUATION_OUTCOME_LABEL,
  REVIEW_OUTCOME_LABEL,
  describeEvaluationVerdict,
} from '../src/lib/describe.ts';
import type {
  Agent,
  AgentEvaluation,
  AgentEvaluationSummary,
  ProvidersResponse,
} from '../src/lib/types.ts';

const origFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = origFetch;
});

const agents: Agent[] = [
  {
    slug: 'deliverable-auditor',
    name: 'Deliverable Auditor',
    kind: 'reviewer',
    capabilities: ['deliverable-audit'],
    defaultMode: 'audit-deliverable',
    enabled: true,
    version: '1.0.0',
    tools: ['read:yard', 'read:deliverable', 'read:evidence'],
    source: 'builtin',
    reviewStatus: 'approved',
  },
  {
    slug: 'solution-architect',
    name: 'Solution Architect',
    kind: 'builder',
    capabilities: ['deliverable-drafting'],
    defaultMode: 'draft-deliverable',
    enabled: true,
    version: '1.0.0',
    tools: ['read:yard', 'read:deliverables'],
    source: 'builtin',
    reviewStatus: 'approved',
  },
];

function evaluation(overrides: Partial<AgentEvaluation>): AgentEvaluation {
  return {
    id: 'eval-1',
    orgId: 'org-1',
    yardId: 'yard-1',
    runId: 'run-1',
    deliverableId: 'deliv-1',
    agentSlug: 'deliverable-auditor',
    agentVersion: '1.0.0',
    mode: 'audit-deliverable',
    provider: 'openai',
    model: 'gpt-4o-mini',
    evaluator: 'rules-v1',
    outcome: 'succeeded',
    errorCode: null,
    verdict: 'pass',
    gaps: 0,
    previousVerdict: null,
    regression: false,
    regressionReason: null,
    approvalId: null,
    reviewOutcome: null,
    tokensIn: 120,
    tokensOut: 40,
    createdAt: '2026-12-30T12:00:00.000Z',
    ...overrides,
  };
}

const evaluations: AgentEvaluation[] = [
  evaluation({
    id: 'eval-reg',
    runId: 'run-reg',
    verdict: 'needs-work',
    gaps: 1,
    previousVerdict: 'pass',
    regression: true,
    regressionReason: 'audit verdict regressed: pass → needs-work (previous evaluation eval-pass)',
    createdAt: '2026-12-30T12:03:00.000Z',
  }),
  evaluation({
    id: 'eval-pass',
    runId: 'run-pass',
    createdAt: '2026-12-30T12:01:00.000Z',
  }),
  evaluation({
    id: 'eval-draft',
    runId: 'run-draft',
    deliverableId: null,
    agentSlug: 'solution-architect',
    mode: 'draft-deliverable',
    provider: 'gemini',
    model: 'gemini-3.1-flash-lite',
    verdict: null,
    gaps: null,
    tokensIn: 80,
    tokensOut: 60,
    approvalId: 'approval-1',
    reviewOutcome: 'applied',
    createdAt: '2026-12-30T11:59:00.000Z',
  }),
  evaluation({
    id: 'eval-failed',
    runId: 'run-failed',
    deliverableId: null,
    agentSlug: 'solution-architect',
    mode: 'draft-deliverable',
    provider: 'gemini',
    model: 'gemini-3.1-flash-lite',
    outcome: 'failed',
    errorCode: 'provider_error',
    verdict: null,
    gaps: null,
    tokensIn: null,
    tokensOut: null,
    createdAt: '2026-12-30T11:58:00.000Z',
  }),
];

const summary: AgentEvaluationSummary[] = [
  {
    agentSlug: 'deliverable-auditor',
    agentVersion: '1.0.0',
    mode: 'audit-deliverable',
    evaluations: 2,
    succeeded: 2,
    failed: 0,
    pass: 1,
    needsWork: 1,
    regressions: 1,
    lastAt: '2026-12-30T12:03:00.000Z',
  },
  {
    agentSlug: 'solution-architect',
    agentVersion: '1.0.0',
    mode: 'draft-deliverable',
    evaluations: 2,
    succeeded: 1,
    failed: 1,
    pass: 0,
    needsWork: 0,
    regressions: 0,
    lastAt: '2026-12-30T11:59:00.000Z',
  },
];

const providers: ProvidersResponse = {
  providers: [
    { slug: 'gemini', label: 'Google Gemini', kind: 'external', approved: true, configured: true, available: true, model: 'gemini-3.1-flash-lite', requires: 'GEMINI_API_KEY' },
    { slug: 'openai', label: 'OpenAI', kind: 'external', approved: true, configured: true, available: true, model: 'gpt-4o-mini', requires: 'OPENAI_API_KEY' },
    { slug: 'stub', label: 'Deterministic stub', kind: 'stub', approved: true, configured: false, available: false, model: null, requires: 'AI_PROVIDER=stub' },
  ],
  routing: [
    { mode: 'draft-deliverable', label: 'Deliverable draft', providers: ['gemini', 'openai'] },
    { mode: 'audit-deliverable', label: 'Deliverable audit', providers: ['openai', 'gemini'] },
    { mode: 'transition-deliverable', label: 'Status transition', providers: ['gemini', 'openai'] },
    { mode: 'qa-test-plan', label: 'QA test plan', providers: ['gemini', 'openai'] },
    { mode: 'security-risk-review', label: 'Security risk review', providers: ['gemini', 'openai'] },
    { mode: 'documentation-draft', label: 'Documentation draft', providers: ['gemini', 'openai'] },
  ],
  active: 'gemini',
  defaultOrder: {
    'draft-deliverable': ['gemini', 'openai'],
    'audit-deliverable': ['gemini', 'openai'],
    'transition-deliverable': ['gemini', 'openai'],
    'qa-test-plan': ['gemini', 'openai'],
    'security-risk-review': ['gemini', 'openai'],
    'documentation-draft': ['gemini', 'openai'],
  },
};

function render(opts: { evaluations?: AgentEvaluation[]; summary?: AgentEvaluationSummary[]; providers?: ProvidersResponse | null } = {}) {
  return renderToStaticMarkup(
    createElement(EvaluationsTab, {
      evaluations: opts.evaluations ?? evaluations,
      summary: opts.summary ?? summary,
      loading: false,
      error: null,
      onRetry: () => undefined,
      providers: opts.providers === undefined ? providers : opts.providers,
      providersLoading: false,
      providersError: null,
      onRetryProviders: () => undefined,
      agents,
    })
  );
}

describe('routing and evaluation — Evaluations tab, providers and routing view', () => {
  it('renders summary cards, evaluation rows with verdict, regression and review outcome', () => {
    const html = render();
    assert.ok(html.includes('Evaluations'));
    assert.ok(html.includes('4 recorded · evaluator rules-v1'));
    // Summary cards.
    assert.ok(html.includes('Deliverable Auditor'));
    assert.ok(html.includes('2 evaluations'));
    assert.ok(html.includes('2 succeeded'));
    assert.ok(html.includes('1 pass'));
    assert.ok(html.includes('1 needs-work'));
    assert.ok(html.includes('1 regression'));
    assert.ok(html.includes('1 failed'));
    // Regression row.
    assert.ok(html.includes('regression · pass → needs-work'));
    assert.ok(html.includes('audit verdict regressed: pass → needs-work (previous evaluation eval-pass)'));
    assert.ok(html.includes('needs-work · 1 gap · previous pass'));
    // Approval-linked draft row shows its review outcome.
    assert.ok(html.includes('review applied'));
    assert.ok(html.includes('tokens 80 in · 60 out'));
    assert.ok(html.includes('gemini/gemini-3.1-flash-lite'));
    // Failed run shows its error code label.
    assert.ok(html.includes('Provider error (provider_error)'));
    assert.ok(html.includes('openai/gpt-4o-mini'));
    assert.ok(html.includes('evaluator rules-v1'));
  });

  it('renders the approved-provider catalog and routing rules with the selected provider per task class', () => {
    const html = render();
    assert.ok(html.includes('Approved providers &amp; routing'));
    assert.ok(html.includes('Google Gemini'));
    assert.ok(html.includes('GEMINI_API_KEY'));
    assert.ok(html.includes('OPENAI_API_KEY'));
    assert.ok(html.includes('AI_PROVIDER=stub'));
    assert.ok(html.includes('not configured'));
    assert.ok(html.includes('available'));
    assert.ok(html.includes('unavailable'));
    assert.ok(html.includes('Active provider: gemini.'));
    assert.ok(html.includes('routes to openai'));
    assert.ok(html.includes('routes to gemini'));
    assert.ok(html.includes('Order:'));

    // With no provider configured the routing rules say so.
    const none = render({
      providers: {
        ...providers,
        active: null,
        providers: providers.providers.map((p) => ({ ...p, configured: false, available: false })),
      },
    });
    assert.ok(none.includes('No provider is configured.'));
    assert.ok(none.includes('no configured provider'));
  });

  it('explains an empty evaluation list', () => {
    const html = render({ evaluations: [], summary: [] });
    assert.ok(html.includes('No evaluations yet. Every finished agent run — succeeded, failed or cancelled — gets one evaluation row'));
    assert.ok(html.includes('4 recorded') === false);
  });

  it('describeEvaluationVerdict, outcome labels and review-outcome labels', () => {
    assert.equal(describeEvaluationVerdict({ verdict: null, gaps: null, previousVerdict: null }), null);
    assert.equal(describeEvaluationVerdict({ verdict: 'pass', gaps: 0, previousVerdict: null }), 'pass');
    assert.equal(
      describeEvaluationVerdict({ verdict: 'needs-work', gaps: 1, previousVerdict: 'pass' }),
      'needs-work · 1 gap · previous pass'
    );
    assert.equal(
      describeEvaluationVerdict({ verdict: 'needs-work', gaps: 3, previousVerdict: null }),
      'needs-work · 3 gaps'
    );
    assert.equal(EVALUATION_OUTCOME_LABEL.succeeded, 'Succeeded');
    assert.equal(EVALUATION_OUTCOME_LABEL.cancelled, 'Cancelled');
    assert.equal(REVIEW_OUTCOME_LABEL.pending, 'review pending');
    assert.equal(REVIEW_OUTCOME_LABEL.applied, 'review applied');
    assert.equal(REVIEW_OUTCOME_LABEL.rejected, 'review rejected');
  });

  it('api client lists providers and evaluations with filters', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url === '/api/v1/providers') {
        return new Response(JSON.stringify(providers), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ evaluations, summary }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const prov = await api.listProviders();
    assert.equal(calls[0]!.url, '/api/v1/providers');
    assert.equal(calls[0]!.init?.method, 'GET');
    assert.equal(prov.active, 'gemini');
    assert.equal(prov.routing.find((r) => r.mode === 'audit-deliverable')?.providers[0], 'openai');

    const listed = await api.listEvaluations('org-1', { yardId: 'yard-1', regressions: true, limit: 10 });
    assert.equal(calls[1]!.url, '/api/v1/orgs/org-1/evaluations?yardId=yard-1&regressions=true&limit=10');
    assert.equal(calls[1]!.init?.method, 'GET');
    assert.equal(listed.evaluations.length, 4);
    assert.equal(listed.summary.length, 2);

    const plain = await api.listEvaluations('org-2');
    assert.equal(calls[2]!.url, '/api/v1/orgs/org-2/evaluations');
    assert.equal(plain.summary[0]!.regressions, 1);
  });
});
