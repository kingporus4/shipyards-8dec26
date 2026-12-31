import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ApprovalsTab } from '../src/features/yard/ApprovalsTab.tsx';
import { DeliverableDetail } from '../src/features/yard/DeliverableDetail.tsx';
import { api } from '../src/lib/api.ts';
import { APPROVAL_KIND_LABEL, MODE_LABEL, describeEvent, errorTitle } from '../src/lib/describe.ts';
import { ToastProvider } from '../src/state/toast.tsx';
import type {
  Agent,
  Approval,
  Deliverable,
  LogbookEvent,
  Member,
  OrgRole,
  StatusTransitionProposal,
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

const members: Member[] = [
  { userId: 'user-owner', email: 'grace@test.local', name: 'Grace Owner', role: 'owner', joinedAt: '2026-12-20T09:00:00.000Z' },
  { userId: 'user-sup-a', email: 'sam@test.local', name: 'Sam Supervisor', role: 'supervisor', joinedAt: '2026-12-21T09:00:00.000Z' },
  { userId: 'user-sup-b', email: 'tessa@test.local', name: 'Tessa Decider', role: 'supervisor', joinedAt: '2026-12-22T09:00:00.000Z' },
  { userId: 'user-builder', email: 'ada@test.local', name: 'Ada Builder', role: 'builder', joinedAt: '2026-12-23T09:00:00.000Z' },
  { userId: 'user-reviewer', email: 'ray@test.local', name: 'Ray Reviewer', role: 'reviewer', joinedAt: '2026-12-24T09:00:00.000Z' },
];

const transitionProposal: StatusTransitionProposal = {
  from: 'scoped',
  to: 'executing',
  rationale: 'The contract is complete and the first stage can start.',
  deliverableTitle: 'Billing engine',
};

function transitionApproval(overrides: Partial<Approval> = {}): Approval {
  return {
    id: 'ap-transition',
    yardId: 'yard-1',
    agentRunId: 'run-transition',
    deliverableId: 'del-1',
    kind: 'status_transition',
    summary: 'Status transition: "Billing engine" scoped → executing',
    proposal: { ...transitionProposal },
    status: 'pending',
    requestedBy: 'user-builder',
    decidedBy: null,
    decisionNote: null,
    decidedAt: null,
    assignedTo: null,
    assignedBy: null,
    assignedAt: null,
    documentId: null,
    createdAt: '2026-12-30T09:00:00.000Z',
    ...overrides,
  };
}

function draftApproval(overrides: Partial<Approval> = {}): Approval {
  return {
    id: 'ap-draft',
    yardId: 'yard-1',
    agentRunId: 'run-draft',
    deliverableId: null,
    kind: 'deliverable_draft',
    summary: 'Draft deliverable: Draft: Search index',
    proposal: {
      title: 'Draft: Search index',
      contract: {
        domainConstraint: 'Index workspace documents only',
        architecturalBoundary: 'Search module only',
        definitionOfDone: 'All stages pass with a passing audit',
      },
      stages: [{ title: 'Indexer' }, { title: 'Query API' }],
    },
    status: 'pending',
    requestedBy: 'user-builder',
    decidedBy: null,
    decisionNote: null,
    decidedAt: null,
    assignedTo: null,
    assignedBy: null,
    assignedAt: null,
    documentId: null,
    createdAt: '2026-12-30T09:05:00.000Z',
    ...overrides,
  };
}

function renderTab(
  approvals: Approval[],
  opts: { role?: OrgRole; currentUserId?: string; yardLabels?: Record<string, string> } = {}
) {
  return renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(ApprovalsTab, {
        approvals,
        loading: false,
        error: null,
        onRetry: () => undefined,
        role: opts.role ?? 'supervisor',
        currentUserId: opts.currentUserId ?? 'user-sup-a',
        members,
        yardLabels: opts.yardLabels,
        onChanged: () => undefined,
      })
    )
  );
}

