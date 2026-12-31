import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { currentPeriod } from '../src/modules/allocation/service.ts';
import { setupTestApp, waitForRun, type TestApp } from './helpers.ts';

const MISSING = '00000000-0000-4000-8000-000000000000';

interface Account {
  token: string;
  userId: string;
  email: string;
  name: string;
}

interface Scene {
  owner: Account;
  org: { id: string; slug: string; name: string };
  supervisor: Account;
  builder: Account;
  builder2: Account;
  reviewer: Account;
  outsider: Account;
  yard: { id: string };
}

describe('Allocation — budgets, capacity requests, Foundry enforcement (M2.6, OD-36)', () => {
  let app: TestApp;

  before(async () => {
    app = await setupTestApp();
  });

  after(async () => {
    await app.close();
  });

  async function member(ownerToken: string, orgId: string, role: string, name = role) {
    const u = await app.register(name);
    const added = await app.addMember(ownerToken, orgId, u.email, role);
    assert.equal(added.status, 201, JSON.stringify(added.body));
    return u;
  }

  async function makeScene(): Promise<Scene> {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const supervisor = await member(owner.token, org.id, 'supervisor');
    const builder = await member(owner.token, org.id, 'builder');
    const builder2 = await member(owner.token, org.id, 'builder', 'builder-two');
    const reviewer = await member(owner.token, org.id, 'reviewer');
    const outsider = await app.register('outsider');
    const yard = await app.createYard(owner.token, org.id, 'Harbor Ops');
    return { owner, org, supervisor, builder, builder2, reviewer, outsider, yard };
  }

  function setBudget(token: string, yardId: string, body: Record<string, unknown>) {
    return app.api('PUT', `/api/v1/yards/${yardId}/allocations`, { token, body });
  }

  function getState(token: string, yardId: string) {
    return app.api('GET', `/api/v1/yards/${yardId}/allocations`, { token });
  }

  function requestCapacity(token: string, yardId: string, body: Record<string, unknown>) {
    return app.api('POST', `/api/v1/yards/${yardId}/allocation-requests`, { token, body });
  }

  function decide(token: string, requestId: string, body: Record<string, unknown>) {
    return app.api('POST', `/api/v1/allocation-requests/${requestId}/decide`, { token, body });
  }

  function runDraft(token: string, yardId: string, extra: Record<string, unknown> = {}) {
    return app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, {
      token,
      body: { mode: 'draft-deliverable', prompt: 'Draft a deliverable', ...extra },
    });
  }

  async function yardEvents(token: string, yardId: string) {
    const res = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.events as any[];
  }

  async function notificationsOf(token: string, orgId: string) {
    const res = await app.api('GET', `/api/v1/notifications?orgId=${orgId}`, { token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.notifications as any[];
  }

  async function count(sql: string, params: unknown[] = []): Promise<number> {
    const res = await app.pool.query<{ n: number }>(sql, params);
    return res.rows[0]!.n;
  }

  /** Seeds a persisted agent run (the only usage record) with exact token counts. */
  async function seedRun(opts: {
    yardId: string;
    userId: string;
    agentSlug?: string;
    tokensIn: number;
    tokensOut: number;
    status?: 'succeeded' | 'failed';
    createdAt?: Date;
  }): Promise<string> {
    const res = await app.pool.query<{ id: string }>(
      `INSERT INTO agent_runs
         (yard_id, agent_slug, mode, provider, model, status, tokens_in, tokens_out, requested_by, created_at, started_at, finished_at)
       VALUES ($1, $2, 'draft-deliverable', 'stub', 'stub-1', $3, $4, $5, $6, coalesce($7, now()), now(), now())
       RETURNING id`,
      [
        opts.yardId,
        opts.agentSlug ?? 'solution-architect',
        opts.status ?? 'succeeded',
        opts.tokensIn,
        opts.tokensOut,
        opts.userId,
        opts.createdAt ?? null,
      ]
    );
    return res.rows[0]!.id;
  }

  // ----- Budgets ---------------------------------------------------------------

  test('budgets: supervisor sets Yard, member and agent limits (201), updates report created:false, each write is a Logbook event', async () => {
    const s = await makeScene();

    const yardBudget = await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 50_000 });
    assert.equal(yardBudget.status, 201, JSON.stringify(yardBudget.body));
    assert.equal(yardBudget.body.created, true);
    const a = yardBudget.body.allocation;
    assert.equal(a.yardId, s.yard.id);
    assert.equal(a.scope, 'yard');
    assert.equal(a.userId, null);
    assert.equal(a.agentSlug, null);
    assert.equal(a.limitTokens, 50_000);
    assert.equal(a.usedTokens, 0);
    assert.equal(a.remainingTokens, 50_000);
    assert.equal(a.setBy, s.supervisor.userId);
    assert.equal(a.setByName, 'supervisor');
    assert.ok(a.createdAt && a.updatedAt);

    const memberBudget = await setBudget(s.supervisor.token, s.yard.id, {
      scope: 'member',
      userId: s.builder.userId,
      limitTokens: 20_000,
    });
    assert.equal(memberBudget.status, 201, JSON.stringify(memberBudget.body));
    assert.equal(memberBudget.body.allocation.userName, s.builder.name);
    assert.equal(memberBudget.body.allocation.userId, s.builder.userId);

    const agentBudget = await setBudget(s.owner.token, s.yard.id, {
      scope: 'agent',
      agentSlug: 'spec-writer',
      limitTokens: 10_000,
    });
    assert.equal(agentBudget.status, 201, JSON.stringify(agentBudget.body));
    assert.equal(agentBudget.body.allocation.agentName, 'Spec Writer');
    assert.equal(agentBudget.body.allocation.agentSlug, 'spec-writer');

    // State: yard → member → agent, with the setter's name.
    const state = await getState(s.reviewer.token, s.yard.id);
    assert.equal(state.status, 200, JSON.stringify(state.body));
    assert.deepEqual(
      state.body.allocations.map((x: any) => x.scope),
      ['yard', 'member', 'agent']
    );
    const period = currentPeriod();
    assert.equal(state.body.period.start, period.start.toISOString());
    assert.equal(state.body.period.end, period.end.toISOString());
    assert.equal(state.body.usage.tokens, 0);
    assert.equal(state.body.usage.runs, 0);

    // Update: 200, created:false, previous limit recorded in the event.
    const updated = await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 75_000 });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.created, false);
    assert.equal(updated.body.allocation.limitTokens, 75_000);
    assert.equal(updated.body.allocation.id, a.id);

    const events = await yardEvents(s.owner.token, s.yard.id);
    const budgetEvents = events.filter((e) => e.verb === 'allocation.budget_set');
    assert.equal(budgetEvents.length, 4);
    // Newest first.
    assert.deepEqual(budgetEvents[0].payload, {
      scope: 'yard',
      limitTokens: 75_000,
      previousLimitTokens: 50_000,
    });
    assert.equal(budgetEvents[0].subjectType, 'allocation');
    assert.equal(budgetEvents[0].subjectId, a.id);
    assert.equal(budgetEvents[0].actorUserId, s.supervisor.userId);
    assert.equal(budgetEvents[0].yardId, s.yard.id);
    assert.deepEqual(budgetEvents[1].payload, {
      scope: 'agent',
      agentSlug: 'spec-writer',
      agentName: 'Spec Writer',
      limitTokens: 10_000,
      previousLimitTokens: null,
    });
    assert.deepEqual(budgetEvents[2].payload, {
      scope: 'member',
      userId: s.builder.userId,
      userName: s.builder.name,
      limitTokens: 20_000,
      previousLimitTokens: null,
    });
    assert.deepEqual(budgetEvents[3].payload, { scope: 'yard', limitTokens: 50_000, previousLimitTokens: null });
  });

  test('budgets: a same-limit PUT is a no-op — no event, no updated_at bump', async () => {
    const s = await makeScene();
    const first = await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 1000 });
    assert.equal(first.status, 201);
    const eventsBefore = await yardEvents(s.owner.token, s.yard.id);

    const again = await setBudget(s.owner.token, s.yard.id, { scope: 'yard', limitTokens: 1000 });
    assert.equal(again.status, 200);
    assert.equal(again.body.created, false);
    assert.equal(again.body.allocation.id, first.body.allocation.id);
    assert.equal(again.body.allocation.updatedAt, first.body.allocation.updatedAt);
    assert.equal(again.body.allocation.setBy, s.supervisor.userId, 'setter unchanged on a no-op');

    const eventsAfter = await yardEvents(s.owner.token, s.yard.id);
    assert.equal(eventsAfter.length, eventsBefore.length);
    assert.equal(await count('SELECT count(*)::int AS n FROM allocations WHERE yard_id = $1', [s.yard.id]), 1);
  });

  test('budgets: validation — negative, fractional, oversized and malformed targets are 400 validation_failed and write nothing', async () => {
    const s = await makeScene();
    const bad: Array<Record<string, unknown>> = [
      { scope: 'yard', limitTokens: -1 },
      { scope: 'yard', limitTokens: 1_000_000_001 },
      { scope: 'yard', limitTokens: 1.5 },
      { scope: 'yard', limitTokens: '100' },
      { scope: 'yard' },
      { scope: 'yard', limitTokens: 10, extra: true },
      { scope: 'yard', limitTokens: 10, userId: s.builder.userId },
      { scope: 'team', limitTokens: 10 },
      { scope: 'member', limitTokens: 10 },
      { scope: 'member', userId: 'not-a-uuid', limitTokens: 10 },
      { scope: 'agent', limitTokens: 10 },
      { scope: 'agent', agentSlug: '', limitTokens: 10 },
    ];
    for (const body of bad) {
      const res = await setBudget(s.supervisor.token, s.yard.id, body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.error.code, 'validation_failed', JSON.stringify(body));
    }
    assert.equal(await count('SELECT count(*)::int AS n FROM allocations WHERE yard_id = $1', [s.yard.id]), 0);
    assert.equal(await count("SELECT count(*)::int AS n FROM events WHERE yard_id = $1 AND verb LIKE 'allocation.%'", [s.yard.id]), 0);
  });

  test('budgets: target validation — a member outside the organization or an unknown agent is 422 allocation_target_invalid, and nothing is written', async () => {
    const s = await makeScene();
    const nonMember = await setBudget(s.supervisor.token, s.yard.id, {
      scope: 'member',
      userId: s.outsider.userId,
      limitTokens: 1000,
    });
    assert.equal(nonMember.status, 422, JSON.stringify(nonMember.body));
    assert.equal(nonMember.body.error.code, 'allocation_target_invalid');
    assert.equal(nonMember.body.error.message, 'That member is not part of this organization.');
    assert.deepEqual(nonMember.body.error.details, { scope: 'member', field: 'userId', userId: s.outsider.userId });

    const unknownAgent = await setBudget(s.supervisor.token, s.yard.id, {
      scope: 'agent',
      agentSlug: 'ghost-writer',
      limitTokens: 1000,
    });
    assert.equal(unknownAgent.status, 422, JSON.stringify(unknownAgent.body));
    assert.equal(unknownAgent.body.error.code, 'allocation_target_invalid');
    assert.equal(unknownAgent.body.error.message, 'Agent "ghost-writer" is not available.');
    assert.deepEqual(unknownAgent.body.error.details, {
      scope: 'agent',
      field: 'agentSlug',
      agentSlug: 'ghost-writer',
    });

    // A disabled agent is not a valid target either.
    await app.pool.query("UPDATE agents SET enabled = false WHERE slug = 'deliverable-auditor'");
    try {
      const disabled = await setBudget(s.supervisor.token, s.yard.id, {
        scope: 'agent',
        agentSlug: 'deliverable-auditor',
        limitTokens: 1000,
      });
      assert.equal(disabled.status, 422);
      assert.equal(disabled.body.error.code, 'allocation_target_invalid');
    } finally {
      await app.pool.query("UPDATE agents SET enabled = true WHERE slug = 'deliverable-auditor'");
    }

    assert.equal(await count('SELECT count(*)::int AS n FROM allocations WHERE yard_id = $1', [s.yard.id]), 0);
    const events = await yardEvents(s.owner.token, s.yard.id);
    assert.equal(events.filter((e) => e.verb.startsWith('allocation.')).length, 0, 'refusals are not recorded');
  });

  test('budgets: DELETE removes the budget, records allocation.budget_removed, and refuses unknown or cross-Yard ids with 404', async () => {
    const s = await makeScene();
    const otherYard = await app.createYard(s.owner.token, s.org.id, 'Second Yard');

    const budget = await setBudget(s.supervisor.token, s.yard.id, {
      scope: 'member',
      userId: s.builder.userId,
      limitTokens: 8000,
    });
    const allocationId = budget.body.allocation.id;
    const otherBudget = await setBudget(s.supervisor.token, otherYard.id, { scope: 'yard', limitTokens: 5000 });

    // A budget of another Yard in the same org is not reachable through this Yard.
    const crossYard = await app.api('DELETE', `/api/v1/yards/${s.yard.id}/allocations/${otherBudget.body.allocation.id}`, {
      token: s.supervisor.token,
    });
    assert.equal(crossYard.status, 404);
    assert.equal(crossYard.body.error.message, 'Allocation not found.');

    const removed = await app.api('DELETE', `/api/v1/yards/${s.yard.id}/allocations/${allocationId}`, {
      token: s.supervisor.token,
    });
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.deepEqual(removed.body, { removed: true });

    const state = await getState(s.supervisor.token, s.yard.id);
    assert.equal(state.body.allocations.length, 0);

    const events = await yardEvents(s.owner.token, s.yard.id);
    const removedEvent = events.find((e) => e.verb === 'allocation.budget_removed');
    assert.ok(removedEvent);
    assert.equal(removedEvent.subjectId, allocationId);
    assert.equal(removedEvent.subjectType, 'allocation');
    assert.deepEqual(removedEvent.payload, {
      scope: 'member',
      userId: s.builder.userId,
      userName: s.builder.name,
      previousLimitTokens: 8000,
    });

    const again = await app.api('DELETE', `/api/v1/yards/${s.yard.id}/allocations/${allocationId}`, {
      token: s.supervisor.token,
    });
    assert.equal(again.status, 404);
    const unknown = await app.api('DELETE', `/api/v1/yards/${s.yard.id}/allocations/${MISSING}`, {
      token: s.supervisor.token,
    });
    assert.equal(unknown.status, 404);
    const malformed = await app.api('DELETE', `/api/v1/yards/${s.yard.id}/allocations/not-a-uuid`, {
      token: s.supervisor.token,
    });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, 'validation_failed');
  });

  // ----- Usage -----------------------------------------------------------------

  test('usage: state aggregates succeeded runs of the current UTC month — failed and prior-month runs are excluded; breakdowns are ordered by name, never by usage', async () => {
    const s = await makeScene();
    const period = currentPeriod();
    const priorMonth = new Date(period.start.getTime() - 60_000);

    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 100, tokensOut: 50 });
    await seedRun({ yardId: s.yard.id, userId: s.builder2.userId, tokensIn: 20, tokensOut: 30 });
    await seedRun({ yardId: s.yard.id, userId: s.builder2.userId, agentSlug: 'spec-writer', tokensIn: 5, tokensOut: 5 });
    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 999, tokensOut: 999, status: 'failed' });
    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 500, tokensOut: 500, createdAt: priorMonth });

    // Budgets alongside usage: Yard 250, member builder 120, agent Solution Architect 150.
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 250 });
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'member', userId: s.builder.userId, limitTokens: 120 });
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'agent', agentSlug: 'solution-architect', limitTokens: 150 });

    const state = await getState(s.builder.token, s.yard.id);
    assert.equal(state.status, 200, JSON.stringify(state.body));
    const usage = state.body.usage;
    assert.equal(usage.tokensIn, 125);
    assert.equal(usage.tokensOut, 85);
    assert.equal(usage.tokens, 210);
    assert.equal(usage.runs, 3);

    // Ordered by member name (ascending), not by tokens.
    const memberNames = usage.byMember.map((m: any) => m.name);
    assert.deepEqual(memberNames, [...memberNames].sort());
    const byMember = Object.fromEntries(usage.byMember.map((m: any) => [m.userId, m]));
    assert.deepEqual(
      { tokens: byMember[s.builder.userId].tokens, runs: byMember[s.builder.userId].runs },
      { tokens: 150, runs: 1 }
    );
    assert.deepEqual(
      { tokens: byMember[s.builder2.userId].tokens, runs: byMember[s.builder2.userId].runs },
      { tokens: 60, runs: 2 }
    );

    // Ordered by agent name: Solution Architect before Spec Writer.
    assert.deepEqual(
      usage.byAgent.map((a: any) => a.agentName),
      ['Solution Architect', 'Spec Writer']
    );
    assert.deepEqual(
      usage.byAgent.map((a: any) => ({ slug: a.agentSlug, tokens: a.tokens, runs: a.runs })),
      [
        { slug: 'solution-architect', tokens: 200, runs: 2 },
        { slug: 'spec-writer', tokens: 10, runs: 1 },
      ]
    );

    // Allocation rows carry used / remaining from the same period math.
    const byScope = Object.fromEntries(state.body.allocations.map((a: any) => [a.scope, a]));
    assert.equal(byScope.yard.usedTokens, 210);
    assert.equal(byScope.yard.remainingTokens, 40);
    assert.equal(byScope.member.usedTokens, 150);
    assert.equal(byScope.member.remainingTokens, 0, 'over-limit remaining clamps at zero');
    assert.equal(byScope.agent.usedTokens, 200);
    assert.equal(byScope.agent.remainingTokens, 0);
  });

  // ----- Capacity requests -------------------------------------------------------

  test('requests: a builder creates a capacity request (201), it is logged, and every supervisor is notified — except the requester', async () => {
    const s = await makeScene();
    await setBudget(s.supervisor.token, s.yard.id, {
      scope: 'member',
      userId: s.builder.userId,
      limitTokens: 4000,
    });

    const created = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'member',
      userId: s.builder.userId,
      requestedTokens: 12_000,
      reason: '  Need room for the Q1 spec imports.  ',
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const req = created.body.request;
    assert.equal(req.yardId, s.yard.id);
    assert.equal(req.scope, 'member');
    assert.equal(req.userId, s.builder.userId);
    assert.equal(req.userName, s.builder.name);
    assert.equal(req.agentSlug, null);
    assert.equal(req.requestedTokens, 12_000);
    assert.equal(req.currentLimitTokens, 4000);
    assert.equal(req.reason, 'Need room for the Q1 spec imports.');
    assert.equal(req.status, 'pending');
    assert.equal(req.requestedBy, s.builder.userId);
    assert.equal(req.requestedByName, 'builder');
    assert.equal(req.decidedBy, null);
    assert.equal(req.decidedByName, null);
    assert.equal(req.decisionNote, null);
    assert.equal(req.decidedAt, null);
    assert.ok(req.createdAt);

    const events = await yardEvents(s.owner.token, s.yard.id);
    const event = events.find((e) => e.verb === 'allocation.requested');
    assert.ok(event);
    assert.equal(event.subjectType, 'allocation_request');
    assert.equal(event.subjectId, req.id);
    assert.equal(event.actorUserId, s.builder.userId);
    assert.deepEqual(event.payload, {
      scope: 'member',
      userId: s.builder.userId,
      userName: s.builder.name,
      requestedTokens: 12_000,
      reason: 'Need room for the Q1 spec imports.',
    });

    // Supervisors and the owner are notified; the requester, another builder and the reviewer are not.
    const expectedTitle = `12,000 tokens/month for ${s.builder.name}`;
    for (const recipient of [s.supervisor, s.owner]) {
      const mine = (await notificationsOf(recipient.token, s.org.id)).filter((n) => n.type === 'allocation.requested');
      assert.equal(mine.length, 1, recipient.email);
      assert.equal(mine[0].subjectType, 'allocation_request');
      assert.equal(mine[0].subjectId, req.id);
      assert.equal(mine[0].title, expectedTitle);
      assert.equal(mine[0].actorUserId, s.builder.userId);
      assert.equal(mine[0].yardId, s.yard.id);
      assert.equal(mine[0].readAt, null);
    }
    for (const other of [s.builder, s.builder2, s.reviewer]) {
      const mine = (await notificationsOf(other.token, s.org.id)).filter((n) => n.type === 'allocation.requested');
      assert.equal(mine.length, 0, other.email);
    }
  });

  test('requests: one pending request per scope target — a duplicate is 409 allocation_request_pending, another scope is fine', async () => {
    const s = await makeScene();
    const first = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'member',
      userId: s.builder.userId,
      requestedTokens: 5000,
      reason: 'More room.',
    });
    assert.equal(first.status, 201);
    assert.equal(first.body.request.currentLimitTokens, null, 'no budget set yet');

    const duplicate = await requestCapacity(s.builder2.token, s.yard.id, {
      scope: 'member',
      userId: s.builder.userId,
      requestedTokens: 9000,
      reason: 'Same scope, second pending request.',
    });
    assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));
    assert.equal(duplicate.body.error.code, 'allocation_request_pending');
    assert.equal(duplicate.body.error.message, 'A pending allocation request already exists for this scope.');

    // Another target in the same scope, and another scope, are independent.
    const otherMember = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'member',
      userId: s.builder2.userId,
      requestedTokens: 3000,
      reason: 'For a teammate.',
    });
    assert.equal(otherMember.status, 201);
    const yardRequest = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'yard',
      requestedTokens: 100_000,
      reason: 'The whole yard is nearly out.',
    });
    assert.equal(yardRequest.status, 201);
    const agentRequest = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'agent',
      agentSlug: 'solution-architect',
      requestedTokens: 20_000,
      reason: 'Architect drafts are expensive this month.',
    });
    assert.equal(agentRequest.status, 201);
    assert.equal(agentRequest.body.request.agentName, 'Solution Architect');

    assert.equal(await count("SELECT count(*)::int AS n FROM allocation_requests WHERE yard_id = $1 AND status = 'pending'", [s.yard.id]), 4);
  });

  test('requests: validation — reason and token bounds are enforced (400 validation_failed) and unknown keys are rejected', async () => {
    const s = await makeScene();
    const bad: Array<Record<string, unknown>> = [
      { scope: 'yard', requestedTokens: 100, reason: '' },
      { scope: 'yard', requestedTokens: 100, reason: '   ' },
      { scope: 'yard', requestedTokens: 100, reason: 'x'.repeat(1001) },
      { scope: 'yard', requestedTokens: 100 },
      { scope: 'yard', requestedTokens: 0, reason: 'Zero is not a request.' },
      { scope: 'yard', requestedTokens: -5, reason: 'Negative.' },
      { scope: 'yard', requestedTokens: 1.5, reason: 'Fraction.' },
      { scope: 'yard', requestedTokens: 1_000_000_001, reason: 'Too big.' },
      { scope: 'yard', requestedTokens: 100, reason: 'Fine.', extra: 1 },
      { scope: 'member', requestedTokens: 100, reason: 'Missing member.' },
      { scope: 'agent', requestedTokens: 100, reason: 'Missing agent.' },
      { scope: 'yard', userId: s.builder.userId, requestedTokens: 100, reason: 'Yard requests take no target.' },
    ];
    for (const body of bad) {
      const res = await requestCapacity(s.builder.token, s.yard.id, body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.error.code, 'validation_failed', JSON.stringify(body));
    }
    // A reason of exactly the maximum length is accepted.
    const max = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'yard',
      requestedTokens: 100,
      reason: 'r'.repeat(1000),
    });
    assert.equal(max.status, 201);

    // Invalid targets behave like budget targets.
    const nonMember = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'member',
      userId: s.outsider.userId,
      requestedTokens: 100,
      reason: 'Not a member.',
    });
    assert.equal(nonMember.status, 422);
    assert.equal(nonMember.body.error.code, 'allocation_target_invalid');
    const unknownAgent = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'agent',
      agentSlug: 'ghost-writer',
      requestedTokens: 100,
      reason: 'No such agent.',
    });
    assert.equal(unknownAgent.status, 422);
    assert.equal(unknownAgent.body.error.code, 'allocation_target_invalid');
    assert.equal(await count('SELECT count(*)::int AS n FROM allocation_requests WHERE yard_id = $1', [s.yard.id]), 1);
  });

  test('requests: list is newest first, filterable by status, bounded by limit, readable by reviewer+ only', async () => {
    const s = await makeScene();
    const r1 = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'yard',
      requestedTokens: 1000,
      reason: 'First.',
    });
    const r2 = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'member',
      userId: s.builder.userId,
      requestedTokens: 2000,
      reason: 'Second.',
    });
    const r3 = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'agent',
      agentSlug: 'spec-writer',
      requestedTokens: 3000,
      reason: 'Third.',
    });
    assert.equal((await decide(s.owner.token, r1.body.request.id, { decision: 'rejected', note: 'No.' })).status, 200);
    assert.equal((await decide(s.owner.token, r2.body.request.id, { decision: 'approved' })).status, 200);

    const all = await app.api('GET', `/api/v1/yards/${s.yard.id}/allocation-requests`, { token: s.reviewer.token });
    assert.equal(all.status, 200, JSON.stringify(all.body));
    assert.deepEqual(
      all.body.requests.map((r: any) => r.id),
      [r3.body.request.id, r2.body.request.id, r1.body.request.id]
    );

    const pending = await app.api('GET', `/api/v1/yards/${s.yard.id}/allocation-requests?status=pending`, {
      token: s.builder.token,
    });
    assert.equal(pending.status, 200);
    assert.deepEqual(
      pending.body.requests.map((r: any) => r.id),
      [r3.body.request.id]
    );

    const approved = await app.api('GET', `/api/v1/yards/${s.yard.id}/allocation-requests?status=approved`, {
      token: s.builder.token,
    });
    assert.deepEqual(
      approved.body.requests.map((r: any) => r.id),
      [r2.body.request.id]
    );
    assert.equal(approved.body.requests[0].currentLimitTokens, 2000, 'current limit reflects the approved budget');
    assert.equal(approved.body.requests[0].decidedBy, s.owner.userId);
    assert.equal(approved.body.requests[0].status, 'approved');

    const rejected = await app.api('GET', `/api/v1/yards/${s.yard.id}/allocation-requests?status=rejected`, {
      token: s.builder.token,
    });
    assert.equal(rejected.body.requests[0].decisionNote, 'No.');

    const limited = await app.api('GET', `/api/v1/yards/${s.yard.id}/allocation-requests?limit=1`, {
      token: s.builder.token,
    });
    assert.deepEqual(
      limited.body.requests.map((r: any) => r.id),
      [r3.body.request.id]
    );

    const badStatus = await app.api('GET', `/api/v1/yards/${s.yard.id}/allocation-requests?status=maybe`, {
      token: s.builder.token,
    });
    assert.equal(badStatus.status, 400);
    assert.equal(badStatus.body.error.code, 'invalid_request');

    const outsider = await app.api('GET', `/api/v1/yards/${s.yard.id}/allocation-requests`, { token: s.outsider.token });
    assert.equal(outsider.status, 403);
    const unknownYard = await app.api('GET', `/api/v1/yards/${MISSING}/allocation-requests`, { token: s.owner.token });
    assert.equal(unknownYard.status, 404);
    assert.equal(unknownYard.body.error.message, 'Yard not found.');
    const anon = await app.api('GET', `/api/v1/yards/${s.yard.id}/allocation-requests`);
    assert.equal(anon.status, 401);
  });

  // ----- Decisions ---------------------------------------------------------------

  test('decide: approving a request sets the budget to the requested tokens in the same transaction and notifies the requester', async () => {
    const s = await makeScene();
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'member', userId: s.builder.userId, limitTokens: 500 });
    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 300, tokensOut: 200 });

    const created = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'member',
      userId: s.builder.userId,
      requestedTokens: 2000,
      reason: 'Quarter close is next week.',
    });
    const requestId = created.body.request.id;
    const before = await yardEvents(s.owner.token, s.yard.id);

    const approved = await decide(s.supervisor.token, requestId, {
      decision: 'approved',
      note: '  Approved for quarter close.  ',
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    const req = approved.body.request;
    assert.equal(req.id, requestId);
    assert.equal(req.status, 'approved');
    assert.equal(req.decidedBy, s.supervisor.userId);
    assert.equal(req.decidedByName, 'supervisor');
    assert.equal(req.decisionNote, 'Approved for quarter close.');
    assert.ok(req.decidedAt);
    assert.equal(req.currentLimitTokens, 2000);

    const allocation = approved.body.allocation;
    assert.ok(allocation);
    assert.equal(allocation.scope, 'member');
    assert.equal(allocation.userId, s.builder.userId);
    assert.equal(allocation.limitTokens, 2000);
    assert.equal(allocation.usedTokens, 500);
    assert.equal(allocation.remainingTokens, 1500);
    assert.equal(allocation.setBy, s.supervisor.userId);

    // Exactly one new event, for the approval — not a second budget_set event.
    const after = await yardEvents(s.owner.token, s.yard.id);
    assert.equal(after.length, before.length + 1);
    const event = after[0];
    assert.equal(event.verb, 'allocation.request_approved');
    assert.equal(event.subjectType, 'allocation_request');
    assert.equal(event.subjectId, requestId);
    assert.equal(event.actorUserId, s.supervisor.userId);
    assert.deepEqual(event.payload, {
      scope: 'member',
      userId: s.builder.userId,
      userName: s.builder.name,
      limitTokens: 2000,
      previousLimitTokens: 500,
      allocationId: allocation.id,
    });

    // Requester is notified of the decision.
    const inbox = (await notificationsOf(s.builder.token, s.org.id)).filter((n) => n.type === 'allocation.approved');
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].subjectType, 'allocation_request');
    assert.equal(inbox[0].subjectId, requestId);
    assert.equal(inbox[0].title, `2,000 tokens/month for ${s.builder.name}`);
    assert.equal(inbox[0].actorUserId, s.supervisor.userId);

    // The scope can be requested again now that the previous request is decided.
    const again = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'member',
      userId: s.builder.userId,
      requestedTokens: 3000,
      reason: 'Still not enough.',
    });
    assert.equal(again.status, 201);
  });

  test('decide: approving a request for a scope without a budget creates the budget (previousLimitTokens null)', async () => {
    const s = await makeScene();
    const created = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'agent',
      agentSlug: 'spec-writer',
      requestedTokens: 7000,
      reason: 'We want a standing spec-writer budget.',
    });
    const approved = await decide(s.owner.token, created.body.request.id, { decision: 'approved' });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.allocation.scope, 'agent');
    assert.equal(approved.body.allocation.agentSlug, 'spec-writer');
    assert.equal(approved.body.allocation.limitTokens, 7000);
    assert.equal(approved.body.allocation.usedTokens, 0);

    const events = await yardEvents(s.owner.token, s.yard.id);
    const event = events.find((e) => e.verb === 'allocation.request_approved');
    assert.deepEqual(event.payload, {
      scope: 'agent',
      agentSlug: 'spec-writer',
      agentName: 'Spec Writer',
      limitTokens: 7000,
      previousLimitTokens: null,
      allocationId: approved.body.allocation.id,
    });
  });

  test('decide: rejecting a request changes no budget, records the reason and notifies the requester; the scope can be requested again', async () => {
    const s = await makeScene();
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 1000 });
    const created = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'yard',
      requestedTokens: 50_000,
      reason: 'Bigger budget please.',
    });
    const requestId = created.body.request.id;

    const rejected = await decide(s.supervisor.token, requestId, {
      decision: 'rejected',
      note: 'Spend the current budget first.',
    });
    assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
    assert.equal(rejected.body.request.status, 'rejected');
    assert.equal(rejected.body.request.decisionNote, 'Spend the current budget first.');
    assert.equal(rejected.body.allocation, null);

    const state = await getState(s.owner.token, s.yard.id);
    assert.equal(state.body.allocations.length, 1);
    assert.equal(state.body.allocations[0].limitTokens, 1000, 'budget unchanged by a rejection');

    const events = await yardEvents(s.owner.token, s.yard.id);
    const event = events.find((e) => e.verb === 'allocation.request_rejected');
    assert.ok(event);
    assert.equal(event.subjectId, requestId);
    assert.deepEqual(event.payload, {
      scope: 'yard',
      requestedTokens: 50_000,
      note: 'Spend the current budget first.',
    });

    const inbox = (await notificationsOf(s.builder.token, s.org.id)).filter((n) => n.type === 'allocation.rejected');
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].subjectId, requestId);
    assert.equal(inbox[0].title, '50,000 tokens/month for the whole yard');
    assert.equal(inbox[0].actorUserId, s.supervisor.userId);

    const reRequest = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'yard',
      requestedTokens: 20_000,
      reason: 'Smaller ask.',
    });
    assert.equal(reRequest.status, 201);
  });

  test('decide: permissions and state — role gate, outsider, self-decision, double decision, unknown, malformed and archived Yard', async () => {
    const s = await makeScene();
    const builderReq = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'yard',
      requestedTokens: 1000,
      reason: 'Please.',
    });
    const requestId = builderReq.body.request.id;

    // Builder and reviewer lack the supervisor role.
    for (const who of [s.builder, s.reviewer]) {
      const res = await decide(who.token, requestId, { decision: 'approved' });
      assert.equal(res.status, 403, who.email);
      assert.equal(res.body.error.code, 'forbidden');
      assert.equal(res.body.error.message, 'This action requires the supervisor role or higher.');
    }
    // Outsider: not a member.
    const outsider = await decide(s.outsider.token, requestId, { decision: 'approved' });
    assert.equal(outsider.status, 403);
    assert.equal(outsider.body.error.message, 'You are not a member of this organization.');
    // Anonymous.
    const anon = await app.api('POST', `/api/v1/allocation-requests/${requestId}/decide`, {
      body: { decision: 'approved' },
    });
    assert.equal(anon.status, 401);

    // Self-decision: a supervisor cannot decide their own request; an owner may.
    const supReq = await requestCapacity(s.supervisor.token, s.yard.id, {
      scope: 'member',
      userId: s.supervisor.userId,
      requestedTokens: 900,
      reason: 'For my own runs.',
    });
    assert.equal(supReq.status, 201);
    const selfDecide = await decide(s.supervisor.token, supReq.body.request.id, { decision: 'approved' });
    assert.equal(selfDecide.status, 403);
    assert.equal(selfDecide.body.error.code, 'forbidden');
    assert.equal(selfDecide.body.error.message, 'You cannot decide your own allocation request.');
    const ownerDecides = await decide(s.owner.token, supReq.body.request.id, { decision: 'approved' });
    assert.equal(ownerDecides.status, 200, JSON.stringify(ownerDecides.body));

    const ownerReq = await requestCapacity(s.owner.token, s.yard.id, {
      scope: 'agent',
      agentSlug: 'spec-writer',
      requestedTokens: 4000,
      reason: 'Owner asks for an agent budget.',
    });
    const ownerSelf = await decide(s.owner.token, ownerReq.body.request.id, { decision: 'approved' });
    assert.equal(ownerSelf.status, 200, JSON.stringify(ownerSelf.body));
    assert.equal(ownerSelf.body.allocation.limitTokens, 4000);

    // A pending request is approved once; a second decision is 409 already_decided.
    const approved = await decide(s.supervisor.token, requestId, { decision: 'approved' });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.allocation.scope, 'yard');
    assert.equal(approved.body.allocation.limitTokens, 1000);
    const again = await decide(s.supervisor.token, requestId, { decision: 'rejected' });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'already_decided');
    assert.equal(again.body.error.message, 'This allocation request is already approved.');
    assert.deepEqual(again.body.error.details, { status: 'approved' });

    // Validation on the decide body.
    const pendingReq = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'yard',
      requestedTokens: 500,
      reason: 'Pending one.',
    });
    for (const body of [{}, { decision: 'maybe' }, { decision: 'approved', extra: 1 }, { decision: 'approved', note: 'x'.repeat(2001) }]) {
      const res = await decide(s.supervisor.token, pendingReq.body.request.id, body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.error.code, 'validation_failed');
    }

    // Unknown and malformed ids.
    const unknown = await decide(s.supervisor.token, MISSING, { decision: 'approved' });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.message, 'Allocation request not found.');
    const malformed = await app.api('POST', '/api/v1/allocation-requests/not-a-uuid/decide', {
      token: s.supervisor.token,
      body: { decision: 'approved' },
    });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, 'validation_failed');

    // Archived Yard: deciding is a write and is refused; the request stays pending.
    const parked = await app.api('POST', `/api/v1/yards/${s.yard.id}/archive`, { token: s.owner.token, body: {} });
    assert.equal(parked.status, 200, JSON.stringify(parked.body));
    const eventsBefore = await yardEvents(s.owner.token, s.yard.id);
    const archived = await decide(s.supervisor.token, pendingReq.body.request.id, { decision: 'approved' });
    assert.equal(archived.status, 422, JSON.stringify(archived.body));
    assert.equal(archived.body.error.code, 'yard_archived');
    assert.equal(archived.body.error.message, 'This yard is archived and read-only. Restore the yard first.');
    const eventsAfter = await yardEvents(s.owner.token, s.yard.id);
    assert.equal(eventsAfter.length, eventsBefore.length);
    const list = await app.api('GET', `/api/v1/yards/${s.yard.id}/allocation-requests?status=pending`, {
      token: s.reviewer.token,
    });
    assert.equal(list.status, 200);
    assert.equal(list.body.requests.length, 1);
    assert.equal(list.body.requests[0].status, 'pending');
  });

  // ----- Permissions, tenancy, archive ---------------------------------------------

  test('permissions: reviewer+ reads, supervisor+ writes budgets, builder+ requests; anonymous, outsider, unknown Yard and archived Yard are refused as specified', async () => {
    const s = await makeScene();

    // Anonymous: 401 on every allocation route.
    for (const [method, path] of [
      ['GET', `/api/v1/yards/${s.yard.id}/allocations`],
      ['PUT', `/api/v1/yards/${s.yard.id}/allocations`],
      ['DELETE', `/api/v1/yards/${s.yard.id}/allocations/${MISSING}`],
      ['GET', `/api/v1/yards/${s.yard.id}/allocation-requests`],
      ['POST', `/api/v1/yards/${s.yard.id}/allocation-requests`],
      ['POST', `/api/v1/allocation-requests/${MISSING}/decide`],
    ] as const) {
      const res = await app.api(method, path, { body: method === 'GET' || method === 'DELETE' ? undefined : {} });
      assert.equal(res.status, 401, `${method} ${path}`);
      assert.equal(res.body.error.code, 'unauthenticated');
    }

    // Outsider: 403 on every route.
    const outsiderState = await getState(s.outsider.token, s.yard.id);
    assert.equal(outsiderState.status, 403);
    assert.equal(outsiderState.body.error.message, 'You are not a member of this organization.');
    const outsiderBudget = await setBudget(s.outsider.token, s.yard.id, { scope: 'yard', limitTokens: 100 });
    assert.equal(outsiderBudget.status, 403);
    const outsiderReq = await requestCapacity(s.outsider.token, s.yard.id, {
      scope: 'yard',
      requestedTokens: 100,
      reason: 'Not a member.',
    });
    assert.equal(outsiderReq.status, 403);

    // Reviewer reads state and requests, cannot write budgets or create requests.
    assert.equal((await getState(s.reviewer.token, s.yard.id)).status, 200);
    const reviewerBudget = await setBudget(s.reviewer.token, s.yard.id, { scope: 'yard', limitTokens: 100 });
    assert.equal(reviewerBudget.status, 403);
    assert.equal(reviewerBudget.body.error.message, 'This action requires the supervisor role or higher.');
    const reviewerReq = await requestCapacity(s.reviewer.token, s.yard.id, {
      scope: 'yard',
      requestedTokens: 100,
      reason: 'Reviewers cannot request.',
    });
    assert.equal(reviewerReq.status, 403);
    assert.equal(reviewerReq.body.error.message, 'This action requires the builder role or higher.');

    // Builder reads state and requests, cannot write budgets.
    assert.equal((await getState(s.builder.token, s.yard.id)).status, 200);
    const builderBudget = await setBudget(s.builder.token, s.yard.id, { scope: 'yard', limitTokens: 100 });
    assert.equal(builderBudget.status, 403);
    assert.equal(builderBudget.body.error.message, 'This action requires the supervisor role or higher.');

    // A budget made by a supervisor: builder cannot remove it either.
    const budget = await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 100 });
    assert.equal(budget.status, 201);
    const builderDelete = await app.api('DELETE', `/api/v1/yards/${s.yard.id}/allocations/${budget.body.allocation.id}`, {
      token: s.builder.token,
    });
    assert.equal(builderDelete.status, 403);
    assert.equal(builderDelete.body.error.message, 'This action requires the supervisor role or higher.');
    const reviewerDelete = await app.api('DELETE', `/api/v1/yards/${s.yard.id}/allocations/${budget.body.allocation.id}`, {
      token: s.reviewer.token,
    });
    assert.equal(reviewerDelete.status, 403);

    // Unknown and malformed Yard / allocation ids.
    const unknownState = await getState(s.owner.token, MISSING);
    assert.equal(unknownState.status, 404);
    assert.equal(unknownState.body.error.message, 'Yard not found.');
    const unknownBudget = await setBudget(s.owner.token, MISSING, { scope: 'yard', limitTokens: 100 });
    assert.equal(unknownBudget.status, 404);
    const malformedYard = await getState(s.owner.token, 'not-a-uuid');
    assert.equal(malformedYard.status, 400);
    assert.equal(malformedYard.body.error.code, 'validation_failed');

    // Archived Yard: every write is 422 yard_archived, reads still work.
    const parked = await app.api('POST', `/api/v1/yards/${s.yard.id}/archive`, { token: s.owner.token, body: {} });
    assert.equal(parked.status, 200, JSON.stringify(parked.body));
    const eventsBefore = await yardEvents(s.owner.token, s.yard.id);

    const archivedPut = await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 999 });
    assert.equal(archivedPut.status, 422);
    assert.equal(archivedPut.body.error.code, 'yard_archived');
    const archivedDelete = await app.api('DELETE', `/api/v1/yards/${s.yard.id}/allocations/${budget.body.allocation.id}`, {
      token: s.supervisor.token,
    });
    assert.equal(archivedDelete.status, 422);
    assert.equal(archivedDelete.body.error.code, 'yard_archived');
    const archivedReq = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'yard',
      requestedTokens: 500,
      reason: 'Archived.',
    });
    assert.equal(archivedReq.status, 422);
    assert.equal(archivedReq.body.error.code, 'yard_archived');
    assert.equal(archivedReq.body.error.message, 'This yard is archived and read-only. Restore the yard first.');

    const eventsAfter = await yardEvents(s.owner.token, s.yard.id);
    assert.equal(eventsAfter.length, eventsBefore.length, 'refused writes record nothing');

    const stateAfter = await getState(s.reviewer.token, s.yard.id);
    assert.equal(stateAfter.status, 200);
    assert.equal(stateAfter.body.allocations.length, 1);
    assert.equal(stateAfter.body.allocations[0].limitTokens, 100);
    const listAfter = await app.api('GET', `/api/v1/yards/${s.yard.id}/allocation-requests`, { token: s.reviewer.token });
    assert.equal(listAfter.status, 200);
    assert.equal(listAfter.body.requests.length, 0);
  });

  test('tenancy: allocations and requests belong to one Yard and one organization', async () => {
    const a = await makeScene();
    await setBudget(a.supervisor.token, a.yard.id, { scope: 'yard', limitTokens: 10_000 });
    const req = await requestCapacity(a.builder.token, a.yard.id, {
      scope: 'yard',
      requestedTokens: 20_000,
      reason: 'Org A request.',
    });

    // Org B's owner, even with a Yard of their own, sees nothing of org A.
    const ownerB = await app.register('owner-b');
    const orgB = await app.createOrg(ownerB.token);
    const yardB = await app.createYard(ownerB.token, orgB.id, 'Other Harbor');

    const stateB = await getState(ownerB.token, a.yard.id);
    assert.equal(stateB.status, 403);
    for (const call of [
      () => setBudget(ownerB.token, a.yard.id, { scope: 'yard', limitTokens: 999_999 }),
      () => requestCapacity(ownerB.token, a.yard.id, { scope: 'yard', requestedTokens: 999, reason: 'Cross-org.' }),
      () => decide(ownerB.token, req.body.request.id, { decision: 'approved' }),
    ]) {
      const res = await call();
      assert.equal(res.status, 403);
      assert.equal(res.body.error.code, 'forbidden');
    }

    // Org B's Yard state is independent and empty.
    const stateOwn = await getState(ownerB.token, yardB.id);
    assert.equal(stateOwn.status, 200);
    assert.equal(stateOwn.body.allocations.length, 0);
    assert.equal(stateOwn.body.usage.tokens, 0);
    const requestsOwn = await app.api('GET', `/api/v1/yards/${yardB.id}/allocation-requests`, { token: ownerB.token });
    assert.equal(requestsOwn.status, 200);
    assert.equal(requestsOwn.body.requests.length, 0);

    // Org A's budget is intact.
    const stateA = await getState(a.owner.token, a.yard.id);
    assert.equal(stateA.body.allocations[0].limitTokens, 10_000);
  });

  // ----- Foundry enforcement ----------------------------------------------------

  test('enforcement: a Yard limit that is used up refuses a run with 422 allocation_exceeded and leaves no run, approval or event behind', async () => {
    const s = await makeScene();
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 1000 });
    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 600, tokensOut: 400 });

    const runsBefore = await count('SELECT count(*)::int AS n FROM agent_runs WHERE yard_id = $1', [s.yard.id]);
    const approvalsBefore = await count('SELECT count(*)::int AS n FROM approvals WHERE yard_id = $1', [s.yard.id]);
    const eventsBefore = await yardEvents(s.owner.token, s.yard.id);

    const refused = await runDraft(s.builder.token, s.yard.id);
    assert.equal(refused.status, 422, JSON.stringify(refused.body));
    assert.equal(refused.body.error.code, 'allocation_exceeded');
    assert.equal(
      refused.body.error.message,
      "This yard's monthly token allocation is used up (1000 of 1000 tokens). Ask a supervisor for more capacity."
    );
    assert.deepEqual(refused.body.error.details, { scope: 'yard', limitTokens: 1000, usedTokens: 1000 });

    assert.equal(await count('SELECT count(*)::int AS n FROM agent_runs WHERE yard_id = $1', [s.yard.id]), runsBefore);
    assert.equal(await count('SELECT count(*)::int AS n FROM approvals WHERE yard_id = $1', [s.yard.id]), approvalsBefore);
    const eventsAfter = await yardEvents(s.owner.token, s.yard.id);
    assert.equal(eventsAfter.length, eventsBefore.length, 'a refused run is not recorded in the Logbook');

    const runsList = await app.api('GET', `/api/v1/yards/${s.yard.id}/agent-runs`, { token: s.owner.token });
    assert.equal(runsList.body.runs.length, 1, 'only the seeded usage run exists');
  });

  test('enforcement: a run is admitted while usage is below the limit, and a successful stub run is recorded normally', async () => {
    const s = await makeScene();
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 1001 });
    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 600, tokensOut: 400 });

    const admitted = await runDraft(s.builder.token, s.yard.id, { prompt: 'Under the limit' });
    assert.equal(admitted.status, 202, JSON.stringify(admitted.body));
    const finished = await waitForRun(app, s.builder.token, admitted.body.run.id);
    assert.equal(finished.body.run.status, 'succeeded');
    assert.equal(finished.body.approval.status, 'pending');
    assert.equal(await count('SELECT count(*)::int AS n FROM agent_runs WHERE yard_id = $1', [s.yard.id]), 2);

    // Raising the budget by a PUT re-opens the path after the stub pushed nothing... but a zero limit does not.
    const frozen = await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 0 });
    assert.equal(frozen.status, 200);
    const refused = await runDraft(s.builder.token, s.yard.id);
    assert.equal(refused.status, 422);
    assert.equal(refused.body.error.code, 'allocation_exceeded');
  });

  test('enforcement: a zero limit admits nothing (0 of 0 tokens counts as used up)', async () => {
    const s = await makeScene();
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 0 });
    const refused = await runDraft(s.builder.token, s.yard.id);
    assert.equal(refused.status, 422, JSON.stringify(refused.body));
    assert.equal(refused.body.error.code, 'allocation_exceeded');
    assert.equal(
      refused.body.error.message,
      "This yard's monthly token allocation is used up (0 of 0 tokens). Ask a supervisor for more capacity."
    );
    assert.deepEqual(refused.body.error.details, { scope: 'yard', limitTokens: 0, usedTokens: 0 });
    assert.equal(await count('SELECT count(*)::int AS n FROM agent_runs WHERE yard_id = $1', [s.yard.id]), 0);

    // Removing the budget admits runs again.
    const state = await getState(s.supervisor.token, s.yard.id);
    const removed = await app.api('DELETE', `/api/v1/yards/${s.yard.id}/allocations/${state.body.allocations[0].id}`, {
      token: s.supervisor.token,
    });
    assert.equal(removed.status, 200);
    const admitted = await runDraft(s.builder.token, s.yard.id);
    assert.equal(admitted.status, 202, JSON.stringify(admitted.body));
  });

  test('enforcement: a member limit blocks only that member', async () => {
    const s = await makeScene();
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'member', userId: s.builder.userId, limitTokens: 100 });
    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 60, tokensOut: 40 });

    const refused = await runDraft(s.builder.token, s.yard.id);
    assert.equal(refused.status, 422, JSON.stringify(refused.body));
    assert.equal(refused.body.error.code, 'allocation_exceeded');
    assert.equal(
      refused.body.error.message,
      'Your monthly token allocation in this yard is used up (100 of 100 tokens). Ask a supervisor for more capacity.'
    );
    assert.deepEqual(refused.body.error.details, {
      scope: 'member',
      limitTokens: 100,
      usedTokens: 100,
      userId: s.builder.userId,
    });

    // Another builder without a member budget, and the supervisor, are unaffected.
    assert.equal((await runDraft(s.builder2.token, s.yard.id)).status, 202);
    assert.equal((await runDraft(s.supervisor.token, s.yard.id)).status, 202);
    assert.equal((await runDraft(s.owner.token, s.yard.id)).status, 202);

    const runs = await app.api('GET', `/api/v1/yards/${s.yard.id}/agent-runs`, { token: s.owner.token });
    assert.equal(runs.body.runs.length, 4, '1 seeded + 3 admitted; the refused run left no row');
  });

  test('enforcement: an agent limit blocks only that agent — the default agent still runs', async () => {
    const s = await makeScene();
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'agent', agentSlug: 'spec-writer', limitTokens: 50 });
    await seedRun({ yardId: s.yard.id, userId: s.builder2.userId, agentSlug: 'spec-writer', tokensIn: 30, tokensOut: 20 });

    const refused = await runDraft(s.builder.token, s.yard.id, { agentSlug: 'spec-writer' });
    assert.equal(refused.status, 422, JSON.stringify(refused.body));
    assert.equal(refused.body.error.code, 'allocation_exceeded');
    assert.equal(
      refused.body.error.message,
      'The monthly token allocation for agent "Spec Writer" is used up (50 of 50 tokens). A supervisor can raise it.'
    );
    assert.deepEqual(refused.body.error.details, { scope: 'agent', limitTokens: 50, usedTokens: 50, agentSlug: 'spec-writer' });

    // The default draft agent (solution-architect) has no agent budget → still admitted.
    const admitted = await runDraft(s.builder.token, s.yard.id);
    assert.equal(admitted.status, 202, JSON.stringify(admitted.body));
    assert.equal(admitted.body.run.agentSlug, 'solution-architect');

    // And raising the spec-writer budget re-admits it.
    const raised = await setBudget(s.supervisor.token, s.yard.id, { scope: 'agent', agentSlug: 'spec-writer', limitTokens: 51 });
    assert.equal(raised.status, 200);
    const afterRaise = await runDraft(s.builder.token, s.yard.id, { agentSlug: 'spec-writer' });
    assert.equal(afterRaise.status, 202, JSON.stringify(afterRaise.body));
  });

  test('enforcement: precedence is Yard → member → agent', async () => {
    const s = await makeScene();
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 10 });
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'member', userId: s.builder.userId, limitTokens: 10 });
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'agent', agentSlug: 'solution-architect', limitTokens: 10 });
    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 10, tokensOut: 0 });

    const yardFirst = await runDraft(s.builder.token, s.yard.id);
    assert.equal(yardFirst.status, 422);
    assert.equal(yardFirst.body.error.details.scope, 'yard');

    await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 11 });
    const memberNext = await runDraft(s.builder.token, s.yard.id);
    assert.equal(memberNext.status, 422);
    assert.equal(memberNext.body.error.details.scope, 'member');

    await setBudget(s.supervisor.token, s.yard.id, { scope: 'member', userId: s.builder.userId, limitTokens: 11 });
    const agentLast = await runDraft(s.builder.token, s.yard.id);
    assert.equal(agentLast.status, 422);
    assert.equal(agentLast.body.error.details.scope, 'agent');

    await setBudget(s.supervisor.token, s.yard.id, { scope: 'agent', agentSlug: 'solution-architect', limitTokens: 11 });
    const admitted = await runDraft(s.builder.token, s.yard.id);
    assert.equal(admitted.status, 202, JSON.stringify(admitted.body));
  });

  test('enforcement: prior-month usage and failed runs do not count toward the limit', async () => {
    const s = await makeScene();
    const priorMonth = new Date(currentPeriod().start.getTime() - 60_000);
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'yard', limitTokens: 100 });
    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 500, tokensOut: 500, createdAt: priorMonth });
    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 500, tokensOut: 500, status: 'failed' });

    const state = await getState(s.owner.token, s.yard.id);
    assert.equal(state.body.usage.tokens, 0, 'neither a prior-month run nor a failed run counts');
    const admitted = await runDraft(s.builder.token, s.yard.id);
    assert.equal(admitted.status, 202, JSON.stringify(admitted.body));
  });

  test('enforcement: an approved request immediately lifts the refusal it was made for', async () => {
    const s = await makeScene();
    await setBudget(s.supervisor.token, s.yard.id, { scope: 'member', userId: s.builder.userId, limitTokens: 100 });
    await seedRun({ yardId: s.yard.id, userId: s.builder.userId, tokensIn: 100, tokensOut: 0 });
    assert.equal((await runDraft(s.builder.token, s.yard.id)).status, 422);

    const asked = await requestCapacity(s.builder.token, s.yard.id, {
      scope: 'member',
      userId: s.builder.userId,
      requestedTokens: 500,
      reason: 'Blocked on a draft.',
    });
    const approved = await decide(s.supervisor.token, asked.body.request.id, { decision: 'approved' });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.allocation.limitTokens, 500);
    assert.equal(approved.body.allocation.usedTokens, 100);

    const admitted = await runDraft(s.builder.token, s.yard.id);
    assert.equal(admitted.status, 202, JSON.stringify(admitted.body));
  });
});
