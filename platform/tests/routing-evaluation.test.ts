import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { AppError } from '../src/http/errors.ts';
import {
  OpenAiProvider,
  StubProvider,
  type AiProvider,
  type AiRunInput,
  type AiRunOutput,
  type AiRunOptions,
} from '../src/modules/foundry/provider.ts';
import {
  DEFAULT_ROUTING,
  PROVIDER_CATALOG,
  ProviderRouter,
  createProviderRouter,
  resolveRouting,
  singleProviderRouter,
} from '../src/modules/foundry/routing.ts';
import { setupTestApp, waitForRun, type TestApp } from './helpers.ts';

// ---------------------------------------------------------------------------
// Unit: provider router and the OpenAI-compatible provider
// ---------------------------------------------------------------------------

function baseConfig(overrides: Partial<Config> = {}): Config {
  return {
    port: 0,
    databaseUrl: 'postgres://unused',
    sessionTtlDays: 30,
    cookieSecure: 'auto',
    aiProvider: 'gemini',
    geminiApiKey: null,
    geminiModel: 'gemini-3.1-flash-lite',
    openaiApiKey: null,
    openaiBaseUrl: 'https://api.openai.com/v1',
    openaiModel: 'gpt-4o-mini',
    aiRouting: {},
    githubToken: null,
    authRateLimitPerMin: 10_000,
    aiRateLimitPerMin: 10_000,
    logRequests: false,
    dbPoolMax: 10,
    runWorker: true,
    runWorkerPollMs: 200,
    runWorkerConcurrency: 4,
    aiRunTimeoutMs: 60_000,
    aiStubDelayMs: 0,
    ...overrides,
  };
}

interface FakeProvider extends AiProvider {
  calls: AiRunInput[];
}

function fakeProvider(name: string, model: string, available = true): FakeProvider {
  const calls: AiRunInput[] = [];
  return {
    name,
    model,
    available,
    calls,
    async run(input: AiRunInput): Promise<AiRunOutput> {
      calls.push(input);
      return { structured: { ok: true }, tokensIn: 1, tokensOut: 2 };
    },
  };
}

const input = (mode: AiRunInput['mode']): AiRunInput => ({ mode, prompt: 'p', context: {} });

