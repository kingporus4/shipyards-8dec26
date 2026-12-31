import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, describe, test } from 'node:test';
import {
  StubProvider,
  type AiProvider,
  type AiRunInput,
  type AiRunOptions,
  type AiRunOutput,
} from '../src/modules/foundry/provider.ts';
import { WORKER_LOST_MESSAGE } from '../src/modules/foundry/worker.ts';
import { setupTestApp, waitForRun, type TestApp } from './helpers.ts';

/**
 * Deterministic provider with scripted behaviours keyed by prompt markers:
 * `[gate]` blocks until released or aborted, `[throw]` fails, `[invalid]`
 * returns schema-breaking output, anything else falls through to the real
 * StubProvider (optionally slowed down to simulate a hanging provider).
 */
class ScriptedProvider implements AiProvider {
  readonly name = 'scripted';
  readonly model = 'scripted-1';
  readonly available = true;
  readonly prompts: string[] = [];
  readonly aborted: string[] = [];
  private readonly gates = new Map<string, () => void>();
  private readonly inner: StubProvider;

  constructor(opts: { slowMs?: number } = {}) {
    this.inner = new StubProvider(opts.slowMs ?? 0);
  }

  runCount(marker: string): number {
    return this.prompts.filter((p) => p.includes(marker)).length;
  }

  calledWith(marker: string): boolean {
    return this.prompts.some((p) => p.includes(marker));
  }

  hasGate(prompt: string): boolean {
    return this.gates.has(prompt);
  }

  wasAborted(marker: string): boolean {
    return this.aborted.some((p) => p.includes(marker));
  }

  release(prompt: string): void {
    const release = this.gates.get(prompt);
    if (!release) throw new Error(`No provider call is gated for "${prompt}".`);
    this.gates.delete(prompt);
    release();
  }

  async run(input: AiRunInput, opts?: AiRunOptions): Promise<AiRunOutput> {
    const signal = opts?.signal;
    this.prompts.push(input.prompt);
    if (input.prompt.includes('[gate]')) {
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          this.aborted.push(input.prompt);
          reject(new Error('Provider call aborted'));
        };
        if (signal?.aborted) {
          onAbort();
          return;
        }
        signal?.addEventListener('abort', onAbort, { once: true });
        this.gates.set(input.prompt, () => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        });
      });
    } else if (input.prompt.includes('[throw]')) {
      throw new Error('provider exploded');
    } else if (input.prompt.includes('[invalid]')) {
      return { structured: { unexpected: true }, tokensIn: 1, tokensOut: 2 };
    }
    try {
      return await this.inner.run(input, opts);
    } catch (err) {
      if (signal?.aborted) this.aborted.push(input.prompt);
      throw err;
    }
  }
}

