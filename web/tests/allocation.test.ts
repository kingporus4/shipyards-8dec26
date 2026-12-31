import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AllocationView, type AllocationViewProps } from '../src/features/yard/AllocationTab.tsx';
import { api, ApiError } from '../src/lib/api.ts';
import { describeEvent, errorTitle } from '../src/lib/describe.ts';
import type {
  Agent,
  Allocation,
  AllocationPeriod,
  AllocationRequest,
  AllocationUsage,
  LogbookEvent,
  Member,
  OrgRole,
} from '../src/lib/types.ts';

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

function buttonTag(html: string, label: string): string {
  const idx = html.indexOf(`>${label}</button>`);
  assert.ok(idx >= 0, `button "${label}" not found`);
  return html.slice(html.lastIndexOf('<button', idx), idx + 1);
}

// ----- Fixtures --------------------------------------------------------------

const members: Member[] = [
  { userId: 'user-builder', email: 'ada@example.com', name: 'Ada Builder', role: 'builder', joinedAt: '2026-12-20T09:00:00.000Z' },
  { userId: 'user-sup', email: 'sam@example.com', name: 'Sam Supervisor', role: 'supervisor', joinedAt: '2026-12-20T09:00:00.000Z' },
  { userId: 'user-owner', email: 'ola@example.com', name: 'Ola Owner', role: 'owner', joinedAt: '2026-12-20T09:00:00.000Z' },
];

const agents: Agent[] = [
  { slug: 'solution-architect', name: 'Solution Architect', kind: 'founder', capabilities: [], defaultMode: 'draft-deliverable', enabled: true, version: '1.0.0', tools: ['read:yard', 'read:deliverables'], source: 'builtin', reviewStatus: 'approved' },
  { slug: 'spec-writer', name: 'Spec Writer', kind: 'builder', capabilities: [], defaultMode: 'draft-deliverable', enabled: true, version: '1.0.0', tools: ['read:yard', 'read:deliverables'], source: 'builtin', reviewStatus: 'approved' },
];

const period: AllocationPeriod = { start: '2026-12-01T00:00:00.000Z', end: '2027-01-01T00:00:00.000Z' };

const usage: AllocationUsage = {
  tokensIn: 750,
  tokensOut: 250,
  tokens: 1000,
  runs: 3,
  byMember: [
    { userId: 'user-builder', name: 'Ada Builder', tokensIn: 700, tokensOut: 200, tokens: 900, runs: 2 },
    { userId: 'user-sup', name: 'Sam Supervisor', tokensIn: 50, tokensOut: 50, tokens: 100, runs: 1 },
  ],
  byAgent: [
    { agentSlug: 'solution-architect', agentName: 'Solution Architect', tokensIn: 740, tokensOut: 240, tokens: 980, runs: 2 },
    { agentSlug: 'spec-writer', agentName: 'Spec Writer', tokensIn: 10, tokensOut: 10, tokens: 20, runs: 1 },
  ],
};

const yardBudget: Allocation = {
  id: 'al-yard',
  yardId: 'yard-1',
  scope: 'yard',
  userId: null,
  userName: null,
  agentSlug: null,
  agentName: null,
  limitTokens: 2000,
  usedTokens: 1000,
  remainingTokens: 1000,
  setBy: 'user-sup',
  setByName: 'Sam Supervisor',
  createdAt: '2026-12-21T09:00:00.000Z',
  updatedAt: '2026-12-21T09:00:00.000Z',
};

const memberBudget: Allocation = {
  id: 'al-member',
  yardId: 'yard-1',
  scope: 'member',
  userId: 'user-builder',
  userName: 'Ada Builder',
  agentSlug: null,
  agentName: null,
  limitTokens: 1000,
  usedTokens: 1000,
  remainingTokens: 0,
  setBy: 'user-sup',
  setByName: 'Sam Supervisor',
  createdAt: '2026-12-21T09:05:00.000Z',
  updatedAt: '2026-12-22T09:05:00.000Z',
};