// ---------------------------------------------------------------------------
// API client
// ---------------------------------------------------------------------------

describe('approval gate depth — api client', () => {
  it('assigns and returns an approval to the pool with the CSRF header', async () => {
    setMockCookie('sy_csrf=csrf-assign');
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let next = 0;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      next += 1;
      return new Response(JSON.stringify({ approval: transitionApproval({ assignedTo: next === 1 ? 'user-sup-b' : null }) }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const assigned = await api.assignApproval('ap-transition', 'user-sup-b');
    assert.equal(assigned.approval.assignedTo, 'user-sup-b');
    const pooled = await api.assignApproval('ap-transition', null);
    assert.equal(pooled.approval.assignedTo, null);

    assert.equal(calls[0]!.url, '/api/v1/approvals/ap-transition/assign');
    assert.equal(calls[0]!.init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[0]!.init?.body)), { assigneeId: 'user-sup-b' });
    assert.equal((calls[0]!.init?.headers as Record<string, string>)['x-csrf-token'], 'csrf-assign');
    assert.deepEqual(JSON.parse(String(calls[1]!.init?.body)), { assigneeId: null });
  });

  it('reads the autonomy table and builds the assignedTo filter on the approvals list', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      const url = String(input);
      const body = url.endsWith('/autonomy')
        ? {
            taskClasses: [
              {
                mode: 'transition-deliverable',
                label: 'Propose a status transition',
                autonomy: 'approval_required',
                approvalKind: 'status_transition',
                produces: 'approval:status_transition',
                rationale: 'Moving a Deliverable waits for a human decision.',
              },
            ],
          }
        : { approvals: [] };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

    const autonomy = await api.listAutonomy();
    assert.equal(autonomy.taskClasses[0]!.approvalKind, 'status_transition');

    await api.listApprovals('org-1', { status: 'pending', assignedTo: 'me' });
    await api.listApprovals('org-1', { assignedTo: 'none' });
    await api.listApprovals('org-1');

    assert.equal(calls[0]!.url, '/api/v1/autonomy');
    assert.equal(calls[0]!.init?.method, 'GET');
    assert.equal(calls[1]!.url, '/api/v1/orgs/org-1/approvals?status=pending&assignedTo=me');
    assert.equal(calls[2]!.url, '/api/v1/orgs/org-1/approvals?assignedTo=none');
    assert.equal(calls[3]!.url, '/api/v1/orgs/org-1/approvals');
  });
});

// ---------------------------------------------------------------------------
// Labels and logbook descriptions
// ---------------------------------------------------------------------------

