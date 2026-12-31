import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import {
  MAX_CONTEXT_BYTES,
  MAX_DELIVERABLES_IN_CONTEXT,
  MAX_EVIDENCE_IN_CONTEXT,
  redactText,
} from '../src/modules/foundry/context.ts';
import {
  StubProvider,
  type AiProvider,
  type AiRunInput,
  type AiRunOptions,
  type AiRunOutput,
} from '../src/modules/foundry/provider.ts';
import { setupTestApp, waitForRun, type TestApp } from './helpers.ts';

class CapturingProvider implements AiProvider {
  readonly name = 'stub';
  readonly model = 'stub-1';
  readonly available = true;
  readonly calls: AiRunInput[] = [];
  private readonly inner = new StubProvider();

  async run(input: AiRunInput, opts?: AiRunOptions): Promise<AiRunOutput> {
    this.calls.push(structuredClone(input));
    return this.inner.run(input, opts);
  }
}

const RAW_EMAIL = 'ops@example.com';
const RAW_PASSWORD = 'hunter2';
const RAW_API_KEY = 'AIzaSyA1B2C3D4E5F6G7H8I9J0KLMNOPQRSTUV';
const RAW_BEARER = 'abcdefghijklmnop1234';
const RAW_PROMPT_TOKEN = 'sk-live-1234567890abcdef';
const BRIEF = `Billing console for ${RAW_EMAIL}. Authorization: Bearer ${RAW_BEARER} api_key=${RAW_API_KEY} password: ${RAW_PASSWORD}`;
const PROMPT = `Draft a billing console for ${RAW_EMAIL} with ${RAW_PROMPT_TOKEN}`;

const BYTES = (v: unknown) => Buffer.byteLength(JSON.stringify(v), 'utf8');
const countOf = (list: Array<{ kind: string; count: number }>) =>
  Object.fromEntries(list.map((r) => [r.kind, r.count]));