const agentBudget: Allocation = {
  id: 'al-agent',
  yardId: 'yard-1',
  scope: 'agent',
  userId: null,
  userName: null,
  agentSlug: 'spec-writer',
  agentName: 'Spec Writer',
  limitTokens: 0,
  usedTokens: 0,
  remainingTokens: 0,
  setBy: 'user-sup',
  setByName: 'Sam Supervisor',
  createdAt: '2026-12-21T09:10:00.000Z',
  updatedAt: '2026-12-21T09:10:00.000Z',
};

const pendingRequest: AllocationRequest = {
  id: 'req-1',
  yardId: 'yard-1',
  scope: 'member',
  userId: 'user-builder',
  userName: 'Ada Builder',
  agentSlug: null,
  agentName: null,
  requestedTokens: 12000,
  currentLimitTokens: 1000,
  reason: 'Two deliverables need drafting this week.',
  status: 'pending',
  requestedBy: 'user-builder',
  requestedByName: 'Ada Builder',
  decidedBy: null,
  decidedByName: null,
  decisionNote: null,
  decidedAt: null,
  createdAt: '2026-12-27T09:00:00.000Z',
};

const approvedRequest: AllocationRequest = {
  ...pendingRequest,
  id: 'req-0',
  scope: 'yard',
  userId: null,
  userName: null,
  requestedTokens: 4000,
  currentLimitTokens: 2000,
  reason: 'Launch week drafting.',
  status: 'approved',
  requestedBy: 'user-sup',
  requestedByName: 'Sam Supervisor',
  decidedBy: 'user-owner',
  decidedByName: 'Ola Owner',
  decisionNote: 'Approved for launch week',
  decidedAt: '2026-12-26T12:00:00.000Z',
  createdAt: '2026-12-26T09:00:00.000Z',
};

function viewProps(overrides: Partial<AllocationViewProps> = {}): AllocationViewProps {
  return {
    role: 'supervisor',
    yardArchived: false,
    currentUserId: 'user-sup',
    members,
    agents,
    period,
    usage,
    allocations: [yardBudget, memberBudget, agentBudget],
    requests: [],
    loading: false,
    error: null,
    onRetry: () => {},
    onSaveBudget: async () => true,
    onRemoveBudget: async () => true,
    onRequestCapacity: async () => true,
    onDecideRequest: async () => true,
    ...overrides,
  };
}

function render(overrides: Partial<AllocationViewProps> = {}): string {
  return renderToStaticMarkup(createElement(AllocationView, viewProps(overrides)));
}

function articleWith(html: string, needle: string): string {
  const cards = html
    .split('<article')
    .slice(1)
    .map((part) => part.slice(0, part.indexOf('</article>')));
  const card = cards.find((c) => c.includes(needle));
  assert.ok(card, `article containing ${needle} not found`);
  return card;
}

function event(verb: string, payload: Record<string, unknown>): LogbookEvent {
  return {
    id: 1,
    orgId: 'org-1',
    yardId: 'yard-1',
    actorUserId: 'user-sup',
    actorAgentSlug: null,
    verb,
    subjectType: verb.startsWith('allocation.request') || verb === 'allocation.requested' ? 'allocation_request' : 'allocation',
    subjectId: 'sub-1',
    payload,
    createdAt: '2026-12-27T09:00:00.000Z',
  };
}

// ----- describe helpers ------------------------------------------------------