describe('approval gate depth — labels and logbook descriptions', () => {
  const event = (verb: string, payload: Record<string, unknown>): LogbookEvent => ({
    id: 1,
    orgId: 'org-1',
    yardId: 'yard-1',
    actorUserId: 'user-sup-a',
    actorAgentSlug: null,
    verb,
    subjectType: 'approval',
    subjectId: 'ap-1',
    payload,
    createdAt: '2026-12-30T09:00:00.000Z',
  });

  it('labels the transition mode and the new assignment error codes', () => {
    assert.equal(MODE_LABEL['transition-deliverable'], 'Status transition');
    assert.equal(MODE_LABEL['draft-deliverable'], 'Deliverable draft');
    assert.equal(MODE_LABEL['audit-deliverable'], 'Deliverable audit');
    assert.equal(APPROVAL_KIND_LABEL.status_transition, 'Status transition');
    assert.equal(errorTitle({ status: 422, code: 'assignee_not_eligible' }), 'Assignee not eligible');
    assert.equal(errorTitle({ status: 422, code: 'invalid_proposal' }), 'Proposal not valid');
    assert.equal(errorTitle({ status: 409, code: 'already_decided' }), 'Review already decided');
  });

  it('describes an approved status change differently from an applied draft', () => {
    const moved = describeEvent(
      event('approval.approved', {
        deliverableId: 'del-1',
        kind: 'status_transition',
        from: 'scoped',
        to: 'executing',
      })
    );
    assert.equal(moved.title, 'Status change approved');
    assert.equal(moved.detail, 'Moved Scoped → Executing');
    assert.equal(moved.tone, 'ok');

    const verified = describeEvent(
      event('approval.approved', { kind: 'status_transition', from: 'checks_passing', to: 'verified' })
    );
    assert.equal(verified.detail, 'Moved Checks passing → Verified');

    const draft = describeEvent(event('approval.approved', { deliverableId: 'del-2' }));
    assert.equal(draft.title, 'Approval granted');
    assert.equal(draft.detail, 'Draft applied to the yard');
    assert.equal(draft.tone, 'ok');
  });

  it('describes approval.assigned for assignment, reassignment and return to the pool', () => {
    const assigned = describeEvent(event('approval.assigned', { assigneeId: 'user-sup-b', previousAssigneeId: null }));
    assert.equal(assigned.title, 'Approval assigned');
    assert.equal(assigned.detail, 'Assigned to one decider');
    assert.equal(assigned.tone, 'neutral');

    const reassigned = describeEvent(
      event('approval.assigned', { assigneeId: 'user-owner', previousAssigneeId: 'user-sup-b' })
    );
    assert.equal(reassigned.title, 'Approval assigned');
    assert.equal(reassigned.detail, 'Reassigned to another decider');

    const pooled = describeEvent(event('approval.assigned', { assigneeId: null, previousAssigneeId: 'user-sup-b' }));
    assert.equal(pooled.title, 'Approval returned to the pool');
    assert.equal(pooled.detail, 'Any eligible decider can decide it again');
    assert.equal(pooled.tone, 'neutral');
  });

  it('labels transition runs in the logbook and keeps the approval summary detail', () => {
    const started = describeEvent(
      event('agent_run.created', {
        mode: 'transition-deliverable',
        agentSlug: 'transition-planner',
        provider: 'stub',
        model: 'stub-1',
      })
    );
    assert.equal(started.title, 'Agent run started');
    assert.equal(started.detail, 'Status transition · transition-planner · stub/stub-1');

    const requested = describeEvent(
      event('approval.requested', { summary: 'Status transition: "Billing engine" scoped → executing' })
    );
    assert.equal(requested.title, 'Approval requested');
    assert.equal(requested.detail, 'Status transition: "Billing engine" scoped → executing');
    assert.equal(requested.tone, 'warn');
  });
});

// ---------------------------------------------------------------------------
// ApprovalsTab rendering
// ---------------------------------------------------------------------------