describe('Context and data — contracts, redaction, manifest, isolation (M3.3)', () => {
  let app: TestApp;
  let provider: CapturingProvider;
  let owner: { token: string; userId: string; email: string; name: string };
  let builder: { token: string; userId: string; email: string; name: string };
  let outsider: { token: string; userId: string; email: string; name: string };
  let orgId: string;
  let outsiderOrgId: string;
  let yardId: string;
  let deliverableId: string;

  before(async () => {
    provider = new CapturingProvider();
    app = await setupTestApp({ ai: provider });
    owner = await app.register('owner');
    builder = await app.register('builder');
    outsider = await app.register('outsider');
    orgId = (await app.createOrg(owner.token)).id;
    outsiderOrgId = (await app.createOrg(outsider.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);

    const yard = await app.createYard(owner.token, orgId, 'Context Yard');
    yardId = yard.id;
    assert.equal(yard.version, 1);
    // v2: the brief carries a bearer token, an API key, a password and an email.
    const patched = await app.api('PATCH', `/api/v1/yards/${yardId}`, {
      token: owner.token,
      headers: { 'if-match': `"v${yard.version}"` },
      body: { productBrief: BRIEF },
    });
    assert.equal(patched.status, 200, JSON.stringify(patched.body));
    assert.equal(patched.body.yard.version, 2);

    const created = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token: builder.token,
      body: {
        title: 'Billing engine',
        contract: {
          domainConstraint: 'Inside the billing module only',
          architecturalBoundary: 'No schema changes outside billing',
          definitionOfDone: 'Every stage completed and a passing audit on record',
        },
        stages: [{ title: 'Scope' }, { title: 'Implementation' }],
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    deliverableId = created.body.deliverable.id;
  });

  after(async () => {
    await app.close();
  });

  test('GET /context-contracts: authenticated only, declares contracts, isolation, redaction rules and provider terms', async () => {
    const anon = await app.api('GET', '/api/v1/context-contracts');
    assert.equal(anon.status, 401);

    const res = await app.api('GET', '/api/v1/context-contracts', { token: builder.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.contractVersion, 2);
    assert.equal(res.body.contracts.length, 6);
    const byMode = Object.fromEntries(res.body.contracts.map((c: any) => [c.mode, c]));
    assert.deepEqual(
      byMode['draft-deliverable'].sources.map((s: any) => s.kind),
      ['yard', 'deliverables']
    );
    assert.deepEqual(
      byMode['audit-deliverable'].sources.map((s: any) => s.kind),
      ['yard', 'deliverable', 'evidence', 'repository']
    );
    assert.deepEqual(
      byMode['transition-deliverable'].sources.map((s: any) => s.kind),
      ['yard', 'deliverable', 'evidence', 'repository']
    );
    for (const mode of ['qa-test-plan', 'security-risk-review', 'documentation-draft']) {
      assert.deepEqual(
        byMode[mode].sources.map((s: any) => s.kind),
        ['yard', 'deliverable', 'evidence', 'repository'],
        mode
      );
      assert.ok(!byMode[mode].sources[1].fields.includes('nextStatus'), mode);
    }
    assert.deepEqual(byMode['draft-deliverable'].sources[0].fields, ['name', 'productBrief']);
    assert.equal(byMode['draft-deliverable'].sources[0].versionedBy, 'yards.version');
    assert.equal(byMode['draft-deliverable'].sources[1].limit, MAX_DELIVERABLES_IN_CONTEXT);
    assert.deepEqual(byMode['draft-deliverable'].sources[1].fields, ['title', 'status']);
    assert.ok(!byMode['audit-deliverable'].sources[1].fields.includes('nextStatus'));
    assert.ok(byMode['transition-deliverable'].sources[1].fields.includes('nextStatus'));
    assert.equal(byMode['audit-deliverable'].sources[2].limit, MAX_EVIDENCE_IN_CONTEXT);
    for (const c of res.body.contracts) assert.equal(c.maxBytes, MAX_CONTEXT_BYTES);

    assert.ok(res.body.isolated.length >= 8);
    assert.ok(res.body.isolated.includes('Threads and thread comments'));
    assert.ok(res.body.isolated.includes('Other organizations'));
    assert.deepEqual(
      res.body.redactionRules.map((r: any) => r.kind),
      ['private_key', 'bearer_token', 'secret_assignment', 'api_token', 'email']
    );
    assert.equal(res.body.provider.name, 'stub');
    assert.equal(res.body.provider.model, 'stub-1');
    assert.ok(res.body.provider.sent.includes('declared context JSON'));
    assert.ok(res.body.provider.neverSent.includes('other organizations'));
    assert.ok(res.body.provider.retention.includes('Gemini API terms'));

    // The response is platform-level: another organization sees the same contracts, with no tenant data in them.
    const other = await app.api('GET', '/api/v1/context-contracts', { token: outsider.token });
    assert.equal(other.status, 200);
    assert.deepEqual(other.body.contracts, res.body.contracts);
    const raw = JSON.stringify(res.body);
    assert.ok(!raw.includes(orgId));
    assert.ok(!raw.includes(outsiderOrgId));
    assert.ok(!raw.includes(yardId));
    assert.ok(!raw.includes(owner.email));
  });

  test('redaction rules: each rule fires on its pattern and leaves no secret behind', () => {
    const pem = '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA1234567890\n-----END RSA PRIVATE KEY-----';
    const input = [
      `key: ${pem}`,
      `Authorization: Bearer ${RAW_BEARER}`,
      `api_key=${RAW_API_KEY}`,
      `password: ${RAW_PASSWORD}`,
      `credential ${RAW_PROMPT_TOKEN}`,
      `mail ${RAW_EMAIL}`,
    ].join('\n');
    const res = redactText(input);
    assert.deepEqual(countOf(res.redactions), {
      private_key: 1,
      bearer_token: 1,
      secret_assignment: 2,
      api_token: 1,
      email: 1,
    });
    for (const raw of [pem, 'MIIEowIBAAKCAQEA1234567890', RAW_BEARER, RAW_API_KEY, RAW_PASSWORD, RAW_PROMPT_TOKEN, RAW_EMAIL]) {
      assert.ok(!res.text.includes(raw), `secret leaked: ${raw}`);
    }
    assert.ok(res.text.includes('[REDACTED:private_key]'));
    assert.ok(res.text.includes('[REDACTED:bearer_token]'));
    assert.ok(res.text.includes('[REDACTED:secret]'));
    assert.ok(res.text.includes('[REDACTED:api_token]'));
    assert.ok(res.text.includes('[REDACTED:email]'));
    // Already-redacted placeholders are not redacted twice.
    const again = redactText(res.text);
    assert.deepEqual(again.redactions, []);
    assert.equal(again.text, res.text);
  });

  test('a draft run stores and sends redacted prompt + context; the manifest records sources, versions and redactions', async () => {
    const callsBefore = provider.calls.length;
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: PROMPT },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));

    const run = queued.body.run;
    assert.equal(run.mode, 'draft-deliverable');
    // The manifest is written in the same insert as the run — it is already on the 202.
    const manifest = run.contextManifest;
    assert.equal(manifest.contractVersion, 2);
    assert.equal(manifest.mode, 'draft-deliverable');
    assert.equal(manifest.maxContextBytes, MAX_CONTEXT_BYTES);
    assert.deepEqual(manifest.sources.map((s: any) => s.kind), ['yard', 'deliverables']);
    assert.deepEqual(manifest.sources[0].refs, [{ id: yardId, version: 2 }]);
    assert.equal(manifest.sources[0].rows, 1);
    assert.equal(manifest.sources[0].truncated, false);
    assert.equal(manifest.sources[1].rows, 1);
    assert.equal(manifest.sources[1].truncated, false);
    assert.deepEqual(manifest.sources[1].refs, [{ id: deliverableId, version: 1 }]);
    assert.equal(manifest.contextBytes, BYTES(run.input.context));
    assert.equal(manifest.promptBytes, Buffer.byteLength(String(run.input.prompt), 'utf8'));
    assert.ok(manifest.contextBytes <= manifest.maxContextBytes);

    // Prompt and context: only declared keys, nothing raw.
    const storedPrompt = String(run.input.prompt);
    assert.ok(storedPrompt.includes('[REDACTED:email]'));
    assert.ok(storedPrompt.includes('[REDACTED:api_token]'));
    assert.ok(!storedPrompt.includes(RAW_EMAIL));
    assert.ok(!storedPrompt.includes(RAW_PROMPT_TOKEN));

    const context = run.input.context as any;
    assert.deepEqual(Object.keys(context).sort(), ['deliverables', 'yard']);
    assert.deepEqual(context.yard, {
      name: 'Context Yard',
      productBrief: BRIEF.replace(RAW_EMAIL, '[REDACTED:email]')
        .replace(`Bearer ${RAW_BEARER}`, '[REDACTED:bearer_token]')
        .replace(`api_key=${RAW_API_KEY}`, 'api_key=[REDACTED:secret]')
        .replace(`password: ${RAW_PASSWORD}`, 'password: [REDACTED:secret]'),
    });
    assert.deepEqual(context.deliverables, [{ title: 'Billing engine', status: 'scoped' }]);
    const contextJson = JSON.stringify(context);
    for (const raw of [RAW_EMAIL, RAW_PASSWORD, RAW_API_KEY, RAW_BEARER, RAW_PROMPT_TOKEN]) {
      assert.ok(!contextJson.includes(raw), `raw secret in context: ${raw}`);
    }
    assert.deepEqual(countOf(manifest.redactions), {
      bearer_token: 1,
      secret_assignment: 2,
      api_token: 1,
      email: 2,
    });

    // The platform's own rows are never rewritten by redaction.
    const dbYard = await app.pool.query('SELECT product_brief, version FROM yards WHERE id = $1', [yardId]);
    assert.equal(dbYard.rows[0].product_brief, BRIEF);
    assert.equal(dbYard.rows[0].version, 2);

    // The worker receives exactly the stored record, and nothing else.
    const finished = await waitForRun(app, builder.token, run.id);
    assert.equal(finished.body.run.status, 'succeeded', JSON.stringify(finished.body));
    assert.deepEqual(finished.body.run.contextManifest, manifest);
    assert.equal(provider.calls.length, callsBefore + 1);
    const sent = provider.calls[provider.calls.length - 1]!;
    assert.deepEqual(sent, { mode: 'draft-deliverable', prompt: storedPrompt, context });
    const sentJson = JSON.stringify(sent);
    for (const raw of [RAW_EMAIL, RAW_PASSWORD, RAW_API_KEY, RAW_BEARER]) {
      assert.ok(!sentJson.includes(raw), `raw secret sent to provider: ${raw}`);
    }

    // Reproducible from the record: the run read back is byte-for-byte the record that was sent.
    const readBack = await app.api('GET', `/api/v1/agent-runs/${run.id}`, { token: owner.token });
    assert.equal(readBack.status, 200);
    assert.deepEqual(readBack.body.run.input, run.input);
    assert.deepEqual(readBack.body.run.contextManifest, manifest);
  });

  test('an audit run reads only declared sources: Yard brief, subject deliverable and evidence verdicts — never member data or free text', async () => {
    const signed = await app.api('POST', `/api/v1/yards/${yardId}/evidence/manual-signoff`, {
      token: owner.token,
      body: { deliverableId, note: `Looks good — call ${RAW_EMAIL} if anything fails` },
    });
    assert.equal(signed.status, 201, JSON.stringify(signed.body));
    const evidenceId = signed.body.evidence.id;
    const evidenceObservedAt = signed.body.evidence.observedAt;

    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'audit-deliverable', deliverableId },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    const run = queued.body.run;
    const manifest = run.contextManifest;
    assert.equal(manifest.mode, 'audit-deliverable');
    assert.deepEqual(manifest.sources.map((s: any) => s.kind), ['yard', 'deliverable', 'evidence', 'repository']);
    assert.deepEqual(manifest.sources[0].refs, [{ id: yardId, version: 2 }]);
    assert.deepEqual(manifest.sources[1].refs, [{ id: deliverableId, version: 1 }]);
    assert.deepEqual(manifest.sources[2].refs, [{ id: evidenceId, version: evidenceObservedAt }]);
    assert.equal(manifest.sources[2].rows, 1);
    assert.equal(manifest.sources[2].truncated, false);
    assert.equal(manifest.contextBytes, BYTES(run.input.context));
    assert.deepEqual(countOf(manifest.redactions), { bearer_token: 1, secret_assignment: 2, email: 1 });

    const context = run.input.context as any;
    assert.deepEqual(Object.keys(context).sort(), ['deliverable', 'evidence', 'repository', 'yard']);
    assert.deepEqual(context.deliverable, {
      title: 'Billing engine',
      status: 'scoped',
      contract: {
        domainConstraint: 'Inside the billing module only',
        architecturalBoundary: 'No schema changes outside billing',
        definitionOfDone: 'Every stage completed and a passing audit on record',
      },
      stages: [
        { title: 'Scope', completed: false },
        { title: 'Implementation', completed: false },
      ],
    });
    assert.deepEqual(context.evidence, [
      { kind: 'manual_signoff', source: 'manual', verdict: null, observedAt: evidenceObservedAt },
    ]);

    // Undeclared data stays out: no signer name, no user email, no sign-off note text.
    const auditJson = JSON.stringify({ prompt: run.input.prompt, context });
    for (const leak of [owner.email, owner.name, builder.email, RAW_EMAIL, 'Looks good', 'signedOffBy']) {
      assert.ok(!auditJson.includes(leak), `undeclared data in audit context: ${leak}`);
    }

    const finished = await waitForRun(app, builder.token, run.id);
    assert.equal(finished.body.run.status, 'succeeded', JSON.stringify(finished.body));
    assert.ok(finished.body.evidence, 'audit produced ai_audit evidence');
    const sent = provider.calls[provider.calls.length - 1]!;
    assert.deepEqual({ mode: sent.mode, prompt: sent.prompt, context: sent.context }, {
      mode: 'audit-deliverable',
      prompt: run.input.prompt,
      context,
    });

    // A follow-up audit sees both verdicts (manual sign-off + the ai_audit just recorded), newest first.
    const second = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'audit-deliverable', deliverableId },
    });
    assert.equal(second.status, 202, JSON.stringify(second.body));
    const secondCtx = second.body.run.input.context as any;
    assert.equal(secondCtx.evidence.length, 2);
    assert.equal(secondCtx.evidence[0].kind, 'ai_audit');
    assert.equal(secondCtx.evidence[0].verdict, 'needs-work');
    assert.equal(secondCtx.evidence[1].kind, 'manual_signoff');
    assert.equal(second.body.run.contextManifest.sources[2].rows, 2);
    await waitForRun(app, builder.token, second.body.run.id);
  });

  test('isolation and tenancy: other Yards, other organizations and archived deliverables never enter a context', async () => {
    // A deliverable in another organization's Yard, and an archived deliverable in this Yard.
    const otherYard = await app.createYard(outsider.token, outsiderOrgId, 'Other Org Yard');
    const otherDeliv = await app.api('POST', `/api/v1/yards/${otherYard.id}/deliverables`, {
      token: outsider.token,
      body: { title: 'Other Org Secret Deliverable', contract: { domainConstraint: 'c1', architecturalBoundary: 'c2', definitionOfDone: 'c3' }, stages: [{ title: 'One' }] },
    });
    assert.equal(otherDeliv.status, 201);

    const archived = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token: builder.token,
      body: { title: 'Archived Secret Deliverable', contract: { domainConstraint: 'c1', architecturalBoundary: 'c2', definitionOfDone: 'c3' }, stages: [{ title: 'One' }] },
    });
    assert.equal(archived.status, 201);
    const archivedRes = await app.api('POST', `/api/v1/deliverables/${archived.body.deliverable.id}/archive`, {
      token: owner.token,
    });
    assert.equal(archivedRes.status, 200, JSON.stringify(archivedRes.body));

    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Isolation probe' },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    const json = JSON.stringify(queued.body.run.input);
    assert.ok(!json.includes('Other Org Secret Deliverable'));
    assert.ok(!json.includes('Archived Secret Deliverable'));
    assert.deepEqual(queued.body.run.input.context.deliverables, [{ title: 'Billing engine', status: 'scoped' }]);
    const finished = await waitForRun(app, builder.token, queued.body.run.id);
    assert.equal(finished.body.run.status, 'succeeded');

    // Outsiders cannot read the run (or its manifest) at all.
    const outsiderRead = await app.api('GET', `/api/v1/agent-runs/${queued.body.run.id}`, { token: outsider.token });
    assert.equal(outsiderRead.status, 403);
    assert.equal(outsiderRead.body.run, undefined);
    const anonymousRead = await app.api('GET', `/api/v1/agent-runs/${queued.body.run.id}`);
    assert.equal(anonymousRead.status, 401);
  });

  test('size and list bounds: the context is capped, and a long deliverables list is cut at 50 with truncated: true', async () => {
    const bigYard = await app.createYard(owner.token, orgId, 'Big Yard');
    const inserted = await app.pool.query(
      `INSERT INTO deliverables (yard_id, title, status, position, created_by)
       SELECT $1, 'Bulk ' || g, 'scoped', g, $2 FROM generate_series(1, ${MAX_DELIVERABLES_IN_CONTEXT + 5}) g`,
      [bigYard.id, owner.userId]
    );
    assert.equal(inserted.rowCount, MAX_DELIVERABLES_IN_CONTEXT + 5);

    const queued = await app.api('POST', `/api/v1/yards/${bigYard.id}/agent-runs`, {
      token: owner.token,
      body: { mode: 'draft-deliverable', prompt: 'Bounded list probe' },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    const run = queued.body.run;
    assert.equal(run.input.context.deliverables.length, MAX_DELIVERABLES_IN_CONTEXT);
    assert.equal(run.input.context.deliverables[0].title, 'Bulk 1');
    const deliverablesSource = run.contextManifest.sources.find((s: any) => s.kind === 'deliverables');
    assert.equal(deliverablesSource.rows, MAX_DELIVERABLES_IN_CONTEXT);
    assert.equal(deliverablesSource.refs.length, MAX_DELIVERABLES_IN_CONTEXT);
    assert.equal(deliverablesSource.truncated, true);
    assert.equal(run.contextManifest.contextBytes, BYTES(run.input.context));
    assert.ok(run.contextManifest.contextBytes <= run.contextManifest.maxContextBytes);
    const finished = await waitForRun(app, owner.token, run.id);
    assert.equal(finished.body.run.status, 'succeeded');
  });

  test('the context ceiling is enforced: a context above maxContextBytes is refused with 422 context_too_large and no run row is written', async () => {
    const hugeYard = await app.createYard(owner.token, orgId, 'Huge Yard');
    // Bypass the API brief limit to exercise the contract ceiling itself.
    await app.pool.query('UPDATE yards SET product_brief = $1 WHERE id = $2', [
      'x'.repeat(MAX_CONTEXT_BYTES + 1000),
      hugeYard.id,
    ]);
    const refused = await app.api('POST', `/api/v1/yards/${hugeYard.id}/agent-runs`, {
      token: owner.token,
      body: { mode: 'draft-deliverable', prompt: 'Too big to send' },
    });
    assert.equal(refused.status, 422, JSON.stringify(refused.body));
    assert.equal(refused.body.error.code, 'context_too_large');
    assert.ok(refused.body.error.details.contextBytes > MAX_CONTEXT_BYTES);
    assert.equal(refused.body.error.details.maxContextBytes, MAX_CONTEXT_BYTES);
    const rows = await app.pool.query('SELECT count(*)::int AS n FROM agent_runs WHERE yard_id = $1', [hugeYard.id]);
    assert.equal(rows.rows[0].n, 0);
  });
});