describe('allocation errors and events in describe.ts', () => {
  it('titles the allocation error codes', () => {
    assert.equal(errorTitle({ status: 422, code: 'allocation_exceeded' }), 'Allocation used up');
    assert.equal(errorTitle({ status: 422, code: 'allocation_target_invalid' }), 'Allocation target not valid');
    assert.equal(errorTitle({ status: 409, code: 'allocation_request_pending' }), 'Capacity request already pending');
  });

  it('describes allocation.budget_set for a new and an updated limit', () => {
    const first = describeEvent(event('allocation.budget_set', { scope: 'yard', limitTokens: 500000, previousLimitTokens: null }));
    assert.equal(first.title, 'Allocation set');
    assert.equal(first.detail, 'Whole yard · 500,000 tokens/month · first limit');
    assert.equal(first.tone, 'neutral');

    const updated = describeEvent(
      event('allocation.budget_set', {
        scope: 'member',
        userId: 'user-builder',
        userName: 'Ada Builder',
        limitTokens: 1000,
        previousLimitTokens: 500,
      })
    );
    assert.equal(updated.title, 'Allocation set');
    assert.equal(updated.detail, 'Ada Builder · 1,000 tokens/month · was 500');
  });

  it('describes allocation.budget_removed with the previous limit', () => {
    const d = describeEvent(
      event('allocation.budget_removed', {
        scope: 'agent',
        agentSlug: 'spec-writer',
        agentName: 'Spec Writer',
        previousLimitTokens: 2500,
      })
    );
    assert.equal(d.title, 'Allocation removed');
    assert.equal(d.detail, 'Spec Writer · was 2,500 tokens/month');
    assert.equal(d.tone, 'warn');
  });

  it('describes capacity requests, approvals and declines', () => {
    const requested = describeEvent(
      event('allocation.requested', {
        scope: 'member',
        userId: 'user-builder',
        userName: 'Ada Builder',
        requestedTokens: 12000,
        reason: 'Two deliverables need drafting this week.',
      })
    );
    assert.equal(requested.title, 'Capacity requested');
    assert.equal(requested.detail, 'Ada Builder · 12,000 tokens/month · “Two deliverables need drafting this week.”');
    assert.equal(requested.tone, 'warn');

    const longReason = 'x'.repeat(120);
    const capped = describeEvent(
      event('allocation.requested', { scope: 'yard', requestedTokens: 10, reason: longReason })
    );
    assert.ok(capped.detail.includes('…'), 'long reasons are truncated');
    assert.ok(capped.detail.length < 160);

    const approved = describeEvent(
      event('allocation.request_approved', {
        scope: 'yard',
        limitTokens: 2000,
        previousLimitTokens: 500,
        allocationId: 'al-yard',
      })
    );
    assert.equal(approved.title, 'Capacity approved');
    assert.equal(approved.detail, 'Whole yard · now 2,000 tokens/month · was 500');
    assert.equal(approved.tone, 'ok');

    const fresh = describeEvent(
      event('allocation.request_approved', { scope: 'yard', limitTokens: 2000, previousLimitTokens: null, allocationId: 'al-yard' })
    );
    assert.equal(fresh.detail, 'Whole yard · now 2,000 tokens/month · new budget');

    const rejected = describeEvent(
      event('allocation.request_rejected', {
        scope: 'agent',
        agentSlug: 'spec-writer',
        agentName: 'Spec Writer',
        requestedTokens: 9000,
        note: 'Use the monthly budget first',
      })
    );
    assert.equal(rejected.title, 'Capacity request declined');
    assert.equal(rejected.detail, 'Spec Writer · asked for 9,000 tokens/month · Note: Use the monthly budget first');
    assert.equal(rejected.tone, 'warn');
  });

  it('falls back to neutral target labels when names are missing from a payload', () => {
    const d = describeEvent(event('allocation.budget_removed', { scope: 'member', userId: 'u-1', previousLimitTokens: 5 }));
    assert.equal(d.detail, 'A member · was 5 tokens/month');
    const agent = describeEvent(event('allocation.budget_removed', { scope: 'agent', agentSlug: 'ghost', previousLimitTokens: 5 }));
    assert.equal(agent.detail, 'ghost · was 5 tokens/month');
  });
});

// ----- AllocationView (SSR) --------------------------------------------------

