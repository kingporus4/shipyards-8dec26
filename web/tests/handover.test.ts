import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HandoverView, type HandoverViewProps } from '../src/features/yard/HandoverTab.tsx';
import { api, ApiError } from '../src/lib/api.ts';
import { describeEvent, errorTitle } from '../src/lib/describe.ts';
import type {
  Handover,
  HandoverCounts,
  HandoverEvidenceLink,
  HandoverLogbookCursor,
  HandoverSnapshot,
  HandoverSummary,
  LogbookEvent,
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

const counts: HandoverCounts = {
  deliverables: 2,
  deliverablesByStatus: { scoped: 0, executing: 1, checks_passing: 1, verified: 0 },
  archivedDeliverables: 1,
  evidence: 2,
  activeDecisions: 1,
  openThreads: 1,
  requestedReviews: 1,
  documents: 2,
  logbookEvents: 41,
};

const logbook: HandoverLogbookCursor = {
  eventCount: 41,
  latestEventId: 41,
  latestEventAt: '2026-12-27T11:00:00.000Z',
};

const githubLink: HandoverEvidenceLink = {
  evidenceId: 'ev-gh',
  deliverableId: null,
  kind: 'github_repo',
  source: 'github',
  externalRef: 'vercel/next.js',
  url: 'https://github.com/vercel/next.js',
  observedAt: '2026-12-27T09:30:00.000Z',
};

const signoffLink: HandoverEvidenceLink = {
  evidenceId: 'ev-ms',
  deliverableId: 'del-1',
  kind: 'manual_signoff',
  source: 'manual',
  externalRef: 'del-1',
  url: null,
  observedAt: '2026-12-27T10:30:00.000Z',
};

const snapshot: HandoverSnapshot = {
  yard: {
    id: 'yard-1',
    name: 'Harbor Ops',
    slug: 'harbor-ops',
    productBrief: 'A harbor logistics workspace.',
    status: 'in_dry_dock',
    archivedAt: null,
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-27T10:00:00.000Z',
  },
  momentum: {
    totalDeliverables: 2,
    verifiedCount: 0,
    checksPassingCount: 1,
    inBuildCount: 1,
    scopedCount: 0,
    stepsDone: 1,
    stepsTotal: 3,
    completionPct: 33,
    readinessLabel: 'In build',
    readinessTone: 'amber',
  },
  counts,
  deliverables: [
    {
      id: 'del-1',
      title: 'Work object backend',
      status: 'checks_passing',
      position: 0,
      owner: { userId: 'user-builder', name: 'Ada Builder', email: 'ada@harbor.local' },
      contract: {
        domainConstraint: 'Decisions stay immutable',
        architecturalBoundary: 'Wardroom module only',
        definitionOfDone: 'Tests pass and Sam signs off.',
      },
      stages: [
        { id: 's-1', title: 'Design', completed: true, completedAt: '2026-12-27T08:00:00.000Z' },
        { id: 's-2', title: 'Build', completed: false, completedAt: null },
      ],
      progress: { completed: 1, total: 2 },
      reviewState: 'evidence_on_record',
      blocked: false,
      dependsOn: [],
      blockedBy: [],
      evidence: [signoffLink],
      updatedAt: '2026-12-27T10:40:00.000Z',
    },
    {
      id: 'del-2',
      title: 'Export worker',
      status: 'executing',
      position: 1,
      owner: null,
      contract: {
        domainConstraint: 'Exports are private',
        architecturalBoundary: 'Worker process only',
        definitionOfDone: 'Dependencies ship.',
      },
      stages: [{ id: 's-3', title: 'Scope', completed: false, completedAt: null }],
      progress: { completed: 0, total: 1 },
      reviewState: 'not_in_review',
      blocked: true,
      dependsOn: [{ id: 'del-1', title: 'Work object backend', status: 'checks_passing' }],
      blockedBy: [{ id: 'del-1', title: 'Work object backend', status: 'checks_passing' }],
      evidence: [],
      updatedAt: '2026-12-27T10:20:00.000Z',
    },
  ],
  evidence: [signoffLink, githubLink],
  decisions: [
    {
      id: 'dec-1',
      title: 'Use signed URLs for exports',
      rationale: 'Keeps large downloads off the API process.',
      deliverableId: 'del-1',
      deliverableTitle: 'Work object backend',
      sourceThreadId: 'thr-1',
      sourceThreadTitle: 'Should exports wait for signed URLs?',
      createdBy: { userId: 'user-owner', name: 'Grace Owner' },
      createdAt: '2026-12-27T09:10:00.000Z',
    },
  ],
  threads: [
    {
      id: 'thr-1',
      title: 'Should exports wait for signed URLs?',
      deliverableId: 'del-1',
      deliverableTitle: 'Work object backend',
      createdBy: { userId: 'user-builder', name: 'Ada Builder' },
      commentCount: 3,
      createdAt: '2026-12-27T08:15:00.000Z',
    },
  ],
  reviews: [
    {
      id: 'rev-1',
      title: 'Review: document versioning',
      summary: 'Check the If-Match conflict path.',
      deliverableId: 'del-1',
      deliverableTitle: 'Work object backend',
      requestedBy: { userId: 'user-sup', name: 'Sam Supervisor' },
      createdAt: '2026-12-27T10:50:00.000Z',
    },
  ],
  documents: [
    {
      id: 'doc-1',
      title: 'Handover — December',
      kind: 'handover',
      version: 1,
      updatedBy: { userId: 'user-builder', name: 'Ada Builder' },
      updatedAt: '2026-12-27T10:55:00.000Z',
    },
    {
      id: 'doc-2',
      title: 'Runbook — restore a yard',
      kind: 'runbook',
      version: 3,
      updatedBy: { userId: 'user-sup', name: 'Sam Supervisor' },
      updatedAt: '2026-12-27T09:00:00.000Z',
    },
  ],
  logbook,
  truncated: { deliverables: false, evidence: false, decisions: false, threads: false, reviews: false, documents: false },
};

const handover: Handover = {
  id: 'ho-1',
  yardId: 'yard-1',
  note: 'Exports are the riskiest area — start with the signed URL thread.',
  generatedBy: 'user-builder',
  generatedByName: 'Ada Builder',
  createdAt: '2026-12-27T11:05:00.000Z',
  counts,
  logbook,
  snapshot,
};

const summary: HandoverSummary = {
  id: 'ho-1',
  yardId: 'yard-1',
  note: handover.note,
  generatedBy: handover.generatedBy,
  generatedByName: 'Ada Builder',
  createdAt: handover.createdAt,
  counts,
  logbook,
};

function handoverProps(overrides: Partial<HandoverViewProps> = {}): HandoverViewProps {
  return {
    yardId: 'yard-1',
    canBuild: true,
    yardArchived: false,
    handovers: [summary],
    loading: false,
    error: null,
    onRetry: () => undefined,
    selectedId: null,
    detail: null,
    detailLoading: false,
    detailError: null,
    onRetryDetail: () => undefined,
    onSelect: () => undefined,
    onBack: () => undefined,
    onGenerate: async () => true,
    onOpenTab: () => undefined,
    ...overrides,
  };
}

// ----- View: list ------------------------------------------------------------

describe('HandoverView — list', () => {
  it('lists handovers newest first with note snippet, generator and counts', () => {
    const second: HandoverSummary = {
      ...summary,
      id: 'ho-0',
      note: '',
      counts: { ...counts, deliverables: 1, evidence: 1, logbookEvents: 12 },
      logbook: { eventCount: 12, latestEventId: 12, latestEventAt: '2026-12-26T09:00:00.000Z' },
      createdAt: '2026-12-26T09:05:00.000Z',
    };
    const html = renderToStaticMarkup(createElement(HandoverView, handoverProps({ handovers: [summary, second] })));
    assert.ok(html.includes('2 handovers'));
    assert.ok(html.includes('Exports are the riskiest area — start with the signed URL thread.'));
    assert.ok(html.includes('Snapshot without a note'));
    assert.ok(html.includes('Generated by Ada Builder'));
    assert.ok(html.includes('2 deliverables'));
    assert.ok(html.includes('2 evidence links'));
    assert.ok(html.includes('1 deliverable<'));
    assert.ok(html.includes('1 evidence link<'));
    assert.ok(html.includes('Record up to Logbook event #41 (41 events)'));
    assert.ok(html.includes('Record up to Logbook event #12 (12 events)'));
    assert.ok(!buttonTag(html, 'Generate handover').includes('disabled=""'));
  });

  it('shows the empty state and locks generation for reviewers and archived yards', () => {
    const empty = renderToStaticMarkup(
      createElement(HandoverView, handoverProps({ handovers: [], canBuild: false }))
    );
    assert.ok(empty.includes('No handover yet'));
    const btn = buttonTag(empty, 'Generate handover');
    assert.ok(btn.includes('disabled=""'));
    assert.ok(btn.includes('title="Requires the builder role or above"'));

    const archived = renderToStaticMarkup(
      createElement(HandoverView, handoverProps({ handovers: [], yardArchived: true }))
    );
    const archivedBtn = buttonTag(archived, 'Generate handover');
    assert.ok(archivedBtn.includes('disabled=""'));
    assert.ok(archivedBtn.includes('title="Restore the yard to make changes"'));
  });

  it('surfaces a load error with retry when nothing is loaded yet', () => {
    const error = new ApiError(403, 'forbidden', 'You are not a member of this organization.', undefined, 'req-12345678');
    const html = renderToStaticMarkup(createElement(HandoverView, handoverProps({ handovers: [], error })));
    assert.ok(html.includes('Not permitted'));
    assert.ok(html.includes('You are not a member of this organization.'));
    assert.ok(!html.includes('No handover yet'));
  });
});

// ----- View: detail ----------------------------------------------------------

describe('HandoverView — detail', () => {
  it('renders the frozen snapshot: header, note, momentum, deliverables, evidence links, decisions, threads, reviews, documents and record', () => {
    const html = renderToStaticMarkup(
      createElement(HandoverView, handoverProps({ selectedId: 'ho-1', detail: handover }))
    );

    // Header + note
    assert.ok(html.includes('Immutable snapshot'));
    assert.ok(html.includes('Handover — Harbor Ops'));
    assert.ok(html.includes('/harbor-ops'));
    assert.ok(html.includes('Note from Ada Builder'));
    assert.ok(html.includes('Exports are the riskiest area — start with the signed URL thread.'));
    assert.ok(html.includes('A harbor logistics workspace.'));
    assert.ok(html.includes('All handovers'));

    // At a glance
    assert.ok(html.includes('Momentum at handover'));
    assert.ok(html.includes('In build'));
    assert.ok(html.includes('33%'));
    assert.ok(html.includes('1 of 3 steps complete'));
    assert.ok(
      html.includes(
        'By status: 0 verified · 1 checks passing · 1 executing · 0 scoped · 1 archived (not listed) · 41 Logbook events'
      )
    );

    // Deliverables
    assert.ok(html.includes('Work object backend'));
    assert.ok(html.includes('Owner Ada Builder · 1/2 stages complete'));
    assert.ok(html.includes('Done when:</span> Tests pass and Sam signs off.'));
    assert.ok(html.includes('Design'));
    assert.ok(html.includes('Export worker'));
    assert.ok(html.includes('No owner · 0/1 stages complete · Waiting on Work object backend · Depends on Work object backend'));
    assert.ok(html.includes('Blocked'));
    assert.ok(html.includes('1 archived deliverable is'));

    // Evidence links: external repo anchor opens on GitHub; sign-off stays internal
    const ghIdx = html.indexOf('href="https://github.com/vercel/next.js"');
    assert.ok(ghIdx >= 0, 'GitHub evidence link href missing');
    const anchor = html.slice(html.lastIndexOf('<a', ghIdx), html.indexOf('</a>', ghIdx));
    assert.ok(anchor.includes('target="_blank"'));
    assert.ok(anchor.includes('rel="noreferrer noopener"'));
    assert.ok(anchor.includes('vercel/next.js'));
    assert.ok(anchor.includes('opens in a new tab'));
    assert.ok(html.includes('view in Evidence'));
    assert.ok(html.includes('Manual sign-off'));
    assert.ok(html.includes('Evidence links'));

    // Decisions, threads, reviews
    assert.ok(html.includes('Decisions that stand'));
    assert.ok(html.includes('Use signed URLs for exports'));
    assert.ok(html.includes('Keeps large downloads off the API process.'));
    assert.ok(html.includes('From thread “Should exports wait for signed URLs?”'));
    assert.ok(html.includes('Grace Owner'));
    assert.ok(html.includes('Open threads'));
    assert.ok(html.includes('Should exports wait for signed URLs?'));
    assert.ok(html.includes('3 replies'));
    assert.ok(html.includes('Reviews awaiting a decision'));
    assert.ok(html.includes('Review: document versioning'));
    assert.ok(html.includes('Check the If-Match conflict path.'));
    assert.ok(html.includes('Requested by Sam Supervisor'));

    // Documents
    assert.ok(html.includes('Handover — December'));
    assert.ok(html.includes('Runbook — restore a yard'));
    assert.ok(html.includes('>Handover<'));
    assert.ok(html.includes('>Runbook<'));
    assert.ok(html.includes('>v3<'));
    assert.ok(html.includes('Hand-written handover notes live in Documents'));

    // Record
    assert.ok(html.includes('Record at handover'));
    assert.ok(html.includes('#41'));
    assert.ok(html.includes('41 events'));
    assert.ok(html.includes('handover.generated'));
    assert.ok(html.includes('Open the Logbook'));

    // Immutability footer, no truncation notice
    assert.ok(html.includes('This snapshot is immutable'));
    assert.ok(!html.includes('Some lists were capped'));
  });

  it('omits the note block when the handover has no note', () => {
    const noNote: Handover = { ...handover, note: '' };
    const html = renderToStaticMarkup(
      createElement(HandoverView, handoverProps({ selectedId: 'ho-1', detail: noNote }))
    );
    assert.ok(html.includes('Handover — Harbor Ops'));
    assert.ok(!html.includes('Note from Ada Builder'));
    assert.ok(!html.includes('aria-label="Note for the next owner"'));
  });

  it('flags capped lists and shows the true totals from counts', () => {
    const capped: Handover = {
      ...handover,
      counts: { ...counts, activeDecisions: 51 },
      snapshot: {
        ...snapshot,
        counts: { ...counts, activeDecisions: 51 },
        truncated: { ...snapshot.truncated, decisions: true },
      },
    };
    const html = renderToStaticMarkup(
      createElement(HandoverView, handoverProps({ selectedId: 'ho-1', detail: capped }))
    );
    assert.ok(html.includes('1 of 51'), 'true decision total missing');
    assert.ok(html.includes('Some lists were capped'));
    assert.ok(html.includes('decisions: first 50 of 51 listed'));
  });

  it('locks the New handover button for reviewers and archived yards with a reason', () => {
    const reviewer = renderToStaticMarkup(
      createElement(HandoverView, handoverProps({ selectedId: 'ho-1', detail: handover, canBuild: false }))
    );
    const btn = buttonTag(reviewer, 'New handover');
    assert.ok(btn.includes('disabled=""'));
    assert.ok(btn.includes('title="Requires the builder role or above"'));

    const archived = renderToStaticMarkup(
      createElement(HandoverView, handoverProps({ selectedId: 'ho-1', detail: handover, yardArchived: true }))
    );
    assert.ok(buttonTag(archived, 'New handover').includes('title="Restore the yard to make changes"'));
  });

  it('shows a detail load error with retry and never a half-rendered snapshot', () => {
    const error = new ApiError(404, 'not_found', 'Handover not found.', undefined, 'req-abcdef12');
    const html = renderToStaticMarkup(
      createElement(HandoverView, handoverProps({ selectedId: 'ho-missing', detail: null, detailError: error }))
    );
    assert.ok(html.includes('Not found'));
    assert.ok(html.includes('Handover not found.'));
    assert.ok(!html.includes('Handover — Harbor Ops'));
  });
});

// ----- describeEvent / errorTitle ---------------------------------------------

function event(verb: string, payload: Record<string, unknown>, subjectType = 'handover'): LogbookEvent {
  return {
    id: 42,
    orgId: 'org-1',
    yardId: 'yard-1',
    actorUserId: 'user-builder',
    verb,
    subjectType,
    subjectId: 'ho-1',
    payload,
    createdAt: '2026-12-27T11:05:00.000Z',
  } as LogbookEvent;
}

describe('describeEvent — handover.generated', () => {
  it('describes a handover with a note', () => {
    const d = describeEvent(
      event('handover.generated', { hasNote: true, deliverables: 2, evidenceLinks: 3, logbookEventId: 41 })
    );
    assert.equal(d.title, 'Handover generated');
    assert.equal(d.detail, 'with a note · 2 deliverables · 3 evidence links');
    assert.equal(d.tone, 'ok');
  });

  it('describes a snapshot-only handover and singular counts', () => {
    const d = describeEvent(
      event('handover.generated', { hasNote: false, deliverables: 1, evidenceLinks: 1, logbookEventId: null })
    );
    assert.equal(d.title, 'Handover generated');
    assert.equal(d.detail, 'snapshot only · 1 deliverable · 1 evidence link');
    assert.equal(d.tone, 'ok');
  });

  it('degrades gracefully when counts are missing from the payload', () => {
    const d = describeEvent(event('handover.generated', { hasNote: false }));
    assert.equal(d.detail, 'snapshot only');
  });

  it('keeps the existing handover error titles unchanged', () => {
    assert.equal(errorTitle({ status: 422, code: 'yard_archived' }), 'Yard archived');
    assert.equal(errorTitle({ status: 403, code: 'forbidden' }), 'Not permitted');
    assert.equal(errorTitle({ status: 404, code: 'not_found' }), 'Not found');
  });
});

// ----- api client ------------------------------------------------------------

interface SeenCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

function stubFetch(response: unknown) {
  const calls: SeenCall[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body as string | undefined,
    });
    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { 'content-type': 'application/json', 'x-request-id': 'req-handover-1234' },
    });
  }) as typeof fetch;
  return calls;
}

