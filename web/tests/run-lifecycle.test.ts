import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, api } from '../src/lib/api.ts';
import {
  RUN_ERROR_CODE_LABEL,
  RUN_STATUS_LABEL,
  describeEvent,
  errorTitle,
  isTerminalRun,
  runErrorLabel,
} from '../src/lib/describe.ts';
import { isAbortError, RunWaitTimeoutError, waitForRun } from '../src/lib/runs.ts';
import type { AgentRun, LogbookEvent, StartRunResponse } from '../src/lib/types.ts';

const origFetch = globalThis.fetch;
const origDocument = (globalThis as { document?: unknown }).document;

function setMockCookie(cookie: string) {
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { cookie } });
}

afterEach(() => {
  globalThis.fetch = origFetch;
  if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else Object.defineProperty(globalThis, 'document', { configurable: true, value: origDocument });
});

function runFixture(overrides: Partial<AgentRun> = {}): AgentRun {
  return {
    id: 'run-1',
    yardId: 'yard-1',
    deliverableId: null,
    agentSlug: 'solution-architect',
    agentVersion: '1.0.0',
    mode: 'draft-deliverable',
    provider: 'stub',
    model: 'stub-1',
    status: 'queued',
    input: { prompt: 'Billing engine' },
    contextManifest: null,
    output: null,
    error: null,
    errorCode: null,
    tokensIn: null,
    tokensOut: null,
    requestedBy: 'user-1',
    createdAt: '2026-12-28T10:00:00.000Z',
    startedAt: null,
    finishedAt: null,
    ...overrides,
  };
}

function mockRunSequence(snapshots: Array<Partial<StartRunResponse>>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  let i = 0;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    const body = snapshots[Math.min(i, snapshots.length - 1)]!;
    i += 1;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return calls;
}

describe('run lifecycle — waitForRun', () => {
  it('polls queued → running → succeeded and reports every snapshot', async () => {
    const calls = mockRunSequence([
      { run: runFixture({ status: 'queued' }) },
      { run: runFixture({ status: 'running', startedAt: '2026-12-28T10:00:01.000Z' }) },
      {
        run: runFixture({
          status: 'succeeded',
          startedAt: '2026-12-28T10:00:01.000Z',
          finishedAt: '2026-12-28T10:00:02.000Z',
          output: { title: 'Draft: Billing engine' },
        }),
        approval: { id: 'ap-1', status: 'pending', agentRunId: 'run-1' } as StartRunResponse['approval'],
      },
    ]);
    const seen: string[] = [];
    const final = await waitForRun('run-1', {
      intervalMs: 5,
      onUpdate: (snapshot) => seen.push(snapshot.run.status),
    });
    assert.deepEqual(seen, ['queued', 'running', 'succeeded']);
    assert.equal(final.run.status, 'succeeded');
    assert.equal(final.approval?.status, 'pending');
    assert.equal(calls.length, 3);
    for (const c of calls) {
      assert.equal(c.url, '/api/v1/agent-runs/run-1');
      assert.equal(c.init?.method, 'GET');
    }
  });

  it('stops on a failed run and returns its error code', async () => {
    mockRunSequence([
      { run: runFixture({ status: 'running', startedAt: '2026-12-28T10:00:01.000Z' }) },
      {
        run: runFixture({
          status: 'failed',
          errorCode: 'timeout',
          error: 'Timed out: the AI provider did not respond within 300 ms and the run was stopped.',
          startedAt: '2026-12-28T10:00:01.000Z',
          finishedAt: '2026-12-28T10:00:02.000Z',
        }),
      },
    ]);
    const final = await waitForRun('run-1', { intervalMs: 5 });
    assert.equal(final.run.status, 'failed');
    assert.equal(final.run.errorCode, 'timeout');
  });

  it('stops on a cancelled run', async () => {
    mockRunSequence([
      { run: runFixture({ status: 'cancelled', errorCode: 'cancelled', error: 'Run cancelled.' }) },
    ]);
    const final = await waitForRun('run-1', { intervalMs: 5 });
    assert.equal(final.run.status, 'cancelled');
    assert.equal(final.run.errorCode, 'cancelled');
  });

  it('aborts polling when the signal fires, without issuing another request', async () => {
    const controller = new AbortController();
    const calls = mockRunSequence([{ run: runFixture({ status: 'running', startedAt: '2026-12-28T10:00:01.000Z' }) }]);
    await assert.rejects(
      waitForRun('run-1', {
        intervalMs: 60_000,
        signal: controller.signal,
        onUpdate: () => controller.abort(),
      }),
      (err: unknown) => isAbortError(err)
    );
    assert.equal(calls.length, 1);
  });

  it('throws RunWaitTimeoutError when the run never reaches a terminal status', async () => {
    mockRunSequence([{ run: runFixture({ status: 'queued' }) }]);
    await assert.rejects(
      waitForRun('run-1', { intervalMs: 5, timeoutMs: 20 }),
      (err: unknown) => err instanceof RunWaitTimeoutError && err.runId === 'run-1'
    );
  });
});