describe('AllocationView (SSR)', () => {
  it('shows a skeleton on first load and an error state with retry when the fetch fails', () => {
    const loading = render({ period: null, usage: null, allocations: [], loading: true });
    assert.doesNotMatch(loading, /Usage this month/);
    assert.match(loading, /animate-pulse/);

    const failed = render({
      period: null,
      usage: null,
      allocations: [],
      error: new ApiError(503, 'unavailable', 'The service is restarting.'),
    });
    assert.match(failed, /role="alert"/);
    assert.match(failed, /Try again/);
    assert.match(failed, /The service is restarting\./);
    assert.doesNotMatch(failed, /Usage this month/);
  });

  it('explains allocation as resource governance and shows the month and empty state', () => {
    const html = render({ usage: null, allocations: [], requests: [], currentUserId: 'user-builder', role: 'builder' });
    assert.match(html, /Resource governance, not a score\./);
    assert.match(html, /never a measure of work quality/);
    assert.match(html, /December 2026/);
    assert.match(html, /No limits are set\./);
    assert.match(html, /No capacity requests yet\./);
    assert.match(html, /No succeeded runs this month\./);
    assert.match(html, /0 budgets/);
    assert.doesNotMatch(html, /role="dialog"/);
  });

  it('renders usage totals and breakdowns in the given order, never sorted by usage', () => {
    const html = render({ allocations: [] });
    assert.match(html, /aria-label="Usage this month"/);
    // Tokens 1,000 · Runs 3 · Input 750 · Output 250
    assert.match(html, /1,000/);
    assert.match(html, />Tokens</);
    assert.match(html, />Runs</);
    assert.match(html, />Input</);
    assert.match(html, />Output</);
    const adaRow = html.indexOf('Ada Builder');
    const samRow = html.indexOf('Sam Supervisor');
    assert.ok(adaRow >= 0 && samRow > adaRow, 'members keep the by-name order given by the server');
    assert.match(html, /900 tokens · 2 runs/);
    assert.match(html, /100 tokens · 1 run</);
    assert.match(html, /Solution Architect/);
    assert.match(html, /Spec Writer/);
    assert.match(html, /980 tokens · 2 runs/);
    // Breakdowns live under their headings.
    const memberHeading = html.indexOf('By member');
    const agentHeading = html.indexOf('By agent');
    assert.ok(memberHeading >= 0 && agentHeading > memberHeading);
    assert.ok(adaRow > memberHeading && adaRow < agentHeading, 'member rows sit under By member');
  });

  it('renders budgets with used-of-limit, progress, exhausted state and zero-limit wording', () => {
    const html = render();
    assert.match(html, /aria-label="Budgets"/);
    assert.equal(html.match(/role="progressbar"/g)?.length, 3);
    // Yard: 1,000 of 2,000 → 50%, 1,000 left
    const yardCard = articleWith(html, '>Whole yard<');
    assert.match(yardCard, /1,000<\/span>/);
    assert.match(yardCard, /of 2,000 tokens used this month/);
    assert.match(yardCard, /1,000 left/);
    assert.match(yardCard, /aria-valuenow="50"/);
    assert.match(yardCard, /Set by Sam Supervisor/);
    assert.doesNotMatch(yardCard, /Used up/);
    // Member: used up, 100%, no remaining
    const memberCard = articleWith(html, '>Member<\/span>');
    assert.match(memberCard, /Used up/);
    assert.match(memberCard, /aria-valuenow="100"/);
    assert.match(memberCard, /0 left/);
    assert.match(memberCard, />Edit<\/button>/);
    assert.match(memberCard, />Remove<\/button>/);
    assert.match(memberCard, />Request more<\/button>/);
    // Agent: limit 0 admits nothing
    const agentCard = articleWith(html, '>Agent<\/span>');
    assert.match(agentCard, /Used up/);
    assert.match(agentCard, /no new runs/);
    assert.match(agentCard, /aria-valuenow="0"/);
    assert.equal(html.match(/>Used up</g)?.length, 2, 'only exhausted budgets carry the chip');
    assert.match(html, /A limit of 0 admits no new runs\./);
    assert.match(html, /Checked in order: whole yard, then member, then agent\./);
  });

  it('shows overshoot honestly when usage went past the limit', () => {
    const over: Allocation = { ...yardBudget, usedTokens: 2400, remainingTokens: 0 };
    const html = render({ allocations: [over], usage });
    assert.match(html, /2,400<\/span>/);
    assert.match(html, /over limit — no new runs until it is raised/);
    assert.match(html, /aria-valuenow="100"/);
    assert.match(html, /Used up/);
  });

  it('offers action buttons by role, with lock titles for builders, reviewers and archived yards', () => {
    // Supervisor: set + request enabled, edit/remove/request-more present.
    const sup = render({ role: 'supervisor', currentUserId: 'user-sup' });
    assert.doesNotMatch(buttonTag(sup, 'Set allocation'), /disabled=""/);
    assert.doesNotMatch(buttonTag(sup, 'Request capacity'), /disabled=""/);
    assert.match(sup, />Edit<\/button>/);
    assert.match(sup, />Request more<\/button>/);

    // Builder: cannot set or edit, can request more on an exhausted budget.
    const builder = render({ role: 'builder', currentUserId: 'user-builder' });
    const setBtn = buttonTag(builder, 'Set allocation');
    assert.match(setBtn, /disabled=""/);
    assert.match(setBtn, /title="Requires the supervisor role or above"/);
    const reqBtn = buttonTag(builder, 'Request capacity');
    assert.doesNotMatch(reqBtn, /disabled=""/);
    const moreBtn = buttonTag(builder, 'Request more');
    assert.doesNotMatch(moreBtn, /disabled=""/);
    assert.doesNotMatch(builder, />Edit</);
    assert.doesNotMatch(builder, />Remove</);

    // Reviewer: read-only everywhere.
    const reviewer = render({ role: 'reviewer', currentUserId: 'user-owner' });
    assert.match(buttonTag(reviewer, 'Set allocation'), /disabled=""/);
    const reqRev = buttonTag(reviewer, 'Request capacity');
    assert.match(reqRev, /disabled=""/);
    assert.match(reqRev, /title="Requires the builder role or above"/);
    assert.match(buttonTag(reviewer, 'Request more'), /disabled=""/);
    assert.match(buttonTag(reviewer, 'Request more'), /title="Requires the builder role or above"/);

    // Archived yard: nobody can write, and the notice explains why.
    const archived = render({ role: 'owner', yardArchived: true, currentUserId: 'user-owner' });
    assert.match(archived, /This yard is archived and read-only\./);
    const archSet = buttonTag(archived, 'Set allocation');
    assert.match(archSet, /disabled=""/);
    assert.match(archSet, /title="Restore the yard to make changes"/);
    const archReq = buttonTag(archived, 'Request capacity');
    assert.match(archReq, /disabled=""/);
    assert.match(archReq, /title="Restore the yard to make changes"/);
    assert.doesNotMatch(archived, />Edit</);
    assert.doesNotMatch(archived, />Remove</);
  });

  it('shows pending requests with decide controls only for eligible deciders', () => {
    // Supervisor (not the requester) can decide.
    const sup = render({ role: 'supervisor', currentUserId: 'user-sup', requests: [pendingRequest] });
    assert.match(sup, /aria-label="Capacity requests"/);
    assert.match(sup, />Pending</);
    assert.match(sup, /Asked for <span[^>]*>12,000<\/span> tokens\/month/);
    assert.match(sup, /1,000 tokens\/month/);
    assert.match(sup, /Requested by <span[^>]*>Ada Builder<\/span>/);
    assert.match(sup, /Two deliverables need drafting this week\./);
    assert.doesNotMatch(buttonTag(sup, 'Approve budget'), /disabled=""/);
    assert.doesNotMatch(buttonTag(sup, 'Decline'), /disabled=""/);
    assert.match(sup, /Approving sets the new limit right away/);

    // Supervisor deciding their own request is blocked.
    const own = { ...pendingRequest, requestedBy: 'user-sup', requestedByName: 'Sam Supervisor' };
    const supSelf = render({ role: 'supervisor', currentUserId: 'user-sup', requests: [own] });
    assert.doesNotMatch(supSelf, />Approve budget</);
    assert.doesNotMatch(supSelf, />Decline</);
    assert.match(supSelf, /You asked for this capacity — an owner, admin or another supervisor has to decide it\./);

    // Owner may decide their own request.
    const ownerSelf = render({ role: 'owner', currentUserId: 'user-builder', requests: [pendingRequest] });
    assert.match(ownerSelf, />Approve budget</);

    // Builders and reviewers see the request but cannot decide.
    for (const role of ['builder', 'reviewer'] as OrgRole[]) {
      const html = render({ role, currentUserId: 'user-owner', requests: [pendingRequest] });
      assert.doesNotMatch(html, />Approve budget</, `${role} gets no approve button`);
      assert.doesNotMatch(html, />Decline</, `${role} gets no decline button`);
      assert.match(html, /Only supervisors, admins and owners can decide capacity requests\./);
    }
  });

  it('shows decided requests with who decided, when, and the note — and lists pending first', () => {
    const rejected: AllocationRequest = {
      ...pendingRequest,
      id: 'req-2',
      scope: 'agent',
      userId: null,
      userName: null,
      agentSlug: 'spec-writer',
      agentName: 'Spec Writer',
      currentLimitTokens: null,
      decisionNote: null,
      status: 'rejected',
      decidedBy: 'user-sup',
      decidedByName: 'Sam Supervisor',
      decidedAt: '2026-12-27T10:00:00.000Z',
    };
    const html = render({ requests: [approvedRequest, rejected, pendingRequest] });
    assert.match(html, />Approved</);
    assert.match(html, />Declined</);
    assert.match(html, /Approved by Ola Owner/);
    assert.match(html, /— “Approved for launch week”/);
    assert.match(html, /Declined by Sam Supervisor/);
    assert.match(html, /none set/);
    assert.doesNotMatch(html, /— “”/);

    const pendingIdx = html.indexOf('Ada Builder');
    const decidedLabelIdx = html.indexOf('>Decided</p>');
    assert.ok(pendingIdx >= 0 && decidedLabelIdx > pendingIdx, 'pending cards render before the decided group');

    // Decided cards never offer decide buttons, even to a supervisor.
    const decidedOnly = render({ role: 'supervisor', currentUserId: 'user-sup', requests: [approvedRequest, rejected] });
    assert.doesNotMatch(decidedOnly, />Approve budget</);
    assert.doesNotMatch(decidedOnly, />Decline</);
    assert.doesNotMatch(decidedOnly, />Decided</);
  });

  it('keeps loaded data on screen when a refresh error arrives', () => {
    const html = render({ error: new ApiError(0, 'network_error', 'Could not reach the ShipYards platform.') });
    assert.match(html, /Can’t reach the platform/);
    assert.match(html, /1,000<\/span>/);
    assert.match(html, /Try again/);
  });
});