async function waitFor(check: () => Promise<boolean> | boolean, label: string, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await check()) return;
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}`);
    await delay(10);
  }
}

async function runEvents(app: TestApp, token: string, yardId: string, runId: string): Promise<any[]> {
  const res = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.events.filter((e: any) => e.subjectId === runId).reverse();
}

async function pendingApprovals(app: TestApp, token: string, orgId: string): Promise<any[]> {
  const res = await app.api('GET', `/api/v1/orgs/${orgId}/approvals?status=pending`, { token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.approvals;
}

describe('Run lifecycle (M3.1) — queue, worker, status, cancel', () => {
  let app: TestApp;
  let scripted: ScriptedProvider;
  let owner: { token: string; userId: string; email: string; name: string };
  let supervisor: { token: string; userId: string; email: string; name: string };
  let builder: { token: string; userId: string; email: string; name: string };
  let builder2: { token: string; userId: string; email: string; name: string };
  let reviewer: { token: string; userId: string; email: string; name: string };
  let outsider: { token: string; userId: string; email: string; name: string };
  let orgId: string;
  let yardId: string;

  before(async () => {
    scripted = new ScriptedProvider();
    app = await setupTestApp({ ai: scripted, config: { runWorkerPollMs: 30 } });
    owner = await app.register('owner');
    supervisor = await app.register('supervisor');
    builder = await app.register('builder');
    builder2 = await app.register('builder2');
    reviewer = await app.register('reviewer');
    outsider = await app.register('outsider');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, supervisor.email, 'supervisor')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, builder2.email, 'builder')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, reviewer.email, 'reviewer')).status, 201);
    yardId = (await app.createYard(owner.token, orgId, 'Run Lifecycle Yard')).id;
  });

  after(async () => {
    await app.close();
  });

  test('POST returns 202 queued while the provider is blocked; the run then succeeds with a pending approval', async () => {
    const prompt = '[gate] Queue latency probe';
    const t0 = Date.now();
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt },
    });
    const postMs = Date.now() - t0;
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    assert.ok(postMs < 1000, `POST took ${postMs} ms while the provider call is pending`);
    const runId = queued.body.run.id;
    assert.equal(queued.body.run.status, 'queued');
    assert.equal(queued.body.run.startedAt, null);
    assert.equal(queued.body.run.finishedAt, null);
    assert.equal(queued.body.run.errorCode, null);
    assert.equal(queued.body.approval, undefined);

    await waitFor(async () => {
      const res = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: builder.token });
      return res.status === 200 && res.body.run.status === 'running';
    }, 'run to be claimed and running');
    await waitFor(() => scripted.hasGate(prompt), 'provider call to reach the gate');

    const whileRunning = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: builder.token });
    assert.equal(whileRunning.body.run.status, 'running');
    assert.ok(whileRunning.body.run.startedAt);
    assert.equal(whileRunning.body.run.finishedAt, null);
    assert.equal(whileRunning.body.approval, undefined);
    assert.deepEqual(
      (await runEvents(app, owner.token, yardId, runId)).map((e) => e.verb),
      ['agent_run.created']
    );

    scripted.release(prompt);
    const finished = await waitForRun(app, builder.token, runId);
    assert.equal(finished.status, 200);
    const run = finished.body.run;
    assert.equal(run.status, 'succeeded');
    assert.equal(run.errorCode, null);
    assert.equal(run.error, null);
    assert.ok(run.startedAt);
    assert.ok(run.finishedAt);
    assert.equal(run.provider, 'scripted');
    assert.equal(run.model, 'scripted-1');
    assert.equal(run.output.title, 'Draft: [gate] Queue latency probe');
    assert.equal(finished.body.approval.status, 'pending');
    assert.equal(finished.body.approval.agentRunId, runId);
    assert.equal(finished.body.evidence, undefined);

    const events = await runEvents(app, owner.token, yardId, runId);
    assert.deepEqual(
      events.map((e) => e.verb),
      ['agent_run.created', 'agent_run.succeeded']
    );
    const payload = {
      mode: 'draft-deliverable',
      agentSlug: 'solution-architect',
      provider: 'scripted',
      model: 'scripted-1',
    };
    assert.equal(events[0].actorUserId, builder.userId);
    assert.equal(events[0].actorAgentSlug, 'solution-architect');
    assert.deepEqual(events[0].payload, payload);
    assert.deepEqual(events[1].payload, payload);

    const logbook = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token: owner.token });
    const verbs = logbook.body.events.map((e: any) => e.verb).reverse();
    assert.deepEqual(verbs, ['yard.created', 'agent_run.created', 'agent_run.succeeded', 'approval.requested']);
    const requested = logbook.body.events.find((e: any) => e.verb === 'approval.requested');
    assert.equal(requested.payload.agentRunId, runId);
  });

  test('GET run returns the approval for a draft run and the evidence for an audit run', async () => {
    // Approve the draft left pending by the previous test to obtain a deliverable.
    const pending = (await pendingApprovals(app, supervisor.token, orgId)).find(
      (a: any) => a.kind === 'deliverable_draft'
    );
    assert.ok(pending);
    const decided = await app.api('POST', `/api/v1/approvals/${pending.id}/decide`, {
      token: supervisor.token,
      body: { decision: 'approved' },
    });
    assert.equal(decided.status, 200, JSON.stringify(decided.body));
    const deliverable = decided.body.deliverable;

    const draftCheck = await app.api('GET', `/api/v1/agent-runs/${pending.agentRunId}`, { token: reviewer.token });
    assert.equal(draftCheck.status, 200);
    assert.equal(draftCheck.body.run.id, pending.agentRunId);
    assert.equal(draftCheck.body.approval.id, pending.id);
    assert.equal(draftCheck.body.evidence, undefined);

    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'audit-deliverable', deliverableId: deliverable.id, prompt: 'Audit the drafted deliverable' },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    assert.equal(queued.body.run.status, 'queued');
    const runId = queued.body.run.id;
    const finished = await waitForRun(app, builder.token, runId);
    const run = finished.body.run;
    assert.equal(run.status, 'succeeded');
    assert.equal(run.mode, 'audit-deliverable');
    assert.equal(run.agentSlug, 'deliverable-auditor');
    assert.equal(run.deliverableId, deliverable.id);
    assert.equal(run.output.verdict, 'needs-work');
    assert.equal(finished.body.approval, undefined);
    const evidence = finished.body.evidence;
    assert.equal(evidence.kind, 'ai_audit');
    assert.equal(evidence.deliverableId, deliverable.id);
    assert.equal(evidence.externalRef, runId);
    assert.equal(evidence.summary.verdict, 'needs-work');
    assert.equal(evidence.summary.requestedByUserId, builder.userId);
    assert.equal(evidence.summary.requestedByName, 'builder');

    const reread = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: reviewer.token });
    assert.equal(reread.status, 200);
    assert.equal(reread.body.run.id, runId);
    assert.equal(reread.body.evidence.id, evidence.id);
    assert.equal(reread.body.approval, undefined);

    const events = await runEvents(app, owner.token, yardId, runId);
    assert.deepEqual(
      events.map((e) => e.verb),
      ['agent_run.created', 'agent_run.succeeded']
    );
    assert.equal(events[1].actorAgentSlug, 'deliverable-auditor');
    const logbook = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token: owner.token });
    const recorded = logbook.body.events.find(
      (e: any) => e.verb === 'evidence.recorded' && e.payload.agentRunId === runId
    );
    assert.ok(recorded);
    assert.equal(recorded.subjectId, evidence.id);
  });

  test('cancel while running: 200 cancelled, provider aborted, late answer discarded, no approval', async () => {
    const prompt = '[gate] Cancel while running';
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    const runId = queued.body.run.id;
    await waitFor(async () => {
      const res = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: builder.token });
      return res.body.run.status === 'running';
    }, 'run to be running');
    await waitFor(() => scripted.hasGate(prompt), 'provider gate');

    const before = await app.api('GET', `/api/v1/yards/${yardId}`, { token: owner.token });
    const deliverablesBefore = before.body.deliverables.length;

    const cancelled = await app.api('POST', `/api/v1/agent-runs/${runId}/cancel`, { token: builder.token });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    assert.equal(cancelled.body.run.status, 'cancelled');
    assert.equal(cancelled.body.run.errorCode, 'cancelled');
    assert.equal(cancelled.body.run.error, 'Run cancelled.');
    assert.ok(cancelled.body.run.startedAt);
    assert.ok(cancelled.body.run.finishedAt);

    await waitFor(() => scripted.wasAborted(prompt), 'provider call to be aborted');
    // Let any late provider answer (here: a release after the abort) try to land.
    scripted.release(prompt);
    await delay(120);

    const after = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: builder.token });
    assert.equal(after.body.run.status, 'cancelled');
    assert.equal(after.body.run.errorCode, 'cancelled');
    assert.equal(after.body.run.output, null);
    assert.equal(after.body.approval, undefined);
    assert.equal(after.body.evidence, undefined);

    const stillPending = await pendingApprovals(app, supervisor.token, orgId);
    assert.equal(stillPending.some((a: any) => a.agentRunId === runId), false);
    const yardAfter = await app.api('GET', `/api/v1/yards/${yardId}`, { token: owner.token });
    assert.equal(yardAfter.body.deliverables.length, deliverablesBefore);

    const events = await runEvents(app, owner.token, yardId, runId);
    assert.deepEqual(
      events.map((e) => e.verb),
      ['agent_run.created', 'agent_run.cancelled']
    );
    const cancelEvent = events[1];
    assert.equal(cancelEvent.actorUserId, builder.userId);
    assert.equal(cancelEvent.actorAgentSlug, 'solution-architect');
    assert.deepEqual(cancelEvent.payload, {
      mode: 'draft-deliverable',
      agentSlug: 'solution-architect',
      errorCode: 'cancelled',
      wasRunning: true,
    });

    const again = await app.api('POST', `/api/v1/agent-runs/${runId}/cancel`, { token: builder.token });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'run_finished');
    assert.equal(again.body.error.message, 'This run has already finished (cancelled).');
    assert.deepEqual(again.body.error.details, { status: 'cancelled' });
  });

  test('cancel permissions: requester or supervisor; other members, outsiders, anonymous refused', async () => {
    // Run A — requested by builder2, cancelled by its requester.
    const promptA = '[gate] Cancel perms A';
    const queuedA = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder2.token,
      body: { mode: 'draft-deliverable', prompt: promptA },
    });
    assert.equal(queuedA.status, 202, JSON.stringify(queuedA.body));
    const runA = queuedA.body.run.id;
    await waitFor(() => scripted.hasGate(promptA), 'gate A');
    await waitFor(async () => {
      const res = await app.api('GET', `/api/v1/agent-runs/${runA}`, { token: builder2.token });
      return res.body.run.status === 'running';
    }, 'run A running');

    const byReviewer = await app.api('POST', `/api/v1/agent-runs/${runA}/cancel`, { token: reviewer.token });
    assert.equal(byReviewer.status, 403);
    assert.equal(byReviewer.body.error.code, 'forbidden');
    assert.equal(byReviewer.body.error.message, 'Only the member who started this run or a supervisor can cancel it.');

    const byOtherBuilder = await app.api('POST', `/api/v1/agent-runs/${runA}/cancel`, { token: builder.token });
    assert.equal(byOtherBuilder.status, 403);
    assert.equal(byOtherBuilder.body.error.code, 'forbidden');

    const byOutsider = await app.api('POST', `/api/v1/agent-runs/${runA}/cancel`, { token: outsider.token });
    assert.equal(byOutsider.status, 403);
    assert.equal(byOutsider.body.error.code, 'forbidden');
    assert.equal(byOutsider.body.error.message, 'You are not a member of this organization.');

    const anonymous = await app.api('POST', `/api/v1/agent-runs/${runA}/cancel`);
    assert.equal(anonymous.status, 401);

    const stillRunning = await app.api('GET', `/api/v1/agent-runs/${runA}`, { token: builder2.token });
    assert.equal(stillRunning.body.run.status, 'running');

    const byRequester = await app.api('POST', `/api/v1/agent-runs/${runA}/cancel`, { token: builder2.token });
    assert.equal(byRequester.status, 200, JSON.stringify(byRequester.body));
    assert.equal(byRequester.body.run.status, 'cancelled');
    const eventsA = await runEvents(app, owner.token, yardId, runA);
    assert.equal(eventsA[1].verb, 'agent_run.cancelled');
    assert.equal(eventsA[1].actorUserId, builder2.userId);
    assert.equal(eventsA[1].payload.wasRunning, true);

    // Run B — requested by builder2, cancelled by a supervisor.
    const promptB = '[gate] Cancel perms B';
    const queuedB = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder2.token,
      body: { mode: 'draft-deliverable', prompt: promptB },
    });
    assert.equal(queuedB.status, 202, JSON.stringify(queuedB.body));
    const runB = queuedB.body.run.id;
    await waitFor(() => scripted.hasGate(promptB), 'gate B');
    await waitFor(async () => {
      const res = await app.api('GET', `/api/v1/agent-runs/${runB}`, { token: builder2.token });
      return res.body.run.status === 'running';
    }, 'run B running');

    const bySupervisor = await app.api('POST', `/api/v1/agent-runs/${runB}/cancel`, { token: supervisor.token });
    assert.equal(bySupervisor.status, 200, JSON.stringify(bySupervisor.body));
    assert.equal(bySupervisor.body.run.status, 'cancelled');
    const eventsB = await runEvents(app, owner.token, yardId, runB);
    assert.equal(eventsB[1].verb, 'agent_run.cancelled');
    assert.equal(eventsB[1].actorUserId, supervisor.userId);
    assert.equal(eventsB[1].actorAgentSlug, 'solution-architect');
    assert.equal(eventsB[1].payload.wasRunning, true);

    const unknown = await app.api('POST', `/api/v1/agent-runs/${randomUUID()}/cancel`, { token: owner.token });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.code, 'not_found');
    const malformed = await app.api('POST', '/api/v1/agent-runs/not-a-uuid/cancel', { token: owner.token });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, 'validation_failed');
  });

  test('GET run permissions: any member of the yard reads it; outsiders, anonymous, unknown, malformed refused', async () => {
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Read permissions probe' },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    const runId = queued.body.run.id;
    assert.equal((await waitForRun(app, builder.token, runId)).body.run.status, 'succeeded');

    for (const token of [reviewer.token, builder2.token, supervisor.token, owner.token]) {
      const res = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token });
      assert.equal(res.status, 200);
      assert.equal(res.body.run.id, runId);
    }

    const outsiderRes = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: outsider.token });
    assert.equal(outsiderRes.status, 403);
    assert.equal(outsiderRes.body.error.code, 'forbidden');
    assert.equal(outsiderRes.body.error.message, 'You are not a member of this organization.');

    const anonymous = await app.api('GET', `/api/v1/agent-runs/${runId}`);
    assert.equal(anonymous.status, 401);

    const unknown = await app.api('GET', `/api/v1/agent-runs/${randomUUID()}`, { token: owner.token });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.code, 'not_found');
    assert.equal(unknown.body.error.message, 'Run not found.');

    const malformed = await app.api('GET', '/api/v1/agent-runs/not-a-uuid', { token: owner.token });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, 'validation_failed');
  });
});

describe('Run lifecycle (M3.1) — timeout, provider error, invalid output', () => {
  let app: TestApp;
  let scripted: ScriptedProvider;
  let owner: { token: string; userId: string; email: string; name: string };
  let builder: { token: string; userId: string; email: string; name: string };
  let orgId: string;
  let yardId: string;

  before(async () => {
    scripted = new ScriptedProvider({ slowMs: 5000 });
    app = await setupTestApp({ ai: scripted, config: { runWorkerPollMs: 30, aiRunTimeoutMs: 300 } });
    owner = await app.register('owner');
    builder = await app.register('builder');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    yardId = (await app.createYard(owner.token, orgId, 'Timeout Yard')).id;
  });

  after(async () => {
    await app.close();
  });

  test('a slow stub provider run is aborted at the limit and recorded failed with errorCode timeout', async () => {
    const t0 = Date.now();
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Slow stub run' },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    const runId = queued.body.run.id;
    const finished = await waitForRun(app, builder.token, runId);
    const elapsed = Date.now() - t0;
    const run = finished.body.run;
    assert.equal(run.status, 'failed');
    assert.equal(run.errorCode, 'timeout');
    assert.equal(run.error, 'Timed out: the AI provider did not respond within 300 ms and the run was stopped.');
    assert.equal(run.output, null);
    assert.ok(run.startedAt);
    assert.ok(run.finishedAt);
    assert.ok(elapsed < 2500, `run should fail shortly after the 300 ms limit, took ${elapsed} ms`);
    assert.equal(finished.body.approval, undefined);
    assert.equal(scripted.runCount('Slow stub run'), 1);
    assert.equal(scripted.wasAborted('Slow stub run'), true);

    const events = await runEvents(app, owner.token, yardId, runId);
    assert.deepEqual(
      events.map((e) => e.verb),
      ['agent_run.created', 'agent_run.failed']
    );
    assert.equal(events[1].actorUserId, builder.userId);
    assert.equal(events[1].actorAgentSlug, 'solution-architect');
    assert.deepEqual(events[1].payload, {
      mode: 'draft-deliverable',
      agentSlug: 'solution-architect',
      errorCode: 'timeout',
      error: run.error,
    });
    assert.deepEqual(await pendingApprovals(app, owner.token, orgId), []);
  });

  test('a provider error fails the run with errorCode provider_error', async () => {
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: '[throw] Explode' },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    const runId = queued.body.run.id;
    const finished = await waitForRun(app, builder.token, runId);
    assert.equal(finished.body.run.status, 'failed');
    assert.equal(finished.body.run.errorCode, 'provider_error');
    assert.equal(finished.body.run.error, 'provider exploded');
    assert.ok(finished.body.run.startedAt);
    assert.ok(finished.body.run.finishedAt);
    assert.equal(finished.body.approval, undefined);
    assert.equal(scripted.runCount('[throw] Explode'), 1);
    const events = await runEvents(app, owner.token, yardId, runId);
    assert.deepEqual(
      events.map((e) => e.verb),
      ['agent_run.created', 'agent_run.failed']
    );
    assert.equal(events[1].payload.errorCode, 'provider_error');
    assert.equal(events[1].payload.error, 'provider exploded');
  });

  test('output that fails schema validation fails the run with errorCode invalid_output', async () => {
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: '[invalid] Garbage' },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    const runId = queued.body.run.id;
    const finished = await waitForRun(app, builder.token, runId);
    assert.equal(finished.body.run.status, 'failed');
    assert.equal(finished.body.run.errorCode, 'invalid_output');
    assert.ok(finished.body.run.error.startsWith('Model output failed validation: '));
    assert.equal(finished.body.run.output, null);
    assert.equal(finished.body.approval, undefined);
    assert.equal(scripted.runCount('[invalid] Garbage'), 1);
    const events = await runEvents(app, owner.token, yardId, runId);
    assert.deepEqual(
      events.map((e) => e.verb),
      ['agent_run.created', 'agent_run.failed']
    );
    assert.equal(events[1].payload.errorCode, 'invalid_output');

    const runs = await app.api('GET', `/api/v1/yards/${yardId}/agent-runs?limit=50`, { token: owner.token });
    assert.equal(runs.body.runs.length, 3);
    assert.deepEqual(
      runs.body.runs.map((r: any) => r.errorCode).sort(),
      ['invalid_output', 'provider_error', 'timeout']
    );
    assert.deepEqual(await pendingApprovals(app, owner.token, orgId), []);
  });
});

describe('Run lifecycle (M3.1) — graceful worker shutdown', () => {
  let app: TestApp;
  let scripted: ScriptedProvider;
  let owner: { token: string; userId: string; email: string; name: string };
  let builder: { token: string; userId: string; email: string; name: string };
  let orgId: string;
  let yardId: string;

  before(async () => {
    scripted = new ScriptedProvider();
    app = await setupTestApp({ ai: scripted, config: { runWorker: false, runWorkerPollMs: 30 } });
    owner = await app.register('owner');
    builder = await app.register('builder');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    yardId = (await app.createYard(owner.token, orgId, 'Shutdown Yard')).id;
    await app.deps.worker.start();
  });

  after(async () => {
    await app.close();
  });

  test('worker.stop() aborts in-flight runs as failed worker_shutdown and stops claiming', async () => {
    const prompt = '[gate] Shutdown probe';
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    const runId = queued.body.run.id;
    await waitFor(() => scripted.hasGate(prompt), 'provider gate');
    await waitFor(async () => {
      const res = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: builder.token });
      return res.body.run.status === 'running';
    }, 'run to be running');

    await app.deps.worker.stop();

    const after = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: builder.token });
    assert.equal(after.body.run.status, 'failed');
    assert.equal(after.body.run.errorCode, 'worker_shutdown');
    assert.equal(after.body.run.error, WORKER_LOST_MESSAGE);
    assert.ok(after.body.run.startedAt);
    assert.ok(after.body.run.finishedAt);
    assert.equal(after.body.approval, undefined);
    assert.equal(scripted.wasAborted(prompt), true);

    const events = await runEvents(app, owner.token, yardId, runId);
    assert.deepEqual(
      events.map((e) => e.verb),
      ['agent_run.created', 'agent_run.failed']
    );
    assert.equal(events[1].payload.errorCode, 'worker_shutdown');
    assert.equal(events[1].payload.error, WORKER_LOST_MESSAGE);
    assert.deepEqual(await pendingApprovals(app, owner.token, orgId), []);

    // After a stop, new runs stay queued: nothing claims them.
    const later = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'After stop' },
    });
    assert.equal(later.status, 202, JSON.stringify(later.body));
    await delay(150);
    const stillQueued = await app.api('GET', `/api/v1/agent-runs/${later.body.run.id}`, { token: builder.token });
    assert.equal(stillQueued.body.run.status, 'queued');
    assert.equal(stillQueued.body.run.startedAt, null);
  });
});

describe('Run lifecycle (M3.1) — cancelled before a worker ever claims it', () => {
  let app: TestApp;
  let owner: { token: string; userId: string; email: string; name: string };
  let builder: { token: string; userId: string; email: string; name: string };
  let orgId: string;
  let yardId: string;

  before(async () => {
    app = await setupTestApp({ ai: new StubProvider(), config: { runWorker: false, runWorkerPollMs: 30 } });
    owner = await app.register('owner');
    builder = await app.register('builder');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    yardId = (await app.createYard(owner.token, orgId, 'Queued Cancel Yard')).id;
  });

  after(async () => {
    await app.close();
  });

  test('a queued run cancelled before start stays cancelled when the worker starts', async () => {
    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Cancelled before start' },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    const runId = queued.body.run.id;
    assert.equal(queued.body.run.status, 'queued');
    assert.equal(queued.body.run.startedAt, null);

    const cancelled = await app.api('POST', `/api/v1/agent-runs/${runId}/cancel`, { token: builder.token });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    assert.equal(cancelled.body.run.status, 'cancelled');
    assert.equal(cancelled.body.run.errorCode, 'cancelled');
    assert.equal(cancelled.body.run.startedAt, null);
    assert.ok(cancelled.body.run.finishedAt);

    const started = await app.deps.worker.start();
    assert.equal(started.reconciled, 0);
    await delay(200);

    const after = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token: builder.token });
    assert.equal(after.body.run.status, 'cancelled');
    assert.equal(after.body.run.errorCode, 'cancelled');
    assert.equal(after.body.run.startedAt, null);
    assert.equal(after.body.run.error, 'Run cancelled.');
    assert.equal(after.body.approval, undefined);
    assert.deepEqual(await pendingApprovals(app, owner.token, orgId), []);

    const events = await runEvents(app, owner.token, yardId, runId);
    assert.deepEqual(
      events.map((e) => e.verb),
      ['agent_run.created', 'agent_run.cancelled']
    );
    assert.equal(events[1].actorUserId, builder.userId);
    assert.deepEqual(events[1].payload, {
      mode: 'draft-deliverable',
      agentSlug: 'solution-architect',
      errorCode: 'cancelled',
      wasRunning: false,
    });

    // The worker is healthy after start: a fresh run executes normally.
    const fresh = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Runs after worker start' },
    });
    assert.equal(fresh.status, 202, JSON.stringify(fresh.body));
    const finished = await waitForRun(app, builder.token, fresh.body.run.id);
    assert.equal(finished.body.run.status, 'succeeded');
    assert.equal(finished.body.approval.status, 'pending');
    assert.equal(finished.body.approval.agentRunId, fresh.body.run.id);
  });
});

describe('Run lifecycle (M3.1) — yard archived while the run was queued', () => {
  let app: TestApp;
  let owner: { token: string; userId: string; email: string; name: string };
  let builder: { token: string; userId: string; email: string; name: string };
  let orgId: string;
  let yardId: string;

  before(async () => {
    app = await setupTestApp({ ai: new StubProvider(), config: { runWorker: false, runWorkerPollMs: 30 } });
    owner = await app.register('owner');
    builder = await app.register('builder');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    yardId = (await app.createYard(owner.token, orgId, 'Archived While Queued Yard')).id;
  });

  test('a run queued before the yard was archived fails with yard_archived when the worker picks it up', async () => {
    const yardRes = await app.api('GET', `/api/v1/yards/${yardId}`, { token: owner.token });
    const yard = yardRes.body.yard;

    const queued = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Queued before archive' },
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    assert.equal(queued.body.run.status, 'queued');

    const archived = await app.api('POST', `/api/v1/yards/${yardId}/archive`, {
      token: owner.token,
      body: { expectedVersion: yard.version },
    });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));
    assert.ok(archived.body.yard.archivedAt);

    // A new run for an archived yard is still refused synchronously.
    const refused = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Too late' },
    });
    assert.equal(refused.status, 422);
    assert.equal(refused.body.error.code, 'yard_archived');

    const started = await app.deps.worker.start();
    assert.equal(started.reconciled, 0);

    const finished = await waitForRun(app, builder.token, queued.body.run.id);
    assert.equal(finished.body.run.status, 'failed');
    assert.equal(finished.body.run.errorCode, 'yard_archived');
    assert.equal(finished.body.run.error, 'This yard was archived before the run started, so the run was stopped.');
    assert.ok(finished.body.run.startedAt);
    assert.ok(finished.body.run.finishedAt);
    assert.equal(finished.body.approval, undefined);

    const events = await runEvents(app, owner.token, yardId, queued.body.run.id);
    assert.deepEqual(
      events.map((e) => e.verb),
      ['agent_run.created', 'agent_run.failed']
    );
    assert.equal(events[1].payload.errorCode, 'yard_archived');
    assert.deepEqual(await pendingApprovals(app, owner.token, orgId), []);

    const runs = await app.api('GET', `/api/v1/yards/${yardId}/agent-runs?limit=50`, { token: owner.token });
    assert.equal(runs.body.runs.length, 1);
  });

  after(async () => {
    await app.close();
  });
});

describe('Run lifecycle (M3.1) — crash recovery on restart', () => {
  let app1: TestApp;
  let app2: TestApp | null = null;
  let scripted: ScriptedProvider;
  let owner: { token: string; userId: string; email: string; name: string };
  let builder: { token: string; userId: string; email: string; name: string };
  let orgId: string;
  let yardId: string;
  let crashedRunId: string;
  let queuedRunId: string;
  let app1Closed = false;

  before(async () => {
    scripted = new ScriptedProvider();
    app1 = await setupTestApp({
      ai: scripted,
      config: { runWorkerPollMs: 30, runWorkerConcurrency: 1 },
    });
    owner = await app1.register('owner');
    builder = await app1.register('builder');
    orgId = (await app1.createOrg(owner.token)).id;
    assert.equal((await app1.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    yardId = (await app1.createYard(owner.token, orgId, 'Crash Recovery Yard')).id;
  });

  after(async () => {
    if (app2) await app2.close();
    if (!app1Closed) await app1.close();
  });

  test("a killed worker's running run is reconciled to failed worker_lost on restart; queued runs still execute", async () => {
    const prompt = '[gate] Crash probe';
    const first = await app1.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt },
    });
    assert.equal(first.status, 202, JSON.stringify(first.body));
    crashedRunId = first.body.run.id;
    await waitFor(() => scripted.hasGate(prompt), 'provider gate');
    await waitFor(async () => {
      const res = await app1.api('GET', `/api/v1/agent-runs/${crashedRunId}`, { token: builder.token });
      return res.body.run.status === 'running';
    }, 'first run running');

    // Concurrency is 1, so the second run stays queued behind the gated one.
    const second = await app1.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token: builder.token,
      body: { mode: 'draft-deliverable', prompt: 'Queued survivor' },
    });
    assert.equal(second.status, 202, JSON.stringify(second.body));
    queuedRunId = second.body.run.id;
    assert.equal(second.body.run.status, 'queued');

    // Crash: in-flight work is abandoned without a single write.
    app1.deps.worker.halt();
    await waitFor(() => scripted.wasAborted(prompt), 'aborted provider call');
    await delay(120);

    const rows = await app1.pool.query<{ id: string; status: string; error_code: string | null; finished_at: Date | null }>(
      'SELECT id, status, error_code, finished_at FROM agent_runs WHERE id = ANY($1::uuid[])',
      [[crashedRunId, queuedRunId]]
    );
    const byId = Object.fromEntries(rows.rows.map((r) => [r.id, r]));
    assert.equal(byId[crashedRunId]!.status, 'running');
    assert.equal(byId[crashedRunId]!.error_code, null);
    assert.equal(byId[crashedRunId]!.finished_at, null);
    assert.equal(byId[queuedRunId]!.status, 'queued');

    await app1.close();
    app1Closed = true;

    // Restart over the same database: startup reconciles the orphan before serving.
    app2 = await setupTestApp({
      truncate: false,
      ai: new StubProvider(),
      config: { runWorkerPollMs: 30, runWorkerConcurrency: 1 },
    });

    const orphan = await app2.api('GET', `/api/v1/agent-runs/${crashedRunId}`, { token: builder.token });
    assert.equal(orphan.status, 200, JSON.stringify(orphan.body));
    assert.equal(orphan.body.run.status, 'failed');
    assert.equal(orphan.body.run.errorCode, 'worker_lost');
    assert.equal(orphan.body.run.error, WORKER_LOST_MESSAGE);
    assert.ok(orphan.body.run.startedAt, 'start time from before the crash is kept');
    assert.ok(orphan.body.run.finishedAt);
    assert.equal(orphan.body.approval, undefined);

    const orphanEvents = await runEvents(app2, owner.token, yardId, crashedRunId);
    assert.deepEqual(
      orphanEvents.map((e) => e.verb),
      ['agent_run.created', 'agent_run.failed']
    );
    assert.equal(orphanEvents[1].actorUserId, builder.userId);
    assert.equal(orphanEvents[1].actorAgentSlug, 'solution-architect');
    assert.deepEqual(orphanEvents[1].payload, {
      mode: 'draft-deliverable',
      agentSlug: 'solution-architect',
      errorCode: 'worker_lost',
      error: WORKER_LOST_MESSAGE,
    });

    // The queued run was not orphaned: the restarted worker claims and finishes it.
    const survivor = await waitForRun(app2, builder.token, queuedRunId);
    assert.equal(survivor.body.run.status, 'succeeded');
    assert.equal(survivor.body.run.errorCode, null);
    assert.equal(survivor.body.approval.status, 'pending');
    assert.equal(survivor.body.approval.agentRunId, queuedRunId);

    const survivorEvents = await runEvents(app2, owner.token, yardId, queuedRunId);
    assert.deepEqual(
      survivorEvents.map((e) => e.verb),
      ['agent_run.created', 'agent_run.succeeded']
    );

    const pending = await pendingApprovals(app2, owner.token, orgId);
    assert.equal(pending.some((a: any) => a.agentRunId === crashedRunId), false);
    assert.equal(pending.some((a: any) => a.agentRunId === queuedRunId), true);
  });
});