describe('run lifecycle — api client, labels and logbook descriptions', () => {
  it('GETs a run and POSTs cancel with the CSRF header', async () => {
    setMockCookie('sy_csrf=csrf-run');
    const calls = mockRunSequence([
      { run: runFixture({ status: 'running', startedAt: '2026-12-28T10:00:01.000Z' }) },
      {
        run: runFixture({
          status: 'cancelled',
          errorCode: 'cancelled',
          error: 'Run cancelled.',
          startedAt: '2026-12-28T10:00:01.000Z',
          finishedAt: '2026-12-28T10:00:02.000Z',
        }),
      },
    ]);
    const got = await api.getAgentRun('run-1');
    assert.equal(got.run.status, 'running');
    const cancelled = await api.cancelAgentRun('run-1');
    assert.equal(cancelled.run.status, 'cancelled');
    assert.equal(cancelled.run.errorCode, 'cancelled');
    assert.equal(calls.length, 2);
    assert.equal(calls[0]!.url, '/api/v1/agent-runs/run-1');
    assert.equal(calls[0]!.init?.method, 'GET');
    assert.equal(calls[1]!.url, '/api/v1/agent-runs/run-1/cancel');
    assert.equal(calls[1]!.init?.method, 'POST');
    const headers = calls[1]!.init?.headers as Record<string, string>;
    assert.equal(headers['x-csrf-token'], 'csrf-run');
  });

  it('maps a 409 run_finished to a titled ApiError', async () => {
    setMockCookie('sy_csrf=csrf-run');
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'run_finished',
            message: 'This run has already finished (succeeded).',
            details: { status: 'succeeded' },
          },
        }),
        { status: 409, headers: { 'content-type': 'application/json' } }
      )) as typeof fetch;
    await assert.rejects(
      api.cancelAgentRun('run-1'),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 409);
        assert.equal(err.code, 'run_finished');
        assert.deepEqual(err.details, { status: 'succeeded' });
        assert.equal(errorTitle(err), 'Run already finished');
        return true;
      }
    );
  });

  it('labels every run status and every error code', () => {
    assert.deepEqual(RUN_STATUS_LABEL, {
      queued: 'Queued',
      running: 'Running',
      succeeded: 'Succeeded',
      failed: 'Failed',
      cancelled: 'Cancelled',
    });
    assert.equal(isTerminalRun({ status: 'queued' }), false);
    assert.equal(isTerminalRun({ status: 'running' }), false);
    assert.equal(isTerminalRun({ status: 'succeeded' }), true);
    assert.equal(isTerminalRun({ status: 'failed' }), true);
    assert.equal(isTerminalRun({ status: 'cancelled' }), true);
    assert.deepEqual(Object.keys(RUN_ERROR_CODE_LABEL).sort(), [
      'cancelled',
      'invalid_output',
      'provider_error',
      'timeout',
      'worker_lost',
      'worker_shutdown',
      'yard_archived',
    ]);
    assert.equal(runErrorLabel('timeout'), 'Timed out');
    assert.equal(runErrorLabel('worker_lost'), 'Worker lost');
    assert.equal(runErrorLabel('worker_shutdown'), 'Worker stopped');
    assert.equal(runErrorLabel('yard_archived'), 'Yard archived');
    assert.equal(runErrorLabel('invalid_output'), 'Invalid model output');
    assert.equal(runErrorLabel('provider_error'), 'Provider error');
    assert.equal(runErrorLabel('cancelled'), 'Cancelled');
    assert.equal(runErrorLabel(null), null);
    assert.equal(runErrorLabel('mystery_code'), 'mystery_code');
  });

  it('describes agent_run.failed with its error code and agent_run.cancelled', () => {
    const event = (verb: string, payload: Record<string, unknown>): LogbookEvent => ({
      id: 1,
      orgId: 'org-1',
      yardId: 'yard-1',
      actorUserId: 'user-1',
      actorAgentSlug: 'solution-architect',
      verb,
      subjectType: 'agent_run',
      subjectId: 'run-1',
      payload,
      createdAt: '2026-12-28T10:00:00.000Z',
    });

    const timedOut = describeEvent(
      event('agent_run.failed', {
        mode: 'draft-deliverable',
        agentSlug: 'solution-architect',
        errorCode: 'timeout',
        error: 'Timed out: the AI provider did not respond within 300 ms and the run was stopped.',
      })
    );
    assert.equal(timedOut.title, 'Agent run failed — Timed out');
    assert.equal(timedOut.detail, 'Deliverable draft · Timed out: the AI provider did not respond within 300 ms and the run was stopped.');
    assert.equal(timedOut.tone, 'danger');

    const lost = describeEvent(
      event('agent_run.failed', {
        mode: 'draft-deliverable',
        agentSlug: 'solution-architect',
        errorCode: 'worker_lost',
        error: 'The worker stopped before this run finished. Start a new run.',
      })
    );
    assert.equal(lost.title, 'Agent run failed — Worker lost');

    const legacy = describeEvent(
      event('agent_run.failed', { mode: 'audit-deliverable', error: 'provider exploded' })
    );
    assert.equal(legacy.title, 'Agent run failed');
    assert.equal(legacy.detail, 'Deliverable audit · provider exploded');
    assert.equal(legacy.tone, 'danger');

    const cancelledRunning = describeEvent(
      event('agent_run.cancelled', {
        mode: 'draft-deliverable',
        agentSlug: 'solution-architect',
        errorCode: 'cancelled',
        wasRunning: true,
      })
    );
    assert.equal(cancelledRunning.title, 'Agent run cancelled');
    assert.equal(cancelledRunning.detail, 'Deliverable draft · solution-architect · stopped while running');
    assert.equal(cancelledRunning.tone, 'warn');

    const cancelledQueued = describeEvent(
      event('agent_run.cancelled', {
        mode: 'draft-deliverable',
        agentSlug: 'solution-architect',
        errorCode: 'cancelled',
        wasRunning: false,
      })
    );
    assert.equal(cancelledQueued.detail, 'Deliverable draft · solution-architect · cancelled before it started');
    assert.equal(cancelledQueued.tone, 'warn');
  });
});