// ----- API client ------------------------------------------------------------

function mockFetch(status: number, body: unknown) {
  const seen: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(input), init });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return seen;
}

describe('allocation api client (M2.6)', () => {
  it('reads allocation state without a CSRF header', async () => {
    setMockCookie('sy_csrf=csrf-123');
    const seen = mockFetch(200, { period, usage, allocations: [yardBudget] });
    const state = await api.getAllocationState('yard-1');
    assert.equal(seen[0]?.url, '/api/v1/yards/yard-1/allocations');
    assert.equal(seen[0]?.init?.method, 'GET');
    assert.equal((seen[0]?.init?.headers as Record<string, string>)['x-csrf-token'], undefined);
    assert.equal(state.period.start, period.start);
    assert.equal(state.allocations[0]?.limitTokens, 2000);
  });

  it('sets a budget with PUT and the CSRF header, for each scope shape', async () => {
    setMockCookie('sy_csrf=csrf-123');
    const seen = mockFetch(201, { allocation: yardBudget, created: true });
    const res = await api.setAllocation('yard-1', { scope: 'yard', limitTokens: 2000 });
    assert.equal(seen[0]?.url, '/api/v1/yards/yard-1/allocations');
    assert.equal(seen[0]?.init?.method, 'PUT');
    assert.equal(seen[0]?.init?.body, JSON.stringify({ scope: 'yard', limitTokens: 2000 }));
    assert.equal((seen[0]?.init?.headers as Record<string, string>)['x-csrf-token'], 'csrf-123');
    assert.equal(res.created, true);
    assert.equal(res.allocation.id, 'al-yard');

    await api.setAllocation('yard-1', { scope: 'member', userId: 'user-builder', limitTokens: 1000 });
    assert.equal(seen[1]?.init?.body, JSON.stringify({ scope: 'member', userId: 'user-builder', limitTokens: 1000 }));
    await api.setAllocation('yard-1', { scope: 'agent', agentSlug: 'spec-writer', limitTokens: 0 });
    assert.equal(seen[2]?.init?.body, JSON.stringify({ scope: 'agent', agentSlug: 'spec-writer', limitTokens: 0 }));
    assert.equal(seen[2]?.init?.method, 'PUT');
  });

  it('removes a budget with DELETE and the CSRF header', async () => {
    setMockCookie('sy_csrf=csrf-123');
    const seen = mockFetch(200, { removed: true });
    const res = await api.removeAllocation('yard-1', 'al-yard');
    assert.equal(seen[0]?.url, '/api/v1/yards/yard-1/allocations/al-yard');
    assert.equal(seen[0]?.init?.method, 'DELETE');
    assert.equal((seen[0]?.init?.headers as Record<string, string>)['x-csrf-token'], 'csrf-123');
    assert.equal(res.removed, true);
  });

  it('lists requests with optional status and limit, and no query when omitted', async () => {
    const seen = mockFetch(200, { requests: [pendingRequest] });
    const res = await api.listAllocationRequests('yard-1', { status: 'pending', limit: 100 });
    assert.equal(seen[0]?.url, '/api/v1/yards/yard-1/allocation-requests?status=pending&limit=100');
    assert.equal(seen[0]?.init?.method, 'GET');
    assert.equal(res.requests.length, 1);

    await api.listAllocationRequests('yard-1');
    assert.equal(seen[1]?.url, '/api/v1/yards/yard-1/allocation-requests');
  });

  it('creates a request and decides one, both with the CSRF header and JSON bodies', async () => {
    setMockCookie('sy_csrf=csrf-123');
    const seen = mockFetch(201, { request: pendingRequest });
    const created = await api.createAllocationRequest('yard-1', {
      scope: 'member',
      userId: 'user-builder',
      requestedTokens: 12000,
      reason: 'Two deliverables need drafting this week.',
    });
    assert.equal(seen[0]?.url, '/api/v1/yards/yard-1/allocation-requests');
    assert.equal(seen[0]?.init?.method, 'POST');
    assert.equal((seen[0]?.init?.headers as Record<string, string>)['x-csrf-token'], 'csrf-123');
    assert.deepEqual(JSON.parse(String(seen[0]?.init?.body)), {
      scope: 'member',
      userId: 'user-builder',
      requestedTokens: 12000,
      reason: 'Two deliverables need drafting this week.',
    });
    assert.equal(created.request.status, 'pending');

    mockFetch(200, { request: { ...pendingRequest, status: 'approved' }, allocation: memberBudget });
    const decided = await api.decideAllocationRequest('req-1', { decision: 'approved', note: 'Go ahead' });
    assert.equal(decided.request.status, 'approved');

    const seen2: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seen2.push({ url: String(input), init });
      return new Response(JSON.stringify({ request: { ...pendingRequest, status: 'rejected' }, allocation: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
    await api.decideAllocationRequest('req-1', { decision: 'rejected' });
    assert.equal(seen2[0]?.url, '/api/v1/allocation-requests/req-1/decide');
    assert.equal(seen2[0]?.init?.method, 'POST');
    assert.equal(seen2[0]?.init?.body, JSON.stringify({ decision: 'rejected' }));
    assert.equal((seen2[0]?.init?.headers as Record<string, string>)['x-csrf-token'], 'csrf-123');
  });

  it('surfaces a 422 allocation_exceeded refusal with its details', async () => {
    setMockCookie('sy_csrf=csrf-123');
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'allocation_exceeded',
            message: "This yard's monthly token allocation is used up (1000 of 1000 tokens). Ask a supervisor for more capacity.",
            details: { scope: 'yard', limitTokens: 1000, usedTokens: 1000 },
          },
        }),
        { status: 422, headers: { 'content-type': 'application/json', 'x-request-id': 'req-422' } }
      )) as typeof fetch;

    await assert.rejects(
      () => api.createAllocationRequest('yard-1', { scope: 'yard', requestedTokens: 5, reason: 'x' }),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 422);
        assert.equal(err.code, 'allocation_exceeded');
        assert.deepEqual(err.details, { scope: 'yard', limitTokens: 1000, usedTokens: 1000 });
        assert.equal(err.requestId, 'req-422');
        return true;
      }
    );
  });
});