describe('approval gate depth — ApprovalsTab rendering', () => {
  it('renders a status_transition card with the proposed move, rationale and move wording', () => {
    const html = renderTab([transitionApproval()]);
    assert.match(html, /Status transition/);
    assert.match(html, /Billing engine/);
    assert.match(html, /Proposed move/);
    assert.match(html, />Scoped</);
    assert.match(html, />Executing</);
    assert.match(html, /The contract is complete and the first stage can start\./);
    assert.match(html, /Approve &amp; move deliverable/);
    assert.doesNotMatch(html, /Approve &amp; create deliverable/);
    assert.match(html, /Approving moves the deliverable; rejecting leaves its status unchanged\./);
    assert.doesNotMatch(html, /Proposed contract/);
  });

  it('keeps the draft card wording and approve label for deliverable_draft approvals', () => {
    const html = renderTab([draftApproval()]);
    assert.match(html, /Deliverable draft/);
    assert.match(html, /Draft: Search index/);
    assert.match(html, /Proposed contract/);
    assert.match(html, /Proposed stages/);
    assert.match(html, /Approve &amp; create deliverable/);
    assert.match(html, /Approving creates the deliverable; rejecting leaves the yard unchanged\./);
    assert.doesNotMatch(html, /Approve &amp; move deliverable/);
    assert.doesNotMatch(html, /Proposed move/);
  });

  it('offers supervisors an assign control limited to eligible deciders, with Anyone (pool) for unassigned approvals', () => {
    const html = renderTab([transitionApproval()]);
    assert.match(html, /Open to any decider/);
    assert.match(html, /Assign decider/);
    assert.match(html, /<option value="" selected="">Anyone \(pool\)<\/option>/);
    assert.match(html, /<option value="user-owner">Grace Owner<\/option>/);
    assert.match(html, /<option value="user-sup-a">Sam Supervisor<\/option>/);
    assert.match(html, /<option value="user-sup-b">Tessa Decider<\/option>/);
    assert.doesNotMatch(html, /<option value="user-builder">/);
    assert.doesNotMatch(html, /<option value="user-reviewer">/);
    assert.match(html, />Assign</);
    assert.doesNotMatch(html, />Reassign</);

    const assignedHtml = renderTab([transitionApproval({ assignedTo: 'user-sup-b', assignedBy: 'user-sup-a', assignedAt: '2026-12-30T09:10:00.000Z' })]);
    assert.match(assignedHtml, /Assigned · Tessa Decider/);
    assert.match(assignedHtml, /Assigned to Tessa Decider/);
    assert.match(assignedHtml, /<option value="user-sup-b" selected="">Tessa Decider<\/option>/);
    assert.match(assignedHtml, />Reassign</);
  });

  it('locks an assigned approval to its assignee: other supervisors and owners are refused with an explanation', () => {
    const assigned = transitionApproval({
      assignedTo: 'user-sup-b',
      assignedBy: 'user-sup-a',
      assignedAt: '2026-12-30T09:10:00.000Z',
    });

    const otherSupervisor = renderTab([assigned], { role: 'supervisor', currentUserId: 'user-sup-a' });
    assert.match(
      otherSupervisor,
      /Assigned to Tessa Decider — only the assigned decider can decide it\. A supervisor can reassign it or return it to the pool\./
    );
    assert.doesNotMatch(otherSupervisor, /Approve &amp; move deliverable/);
    assert.match(otherSupervisor, />Reassign</);

    const ownerRefused = renderTab([assigned], { role: 'owner', currentUserId: 'user-owner' });
    assert.match(ownerRefused, /Assigned to Tessa Decider — only the assigned decider can decide it\./);
    assert.doesNotMatch(ownerRefused, /Approve &amp; move deliverable/);

    const assignee = renderTab([assigned], { role: 'supervisor', currentUserId: 'user-sup-b' });
    assert.match(assignee, /Approve &amp; move deliverable/);
    assert.doesNotMatch(assignee, /only the assigned decider can decide it/);
    assert.doesNotMatch(assignee, /Open to any decider/);
  });

  it('keeps the self-approval rule: a supervisor who requested the move sees the self-approval message, not a decide button', () => {
    const own = transitionApproval({ requestedBy: 'user-sup-a' });
    const html = renderTab([own], { role: 'supervisor', currentUserId: 'user-sup-a' });
    assert.match(html, /You requested this move — an owner, admin or another supervisor has to decide it\./);
    assert.doesNotMatch(html, /Approve &amp; move deliverable/);
    // They can still route it to someone else.
    assert.match(html, /Assign decider/);
    assert.match(html, /Anyone \(pool\)/);

    const ownDraft = draftApproval({ requestedBy: 'user-sup-a' });
    const draftHtml = renderTab([ownDraft], { role: 'supervisor', currentUserId: 'user-sup-a' });
    assert.match(draftHtml, /You requested this draft — an owner, admin or another supervisor has to decide it\./);
    assert.doesNotMatch(draftHtml, /Approve &amp; create deliverable/);
  });

  it('hides decide and assign controls from reviewers and builders', () => {
    for (const [role, userId] of [
      ['reviewer', 'user-reviewer'],
      ['builder', 'user-builder'],
    ] as const) {
      const html = renderTab([transitionApproval()], { role, currentUserId: userId });
      assert.match(html, /Only supervisors, admins and owners can decide approvals\./);
      assert.doesNotMatch(html, /Approve &amp; move deliverable/);
      assert.doesNotMatch(html, /Assign decider/);
      assert.doesNotMatch(html, /Anyone \(pool\)/);
    }
  });

  it('renders decided transition approvals with who applied them, the note and the assignment', () => {
    const applied = transitionApproval({
      status: 'applied',
      decidedBy: 'user-sup-b',
      decisionNote: 'Ship it',
      decidedAt: '2026-12-30T09:20:00.000Z',
      assignedTo: 'user-sup-b',
      assignedBy: 'user-sup-a',
      assignedAt: '2026-12-30T09:10:00.000Z',
    });
    const html = renderTab([applied]);
    assert.match(html, /Decided/);
    assert.match(html, /Approved &amp; applied/);
    assert.match(html, /Approved &amp; applied by Tessa Decider/);
    assert.match(html, /“Ship it”/);
    assert.match(html, /assigned to Tessa Decider/);
    assert.match(html, /Proposed move/);
    assert.doesNotMatch(html, /Approve &amp; move deliverable/);
    assert.doesNotMatch(html, /Assign decider/);
    assert.doesNotMatch(html, /Waiting for a decision/);

    const rejected = draftApproval({ status: 'rejected', decidedBy: 'user-sup-a', decisionNote: 'Too vague' });
    const rejectedHtml = renderTab([rejected]);
    assert.match(rejectedHtml, /Rejected by Sam Supervisor/);
    assert.match(rejectedHtml, /“Too vague”/);
    assert.doesNotMatch(rejectedHtml, /Proposed move/);
  });

  it('falls back to the summary for a malformed transition proposal instead of crashing', () => {
    const malformed = transitionApproval({ proposal: { to: 'executing' }, summary: 'Status transition: broken payload' });
    const html = renderTab([malformed]);
    assert.match(html, /Status transition: broken payload/);
    assert.doesNotMatch(html, /Proposed move/);
    assert.match(html, /Approve &amp; move deliverable/);
  });

  it('shows the transition and draft approvals together, ordered pending first with yard labels', () => {
    const html = renderTab([draftApproval({ yardId: 'yard-2' }), transitionApproval()], {
      yardLabels: { 'yard-1': 'Billing Yard', 'yard-2': 'Search Yard' },
    });
    assert.match(html, /Waiting for a decision/);
    assert.match(html, /Billing Yard/);
    assert.match(html, /Search Yard/);
    assert.match(html, /Approve &amp; move deliverable/);
    assert.match(html, /Approve &amp; create deliverable/);
    // Pending is oldest first: the transition (09:00) precedes the draft (09:05).
    assert.ok(html.indexOf('Billing engine') < html.indexOf('Draft: Search index'));
  });

  it('updates the empty state to mention status moves', () => {
    const html = renderTab([]);
    assert.match(html, /No approvals yet/);
    assert.match(html, /drafts a deliverable, drafts a document or proposes a status move/);
  });
});