describe('Handover api client', () => {
  it('lists handovers and passes an optional limit', async () => {
    const calls = stubFetch({ handovers: [] });
    await api.listHandovers('yard-1');
    await api.listHandovers('yard-1', { limit: 10 });
    assert.equal(calls[0]!.url, '/api/v1/yards/yard-1/handovers');
    assert.equal(calls[0]!.method, 'GET');
    assert.equal(calls[1]!.url, '/api/v1/yards/yard-1/handovers?limit=10');
  });

  it('generates a handover with a note and with an empty body, sending CSRF', async () => {
    setMockCookie('sy_csrf=csrf-h1');
    const calls = stubFetch({ handover: { id: 'ho-1' } });
    await api.createHandover('yard-1', { note: 'Start with exports.' });
    await api.createHandover('yard-1');
    assert.equal(calls[0]!.url, '/api/v1/yards/yard-1/handovers');
    assert.equal(calls[0]!.method, 'POST');
    assert.equal(calls[0]!.body, JSON.stringify({ note: 'Start with exports.' }));
    assert.equal(calls[0]!.headers['x-csrf-token'], 'csrf-h1');
    assert.equal(calls[1]!.url, '/api/v1/yards/yard-1/handovers');
    assert.equal(calls[1]!.method, 'POST');
    assert.equal(calls[1]!.body, '{}');
    assert.equal(calls[1]!.headers['x-csrf-token'], 'csrf-h1');
  });

  it('reads a handover detail', async () => {
    const calls = stubFetch({ handover: { id: 'ho-1' } });
    const res = await api.handoverDetail('ho-1');
    assert.equal(calls[0]!.url, '/api/v1/handovers/ho-1');
    assert.equal(calls[0]!.method, 'GET');
    assert.equal(res.handover.id, 'ho-1');
  });
});