describe('provider routing (OD-45) — catalog, route order, stub isolation, OpenAI-compatible provider', () => {
  test('approved-provider catalog lists gemini, openai and the stub, all approved', () => {
    assert.deepEqual(
      PROVIDER_CATALOG.map((p) => [p.slug, p.approved, p.kind, p.requires]),
      [
        ['gemini', true, 'external', 'GEMINI_API_KEY'],
        ['openai', true, 'external', 'OPENAI_API_KEY'],
        ['stub', true, 'stub', 'AI_PROVIDER=stub'],
      ]
    );
    assert.deepEqual(DEFAULT_ROUTING, {
      'draft-deliverable': ['gemini', 'openai'],
      'audit-deliverable': ['gemini', 'openai'],
      'transition-deliverable': ['gemini', 'openai'],
      'qa-test-plan': ['gemini', 'openai'],
      'security-risk-review': ['gemini', 'openai'],
      'documentation-draft': ['gemini', 'openai'],
    });
  });

  test('AI_PROVIDER=stub is an explicit stub-only route: external providers are never built or selected', () => {
    const router = createProviderRouter(
      baseConfig({ aiProvider: 'stub', geminiApiKey: 'k', openaiApiKey: 'k' })
    );
    const view = router.describe();
    assert.equal(router.name, 'stub');
    assert.equal(router.model, 'stub-1');
    assert.deepEqual(
      view.routing.map((r) => [r.mode, r.providers]),
      [
        ['draft-deliverable', ['stub']],
        ['audit-deliverable', ['stub']],
        ['transition-deliverable', ['stub']],
        ['qa-test-plan', ['stub']],
        ['security-risk-review', ['stub']],
        ['documentation-draft', ['stub']],
      ]
    );
    assert.equal(view.active, 'stub');
    // Only the stub row is configured; gemini/openai are listed as approved but not configured.
    const bySlug = Object.fromEntries(view.providers.map((p) => [p.slug, p]));
    assert.equal(bySlug.stub.configured, true);
    assert.equal(bySlug.stub.available, true);
    assert.equal(bySlug.gemini.configured, false);
    assert.equal(bySlug.openai.configured, false);
    assert.equal(router.select('draft-deliverable')?.name, 'stub');
    assert.equal(router.bySlug('gemini'), null);
  });

  test('routing rule: default order picks gemini, AI_ROUTING per mode picks the first configured provider', () => {
    const gemini = fakeProvider('gemini', 'gemini-x');
    const openai = fakeProvider('openai', 'gpt-x');
    const both = createProviderRouter(
      baseConfig({ geminiApiKey: 'k', openaiApiKey: 'k' }),
      { providerOverrides: { gemini, openai } }
    );
    for (const mode of ['draft-deliverable', 'audit-deliverable', 'transition-deliverable'] as const) {
      assert.equal(both.select(mode)?.name, 'gemini');
    }
    assert.equal(both.name, 'gemini');
    assert.equal(both.model, 'gemini-x');
    assert.equal(both.available, true);
    assert.equal(both.bySlug('openai')?.name, 'openai');

    const routed = createProviderRouter(
      baseConfig({ geminiApiKey: 'k', openaiApiKey: 'k', aiRouting: { 'audit-deliverable': ['openai', 'gemini'] } }),
      { providerOverrides: { gemini, openai } }
    );
    assert.equal(routed.select('audit-deliverable')?.name, 'openai');
    assert.equal(routed.select('draft-deliverable')?.name, 'gemini');
    assert.equal(routed.select('transition-deliverable')?.name, 'gemini');
    const view = routed.describe();
    assert.equal(view.active, 'gemini');
    assert.deepEqual(
      view.routing.find((r) => r.mode === 'audit-deliverable')?.providers,
      ['openai', 'gemini']
    );
    assert.equal(view.routing.find((r) => r.mode === 'audit-deliverable')?.label, 'Deliverable audit');
    const g = view.providers.find((p) => p.slug === 'gemini')!;
    assert.equal(g.configured, true);
    assert.equal(g.available, true);
    assert.equal(g.model, 'gemini-x');
    assert.equal(g.requires, 'GEMINI_API_KEY');
    assert.equal(view.providers.find((p) => p.slug === 'stub')!.configured, false);

    // Only one configured: every mode falls to it, and an audit routed to the missing one skips to the other.
    const onlyOpenAi = createProviderRouter(baseConfig({ openaiApiKey: 'k' }), {
      providerOverrides: { openai },
    });
    for (const mode of ['draft-deliverable', 'audit-deliverable', 'transition-deliverable'] as const) {
      assert.equal(onlyOpenAi.select(mode)?.name, 'openai');
    }
    assert.equal(onlyOpenAi.name, 'openai');
    assert.equal(onlyOpenAi.bySlug('gemini'), null);
    const onlyGemini = createProviderRouter(baseConfig({ geminiApiKey: 'k' }), { providerOverrides: { gemini } });
    assert.equal(onlyGemini.select('draft-deliverable')?.name, 'gemini');
  });

  test('unknown slugs, unapproved catalog entries and the stub in external routing are skipped', () => {
    const gemini = fakeProvider('gemini', 'gemini-x');
    const openai = fakeProvider('openai', 'gpt-x');
    const router = createProviderRouter(
      baseConfig({
        geminiApiKey: 'k',
        openaiApiKey: 'k',
        aiRouting: { 'draft-deliverable': ['anthropic', 'stub', 'openai'], 'audit-deliverable': ['stub', 'gemini'] },
      }),
      { providerOverrides: { gemini, openai } }
    );
    // 'anthropic' is not in the catalog, 'stub' is not configured/approved in external routing → openai.
    assert.equal(router.select('draft-deliverable')?.name, 'openai');
    assert.equal(router.select('audit-deliverable')?.name, 'gemini');
    assert.equal(router.bySlug('stub'), null);

    // An unapproved catalog entry is never selected, even when the provider is configured.
    const unapproved = new ProviderRouter({
      catalog: PROVIDER_CATALOG.map((e) => (e.slug === 'gemini' ? { ...e, approved: false } : e)),
      providers: new Map([['gemini', gemini]]),
      routing: resolveRouting({}),
    });
    assert.equal(unapproved.select('draft-deliverable'), null);
    assert.equal(unapproved.bySlug('gemini'), null);
    assert.equal(unapproved.available, false);
    const unapprovedView = unapproved.describe();
    assert.equal(unapprovedView.providers.find((p) => p.slug === 'gemini')!.configured, true);
    assert.equal(unapprovedView.providers.find((p) => p.slug === 'gemini')!.available, false);
  });

  test('no approved provider configured: unavailable, 503 ai_not_configured, nothing selected', async () => {
    const router = createProviderRouter(baseConfig());
    assert.equal(router.available, false);
    assert.equal(router.name, 'unconfigured');
    assert.equal(router.model, 'none');
    assert.equal(router.select('draft-deliverable'), null);
    assert.equal(router.describe().active, null);
    await assert.rejects(
      () => router.run(input('draft-deliverable')),
      (err: unknown) =>
        err instanceof AppError && err.status === 503 && err.code === 'ai_not_configured'
    );
  });

  test('tokens: the router gateway dispatches to the provider the mode selects', async () => {
    const gemini = fakeProvider('gemini', 'gemini-x');
    const openai = fakeProvider('openai', 'gpt-x');
    const router = createProviderRouter(
      baseConfig({ geminiApiKey: 'k', openaiApiKey: 'k', aiRouting: { 'audit-deliverable': ['openai', 'gemini'] } }),
      { providerOverrides: { gemini, openai } }
    );
    await router.run(input('audit-deliverable'));
    await router.run(input('draft-deliverable'));
    assert.deepEqual(openai.calls.map((c) => c.mode), ['audit-deliverable']);
    assert.deepEqual(gemini.calls.map((c) => c.mode), ['draft-deliverable']);
  });

  test('resolveRouting and singleProviderRouter', () => {
    assert.deepEqual(resolveRouting({ 'audit-deliverable': ['openai'] }), {
      'draft-deliverable': ['gemini', 'openai'],
      'audit-deliverable': ['openai'],
      'transition-deliverable': ['gemini', 'openai'],
      'qa-test-plan': ['gemini', 'openai'],
      'security-risk-review': ['gemini', 'openai'],
      'documentation-draft': ['gemini', 'openai'],
    });
    const ai = fakeProvider('custom', 'custom-1');
    const router = singleProviderRouter(ai);
    assert.equal(router.select('transition-deliverable'), ai);
    assert.equal(router.bySlug('custom'), ai);
    assert.equal(router.name, 'custom');
    assert.equal(router.model, 'custom-1');
    assert.deepEqual(router.describe().routing[0]!.providers, ['custom']);
    const off = singleProviderRouter(fakeProvider('off', 'none', false));
    assert.equal(off.available, false);
    assert.equal(off.select('draft-deliverable'), null);
  });

  test('OpenAiProvider: Chat Completions wire request, JSON output and usage tokens', async () => {
    const captured: Array<{ url: string; init?: RequestInit }> = [];
    const provider = new OpenAiProvider(
      'sk-test-key',
      'gpt-test-1',
      'https://api.example.test/v1/',
      (async (url: string | URL | Request, init?: RequestInit) => {
        captured.push({ url: String(url), init });
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify({ verdict: 'pass', summary: 'ok', gaps: [] }) } }],
            usage: { prompt_tokens: 12, completion_tokens: 5 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }) as typeof fetch
    );
    assert.equal(provider.name, 'openai');
    assert.equal(provider.model, 'gpt-test-1');
    assert.equal(provider.available, true);

    const controller = new AbortController();
    const result = await provider.run(
      { mode: 'audit-deliverable', prompt: 'Audit it', context: { deliverable: { title: 'Ledger' } } },
      { signal: controller.signal }
    );
    assert.deepEqual(result, {
      structured: { verdict: 'pass', summary: 'ok', gaps: [] },
      tokensIn: 12,
      tokensOut: 5,
    });
    assert.equal(captured.length, 1);
    assert.equal(captured[0]!.url, 'https://api.example.test/v1/chat/completions');
    assert.equal(captured[0]!.init?.method, 'POST');
    const headers = captured[0]!.init?.headers as Record<string, string>;
    assert.equal(headers.authorization, 'Bearer sk-test-key');
    assert.equal(headers['content-type'], 'application/json');
    assert.equal(captured[0]!.init?.signal, controller.signal);
    const body = JSON.parse(String(captured[0]!.init?.body));
    assert.equal(body.model, 'gpt-test-1');
    assert.deepEqual(body.response_format, { type: 'json_object' });
    assert.equal(body.messages[0].role, 'system');
    assert.ok(body.messages[0].content.includes('Deliverable Auditor'));
    assert.equal(body.messages[1].role, 'user');
    assert.deepEqual(JSON.parse(body.messages[1].content), {
      prompt: 'Audit it',
      context: { deliverable: { title: 'Ledger' } },
    });
  });

  test('OpenAiProvider: non-2xx, non-JSON content and missing usage', async () => {
    const make = (respond: () => Response) =>
      new OpenAiProvider('sk-test', 'gpt-test', 'https://api.example.test/v1', (async () => respond()) as typeof fetch);

    await assert.rejects(
      () => make(() => new Response('{"error":"boom"}', { status: 500 })).run(input('draft-deliverable')),
      /OpenAI-compatible provider answered 500\./
    );
    await assert.rejects(
      () =>
        make(
          () =>
            new Response(JSON.stringify({ choices: [{ message: { content: 'not json at all' } }] }), { status: 200 })
        ).run(input('draft-deliverable')),
      /Model returned non-JSON output\./
    );
    const noUsage = await make(
      () =>
        new Response(JSON.stringify({ choices: [{ message: { content: '{"to":"executing","rationale":"ok"}' } }] }), {
          status: 200,
        })
    ).run(input('transition-deliverable'));
    assert.deepEqual(noUsage, {
      structured: { to: 'executing', rationale: 'ok' },
      tokensIn: null,
      tokensOut: null,
    });
  });
});