// ---------------------------------------------------------------------------
// DeliverableDetail — Propose with AI
// ---------------------------------------------------------------------------

function deliverableFixture(overrides: Partial<Deliverable> = {}): Deliverable {
  return {
    id: 'del-1',
    yardId: 'yard-1',
    position: 0,
    title: 'Billing engine',
    status: 'scoped',
    version: 2,
    contract: {
      domainConstraint: 'Within the billing yard',
      architecturalBoundary: 'Billing module only',
      definitionOfDone: 'Stages complete and audit passes',
    },
    stages: [
      { id: 'st-1', deliverableId: 'del-1', position: 0, title: 'Design', completed: false, completedAt: null },
      { id: 'st-2', deliverableId: 'del-1', position: 1, title: 'Build', completed: false, completedAt: null },
    ],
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
    ...overrides,
  };
}

const transitionAgent: Agent = {
  slug: 'transition-planner',
  name: 'Transition Planner',
  kind: 'builder',
  capabilities: ['status-transition', 'lifecycle-proposal'],
  defaultMode: 'transition-deliverable',
  enabled: true,
  version: '1.0.0',
  tools: ['read:yard', 'read:deliverable', 'read:evidence'],
  source: 'builtin',
  reviewStatus: 'approved',
};

const auditAgent: Agent = {
  slug: 'deliverable-auditor',
  name: 'Deliverable Auditor',
  kind: 'reviewer',
  capabilities: ['audit-deliverable'],
  defaultMode: 'audit-deliverable',
  enabled: true,
  version: '1.0.0',
  tools: ['read:yard', 'read:deliverable', 'read:evidence'],
  source: 'builtin',
  reviewStatus: 'approved',
};

function renderDetail(
  opts: {
    overrides?: Partial<Deliverable>;
    agents?: Agent[];
    aiAvailable?: boolean;
    canBuild?: boolean;
  } = {}
) {
  return renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(DeliverableDetail, {
        yardId: 'yard-1',
        deliverable: deliverableFixture(opts.overrides),
        evidence: [],
        canBuild: opts.canBuild ?? true,
        agents: opts.agents ?? [transitionAgent, auditAgent],
        aiAvailable: opts.aiAvailable ?? true,
        members,
        yardDeliverables: [],
        yardArchived: false,
        onLocalChange: () => undefined,
        onChanged: () => undefined,
      })
    )
  );
}

describe('approval gate depth — DeliverableDetail Propose with AI', () => {
  it('offers Propose with AI next to the direct move button for a scoped deliverable', () => {
    const html = renderDetail({ overrides: { status: 'scoped' } });
    assert.match(html, /Propose with AI/);
    assert.match(html, /Start executing/);
    assert.match(
      html,
      /title="Ask the Transition Planner to propose Executing; it waits in Approvals for a decision"/
    );
    assert.doesNotMatch(html, /title="Ask the Transition Planner to propose Executing; it waits in Approvals for a decision"[^>]*disabled=""/);
    assert.doesNotMatch(html, /Run audit/);
  });

  it('offers Propose with AI inside the verification gate for a checks_passing deliverable', () => {
    const html = renderDetail({ overrides: { status: 'checks_passing' } });
    assert.match(html, /Verification gate/);
    assert.match(html, /Propose with AI/);
    assert.match(
      html,
      /title="Ask the Transition Planner to propose verifying; it waits in Approvals for a decision"/
    );
    assert.match(html, /Verify deliverable/);
    assert.match(html, /Run audit/);
  });

  it('does not offer Propose with AI on a verified deliverable, for reviewers, or when the yard is archived', () => {
    const verified = renderDetail({ overrides: { status: 'verified' } });
    assert.doesNotMatch(verified, /Propose with AI/);
    assert.match(verified, /Verified\./);

    const reviewer = renderDetail({ canBuild: false });
    assert.doesNotMatch(reviewer, /Propose with AI/);
    assert.match(reviewer, /Requires the builder role/);

    const archived = renderDetail({ overrides: { archivedAt: '2026-12-30T08:30:00.000Z' } });
    assert.doesNotMatch(archived, /Propose with AI/);
  });

  it('explains why Propose with AI is unavailable when AI is off or the agent is missing', () => {
    const noAi = renderDetail({ aiAvailable: false });
    assert.match(noAi, /Propose with AI/);
    assert.match(noAi, /title="AI gateway not configured"/);

    const noAgent = renderDetail({ agents: [auditAgent] });
    assert.match(noAgent, /Propose with AI/);
    assert.match(noAgent, /title="No transition agent available"/);
  });
});