// ---------------------------------------------------------------------------
// HTTP: two configured providers, routing rule, evaluations per org
// ---------------------------------------------------------------------------

interface Account {
  token: string;
  userId: string;
  email: string;
}

class HookedProvider implements AiProvider {
  readonly available = true;
  readonly calls: AiRunInput[] = [];
  readonly runOptions: Array<AiRunOptions | undefined> = [];
  fail = false;
  private readonly stub = new StubProvider(0);

  constructor(
    readonly name: string,
    readonly model: string
  ) {}

  async run(input: AiRunInput, opts?: AiRunOptions): Promise<AiRunOutput> {
    this.calls.push(input);
    this.runOptions.push(opts);
    if (this.fail) throw new Error(`Simulated ${this.name} outage.`);
    return this.stub.run(input, opts);
  }
}

describe('routing and evaluation (OD-45, OD-46) — two providers, routing rule, evaluation rows per org', () => {
  let app: TestApp;
  let owner: Account;
  let supervisor: Account;
  let builder: Account;
  let reviewer: Account;
  let outsider: Account;
  let orgId: string;
  let outsiderOrgId: string;
  let yardA: string;
  let yardB: string;
  let outsiderYard: string;
  let deliverableId: string;
  let stageIds: string[];
  let gemini: HookedProvider;
  let openai: HookedProvider;

  let draftRunApplied: any;
  let draftRunRejected: any;
  let auditPassRun: any;
  let auditRegressionRun: any;
  let auditRecoveredRun: any;
  let failedRun: any;
  let orgBAuditRunId: string;

  before(async () => {
    gemini = new HookedProvider('gemini', 'gemini-test-1');
    openai = new HookedProvider('openai', 'openai-test-1');
    app = await setupTestApp({
      providers: { gemini, openai },
      config: {
        aiProvider: 'gemini',
        geminiApiKey: 'test-gemini-key',
        openaiApiKey: 'test-openai-key',
        aiRouting: { 'audit-deliverable': ['openai', 'gemini'] },
      },
    });
    owner = await app.register('owner');
    supervisor = await app.register('supervisor');
    builder = await app.register('builder');
    reviewer = await app.register('reviewer');
    outsider = await app.register('outsider');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, supervisor.email, 'supervisor')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, reviewer.email, 'reviewer')).status, 201);
    const outsiderOrg = await app.createOrg(outsider.token);
    outsiderOrgId = outsiderOrg.id;
    outsiderYard = (await app.createYard(outsider.token, outsiderOrg.id, 'Outsider Yard')).id;
    yardA = (await app.createYard(owner.token, orgId, 'Routing Yard A')).id;
    yardB = (await app.createYard(owner.token, orgId, 'Routing Yard B')).id;
  });

  after(async () => {
    await app.close();
  });

  async function createDeliverableIn(yardId: string): Promise<{ id: string; stages: string[] }> {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token: builder.token,
      body: {
        title: 'Ledger reconciliation',
        contract: {
          domainConstraint: 'Inside this Yard only',
          architecturalBoundary: 'Test module only',
          definitionOfDone: 'Stages complete and audited',
        },
        stages: [{ title: 'Scope' }, { title: 'Build' }],
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return { id: res.body.deliverable.id, stages: res.body.deliverable.stages.map((s: any) => s.id) };
  }

  async function setStage(stageId: string, completed: boolean): Promise<void> {
    const res = await app.api('POST', `/api/v1/stages/${stageId}/complete`, {
      token: builder.token,
      body: { completed },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }

  async function startRun(yardId: string, body: Record<string, unknown>) {
    return app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, { token: builder.token, body });
  }

  async function finishedRun(yardId: string, body: Record<string, unknown>) {
    const res = await startRun(yardId, body);
    assert.equal(res.status, 202, JSON.stringify(res.body));
    const done = await waitForRun(app, builder.token, res.body.run.id);
    return { started: res.body, done };
  }

  test('GET /api/v1/providers: approved catalog, routing rules and active provider (401 anonymous)', async () => {
    const anon = await app.api('GET', '/api/v1/providers');
    assert.equal(anon.status, 401);

    const res = await app.api('GET', '/api/v1/providers', { token: builder.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const bySlug = Object.fromEntries(res.body.providers.map((p: any) => [p.slug, p]));
    assert.deepEqual(Object.keys(bySlug).sort(), ['gemini', 'openai', 'stub']);
    assert.equal(bySlug.gemini.approved, true);
    assert.equal(bySlug.gemini.configured, true);
    assert.equal(bySlug.gemini.available, true);
    assert.equal(bySlug.gemini.model, 'gemini-test-1');
    assert.equal(bySlug.gemini.requires, 'GEMINI_API_KEY');
    assert.equal(bySlug.openai.approved, true);
    assert.equal(bySlug.openai.configured, true);
    assert.equal(bySlug.openai.available, true);
    assert.equal(bySlug.openai.model, 'openai-test-1');
    assert.equal(bySlug.openai.requires, 'OPENAI_API_KEY');
    assert.equal(bySlug.stub.configured, false);
    assert.equal(bySlug.stub.available, false);
    assert.equal(bySlug.stub.model, null);
    const routing = Object.fromEntries(res.body.routing.map((r: any) => [r.mode, r.providers]));
    assert.deepEqual(routing, {
      'draft-deliverable': ['gemini', 'openai'],
      'audit-deliverable': ['openai', 'gemini'],
      'transition-deliverable': ['gemini', 'openai'],
      'qa-test-plan': ['gemini', 'openai'],
      'security-risk-review': ['gemini', 'openai'],
      'documentation-draft': ['gemini', 'openai'],
    });
    assert.equal(res.body.active, 'gemini');
  });

  test('routing rule: drafts go to gemini, audits to openai; evaluations are written with the run', async () => {
    // Draft 1 → routed to gemini (default order) → approval requested, evaluation pending review.
    const draft1 = await finishedRun(yardA, { mode: 'draft-deliverable', prompt: 'Ledger reconciliation for brokers' });
    assert.equal(draft1.done.body.run.status, 'succeeded');
    assert.equal(draft1.done.body.run.provider, 'gemini');
    assert.equal(draft1.done.body.run.model, 'gemini-test-1');
    assert.equal(draft1.done.body.approval.kind, 'deliverable_draft');
    draftRunApplied = draft1.done.body;
    assert.equal(draftRunApplied.evaluation.evaluator, 'rules-v1');
    assert.equal(draftRunApplied.evaluation.outcome, 'succeeded');
    assert.equal(draftRunApplied.evaluation.verdict, null);
    assert.equal(draftRunApplied.evaluation.approvalId, draftRunApplied.approval.id);
    assert.equal(draftRunApplied.evaluation.reviewOutcome, 'pending');
    assert.equal(draftRunApplied.evaluation.regression, false);
    assert.equal(draftRunApplied.evaluation.provider, 'gemini');
    assert.equal(draftRunApplied.evaluation.agentSlug, 'solution-architect');
    assert.equal(draftRunApplied.evaluation.agentVersion, '1.0.0');

    // Approve → the evaluation's review outcome becomes applied.
    const approved = await app.api('POST', `/api/v1/approvals/${draftRunApplied.approval.id}/decide`, {
      token: owner.token,
      body: { decision: 'approved' },
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    const afterApprove = await app.api('GET', `/api/v1/agent-runs/${draftRunApplied.run.id}`, { token: reviewer.token });
    assert.equal(afterApprove.body.evaluation.reviewOutcome, 'applied');

    // Draft 2 → rejected approval → review outcome rejected.
    const draft2 = await finishedRun(yardA, { mode: 'draft-deliverable', prompt: 'Another ledger draft' });
    assert.equal(draft2.done.body.run.status, 'succeeded');
    const rejected = await app.api('POST', `/api/v1/approvals/${draft2.done.body.approval.id}/decide`, {
      token: owner.token,
      body: { decision: 'rejected', note: 'Out of scope' },
    });
    assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
    draftRunRejected = (
      await app.api('GET', `/api/v1/agent-runs/${draft2.done.body.run.id}`, { token: reviewer.token })
    ).body;
    assert.equal(draftRunRejected.evaluation.reviewOutcome, 'rejected');

    // Audit 1 → routed to openai (AI_ROUTING rule) → all stages complete → pass.
    const created = await createDeliverableIn(yardA);
    deliverableId = created.id;
    stageIds = created.stages;
    for (const id of stageIds) await setStage(id, true);

    const audit1 = await finishedRun(yardA, { mode: 'audit-deliverable', deliverableId });
    assert.equal(audit1.done.body.run.status, 'succeeded');
    assert.equal(audit1.done.body.run.provider, 'openai');
    assert.equal(audit1.done.body.run.model, 'openai-test-1');
    assert.equal(audit1.done.body.evidence.summary.verdict, 'pass');
    auditPassRun = audit1.done.body;
    assert.equal(auditPassRun.evaluation.verdict, 'pass');
    assert.equal(auditPassRun.evaluation.gaps, 0);
    assert.equal(auditPassRun.evaluation.previousVerdict, null);
    assert.equal(auditPassRun.evaluation.regression, false);
    assert.equal(auditPassRun.evaluation.deliverableId, deliverableId);
    assert.equal(auditPassRun.evaluation.mode, 'audit-deliverable');
    assert.equal(auditPassRun.evaluation.provider, 'openai');
    assert.equal(auditPassRun.evaluation.approvalId, null);
    assert.equal(auditPassRun.evaluation.reviewOutcome, null);

    // The routing rule held on the wire: gemini never saw an audit, openai never saw a draft.
    assert.deepEqual([...new Set(gemini.calls.map((c) => c.mode))], ['draft-deliverable']);
    assert.deepEqual([...new Set(openai.calls.map((c) => c.mode))], ['audit-deliverable']);
    assert.equal(gemini.calls.length, 2);
    assert.equal(openai.calls.length, 1);
  });

  test('regression: reopening a stage and re-auditing records pass → needs-work; fixing it does not regress again', async () => {
    // Reopen a stage: the stub auditor now answers needs-work.
    await setStage(stageIds[0]!, false);
    const audit2 = await finishedRun(yardA, { mode: 'audit-deliverable', deliverableId });
    assert.equal(audit2.done.body.run.status, 'succeeded');
    assert.equal(audit2.done.body.evidence.summary.verdict, 'needs-work');
    auditRegressionRun = audit2.done.body;
    const eval2 = auditRegressionRun.evaluation;
    assert.equal(eval2.verdict, 'needs-work');
    assert.equal(eval2.gaps, 1);
    assert.equal(eval2.previousVerdict, 'pass');
    assert.equal(eval2.regression, true);
    assert.ok(eval2.regressionReason.includes('pass → needs-work'));
    assert.ok(eval2.regressionReason.includes(auditPassRun.evaluation.id));

    // Complete the stage again: pass, compared against the previous needs-work — not a regression.
    await setStage(stageIds[0]!, true);
    const audit3 = await finishedRun(yardA, { mode: 'audit-deliverable', deliverableId });
    auditRecoveredRun = audit3.done.body;
    assert.equal(auditRecoveredRun.evaluation.verdict, 'pass');
    assert.equal(auditRecoveredRun.evaluation.previousVerdict, 'needs-work');
    assert.equal(auditRecoveredRun.evaluation.regression, false);
    assert.equal(auditRecoveredRun.evaluation.regressionReason, null);

    // A separate deliverable's first audit is never a regression.
    const other = await createDeliverableIn(yardA);
    for (const id of other.stages) await setStage(id, true);
    // Run with an explicit agent; deliverable 2 shares the same creator flow.
    const first = await finishedRun(yardA, { mode: 'audit-deliverable', deliverableId: other.id });
    assert.equal(first.done.body.evaluation.verdict, 'pass');
    assert.equal(first.done.body.evaluation.previousVerdict, null);
    assert.equal(first.done.body.evaluation.regression, false);
  });

  test('a failed run records a failed evaluation with its error code', async () => {
    gemini.fail = true;
    try {
      const res = await startRun(yardA, { mode: 'draft-deliverable', prompt: 'Will fail' });
      assert.equal(res.status, 202, JSON.stringify(res.body));
      const done = await waitForRun(app, builder.token, res.body.run.id);
      assert.equal(done.body.run.status, 'failed');
      assert.equal(done.body.run.errorCode, 'provider_error');
      failedRun = done.body;
      assert.equal(failedRun.evaluation.outcome, 'failed');
      assert.equal(failedRun.evaluation.errorCode, 'provider_error');
      assert.equal(failedRun.evaluation.verdict, null);
      assert.equal(failedRun.evaluation.regression, false);
      assert.equal(failedRun.evaluation.approvalId, null);
      assert.equal(failedRun.evaluation.reviewOutcome, null);
      assert.equal(failedRun.evaluation.provider, 'gemini');
    } finally {
      gemini.fail = false;
    }
  });

  test('GET /orgs/:orgId/evaluations: reviewer+ only, summaries, filters, tenancy isolation', async () => {
    const url = (org = orgId, query = '') => `/api/v1/orgs/${org}/evaluations${query ? `?${query}` : ''}`;

    // Permissions: any member of the organization may read (reviewer is the lowest rank); outsiders are refused.
    assert.equal((await app.api('GET', url())).status, 401);
    assert.equal((await app.api('GET', url(), { token: outsider.token })).status, 403);
    assert.equal((await app.api('GET', url(), { token: builder.token })).status, 200);
    assert.equal((await app.api('GET', url(), { token: reviewer.token })).status, 200);
    assert.equal((await app.api('GET', url(), { token: supervisor.token })).status, 200);

    // All rows for the org, newest first: 2 approved/rejected drafts + 1 failed draft + 3 audits + 1 audit of deliverable 2.
    const all = await app.api('GET', url(), { token: reviewer.token });
    assert.equal(all.status, 200, JSON.stringify(all.body));
    assert.equal(all.body.evaluations.length, 7);
    const createdAts = all.body.evaluations.map((e: any) => e.createdAt);
    assert.deepEqual(createdAts, [...createdAts].sort().reverse());
    const runIds = all.body.evaluations.map((e: any) => e.runId);
    for (const run of [draftRunApplied, draftRunRejected, auditPassRun, auditRegressionRun, auditRecoveredRun, failedRun]) {
      assert.ok(runIds.includes(run.run.id), `evaluation for run ${run.run.id}`);
    }
    for (const e of all.body.evaluations) {
      assert.equal(e.orgId, orgId);
      assert.equal(e.yardId, yardA);
      assert.equal(e.evaluator, 'rules-v1');
    }

    // Summary groups by agent identity and mode with outcome/verdict/regression counts.
    const summary = all.body.summary as any[];
    const draftSummary = summary.find((s) => s.agentSlug === 'solution-architect' && s.mode === 'draft-deliverable');
    assert.ok(draftSummary);
    assert.equal(draftSummary.agentVersion, '1.0.0');
    assert.equal(draftSummary.evaluations, 3);
    assert.equal(draftSummary.succeeded, 2);
    assert.equal(draftSummary.failed, 1);
    assert.equal(draftSummary.pass, 0);
    assert.equal(draftSummary.needsWork, 0);
    assert.equal(draftSummary.regressions, 0);
    assert.ok(draftSummary.lastAt);
    const auditSummaries = summary.filter((s) => s.mode === 'audit-deliverable');
    assert.equal(auditSummaries.length, 1);
    const auditSummary = auditSummaries[0];
    assert.equal(auditSummary.agentSlug, 'deliverable-auditor');
    assert.equal(auditSummary.agentVersion, '1.0.0');
    assert.equal(auditSummary.evaluations, 4);
    assert.equal(auditSummary.succeeded, 4);
    assert.equal(auditSummary.failed, 0);
    assert.equal(auditSummary.pass, 3);
    assert.equal(auditSummary.needsWork, 1);
    assert.equal(auditSummary.regressions, 1);

    // Filters.
    const regressions = await app.api('GET', url(orgId, 'regressions=true'), { token: reviewer.token });
    assert.equal(regressions.status, 200);
    assert.deepEqual(
      regressions.body.evaluations.map((e: any) => e.runId),
      [auditRegressionRun.run.id]
    );
    const audits = await app.api('GET', url(orgId, 'mode=audit-deliverable'), { token: reviewer.token });
    assert.equal(audits.body.evaluations.length, 4);
    assert.ok(audits.body.evaluations.every((e: any) => e.mode === 'audit-deliverable'));
    const drafts = await app.api('GET', url(orgId, 'agentSlug=solution-architect'), { token: reviewer.token });
    assert.equal(drafts.body.evaluations.length, 3);
    assert.ok(drafts.body.evaluations.every((e: any) => e.agentSlug === 'solution-architect'));
    const one = await app.api('GET', url(orgId, 'limit=1'), { token: reviewer.token });
    assert.equal(one.body.evaluations.length, 1);
    assert.equal(one.body.evaluations[0].runId, all.body.evaluations[0].runId);
    // The summary counts every matching row, independent of the page limit.
    assert.equal(
      one.body.summary.find((s: any) => s.mode === 'audit-deliverable').evaluations,
      4
    );
    // A Yard with no evaluations is empty, not an error.
    const emptyYard = await app.api('GET', url(orgId, `yardId=${yardB}`), { token: reviewer.token });
    assert.equal(emptyYard.status, 200);
    assert.deepEqual(emptyYard.body.evaluations, []);
    assert.deepEqual(emptyYard.body.summary, []);

    // Validation.
    const badMode = await app.api('GET', url(orgId, 'mode=nope'), { token: reviewer.token });
    assert.equal(badMode.status, 400);
    assert.equal(badMode.body.error.code, 'invalid_request');
    const badSlug = await app.api('GET', url(orgId, `agentSlug=${'x'.repeat(81)}`), { token: reviewer.token });
    assert.equal(badSlug.status, 400);
    assert.equal(badSlug.body.error.code, 'invalid_request');
    const badYard = await app.api('GET', url(orgId, 'yardId=not-a-uuid'), { token: reviewer.token });
    assert.equal(badYard.status, 400);

    // Org B is a separate tenant: its own evaluations (one audit run) and no view of org A's.
    const ownerB = await app.register('ownerB');
    const createdOrgB = await app.createOrg(ownerB.token);
    const yardB2 = (await app.createYard(ownerB.token, createdOrgB.id, 'Org B Yard')).id;
    const delivB = await app.api('POST', `/api/v1/yards/${yardB2}/deliverables`, {
      token: ownerB.token,
      body: {
        title: 'Tenant B deliverable',
        contract: {
          domainConstraint: 'Org B only',
          architecturalBoundary: 'Org B module',
          definitionOfDone: 'Stages complete and audited',
        },
        stages: [{ title: 'Only stage' }],
      },
    });
    assert.equal(delivB.status, 201, JSON.stringify(delivB.body));
    const stageB = delivB.body.deliverable.stages[0].id;
    assert.equal(
      (
        await app.api('POST', `/api/v1/stages/${stageB}/complete`, {
          token: ownerB.token,
          body: { completed: true },
        })
      ).status,
      200
    );
    const runB = await app.api('POST', `/api/v1/yards/${yardB2}/agent-runs`, {
      token: ownerB.token,
      body: { mode: 'audit-deliverable', deliverableId: delivB.body.deliverable.id },
    });
    assert.equal(runB.status, 202, JSON.stringify(runB.body));
    const doneB = await waitForRun(app, ownerB.token, runB.body.run.id);
    assert.equal(doneB.body.run.status, 'succeeded');
    orgBAuditRunId = runB.body.run.id;

    const listB = await app.api('GET', url(createdOrgB.id), { token: ownerB.token });
    assert.equal(listB.status, 200, JSON.stringify(listB.body));
    assert.deepEqual(
      listB.body.evaluations.map((e: any) => e.runId),
      [orgBAuditRunId]
    );
    assert.equal(listB.body.evaluations[0].orgId, createdOrgB.id);
    assert.equal(listB.body.evaluations[0].yardId, yardB2);
    assert.equal(listB.body.evaluations[0].verdict, 'pass');

    // Org A cannot see org B's row, even with org B's yard id as a filter; org B cannot see org A's rows.
    assert.equal((await app.api('GET', url(createdOrgB.id), { token: owner.token })).status, 403);
    const crossYard = await app.api('GET', url(orgId, `yardId=${yardB2}`), { token: reviewer.token });
    assert.equal(crossYard.status, 200);
    assert.deepEqual(crossYard.body.evaluations, []);
    const orgAIds = (await app.api('GET', url(), { token: reviewer.token })).body.evaluations.map((e: any) => e.runId);
    assert.ok(!orgAIds.includes(orgBAuditRunId));
    assert.equal((await app.api('GET', url(orgId), { token: ownerB.token })).status, 403);
    assert.equal((await app.api('GET', `/api/v1/agent-runs/${orgBAuditRunId}`, { token: reviewer.token })).status, 403);

    // Outsider's own org has no evaluations.
    const outsiderOrgList = await app.api('GET', url(outsiderOrgId), { token: outsider.token });
    assert.equal(outsiderOrgList.status, 200);
    assert.deepEqual(outsiderOrgList.body.evaluations, []);

    // DB truth: one evaluation row per run, scoped to the org.
    const dbA = await app.pool.query('SELECT org_id, count(*)::int AS n FROM agent_evaluations WHERE yard_id = $1 GROUP BY org_id', [yardA]);
    assert.deepEqual(dbA.rows, [{ org_id: orgId, n: 7 }]);
    const dbB = await app.pool.query('SELECT run_id, org_id, verdict, regression FROM agent_evaluations WHERE run_id = $1', [orgBAuditRunId]);
    assert.equal(dbB.rows.length, 1);
    assert.equal(dbB.rows[0].org_id, createdOrgB.id);
    assert.equal(dbB.rows[0].verdict, 'pass');
    assert.equal(dbB.rows[0].regression, false);
    const dbReg = await app.pool.query('SELECT run_id, previous_verdict, regression, regression_reason FROM agent_evaluations WHERE regression');
    assert.equal(dbReg.rows.length, 1);
    assert.equal(dbReg.rows[0].run_id, auditRegressionRun.run.id);
    assert.equal(dbReg.rows[0].previous_verdict, 'pass');
  });
});

describe('evaluation of a cancelled run', () => {
  let app: TestApp;

  before(async () => {
    app = await setupTestApp({ ai: new StubProvider(4000) });
  });

  after(async () => {
    await app.close();
  });

  test('a cancelled run records a cancelled evaluation and no second row lands afterwards', async () => {
    const owner = await app.register('cancel-owner');
    const orgId = (await app.createOrg(owner.token)).id;
    const yardId = (await app.createYard(owner.token, orgId, 'Cancel Yard')).id;

    const started = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: owner.token,
      body: { mode: 'draft-deliverable', prompt: 'Slow draft to cancel' },
    });
    assert.equal(started.status, 202, JSON.stringify(started.body));
    const runId = started.body.run.id;

    // Wait until the worker is actually running the provider call, then cancel it.
    const deadline = Date.now() + 3000;
    for (;;) {
      const cur = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: owner.token });
      if (cur.body.run.status === 'running') break;
      if (Date.now() > deadline) throw new Error(`run never started: ${JSON.stringify(cur.body)}`);
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    const cancelled = await app.api('POST', `/api/v1/agent-runs/${runId}/cancel`, { token: owner.token });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    assert.equal(cancelled.body.run.status, 'cancelled');

    const res = await waitForRun(app, owner.token, runId);
    assert.equal(res.body.run.status, 'cancelled');
    assert.equal(res.body.evaluation.outcome, 'cancelled');
    assert.equal(res.body.evaluation.errorCode, 'cancelled');
    assert.equal(res.body.evaluation.verdict, null);
    assert.equal(res.body.evaluation.regression, false);

    // The worker's abort races the cancel: exactly one evaluation row exists for the run.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const rows = await app.pool.query('SELECT count(*)::int AS n FROM agent_evaluations WHERE run_id = $1', [runId]);
    assert.equal(rows.rows[0].n, 1);
    const list = await app.api('GET', `/api/v1/orgs/${orgId}/evaluations`, { token: owner.token });
    assert.equal(list.status, 200, JSON.stringify(list.body));
    assert.equal(list.body.evaluations.length, 1);
    assert.equal(list.body.evaluations[0].outcome, 'cancelled');
    assert.equal(list.body.summary[0].evaluations, 1);
    assert.equal(list.body.summary[0].failed, 0);
    assert.equal(list.body.summary[0].succeeded, 0);
  });
});
