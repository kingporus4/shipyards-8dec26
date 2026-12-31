import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ThreadsView, type ThreadsViewProps } from '../src/features/yard/ThreadsTab.tsx';
import { DocumentsView, type DocumentsViewProps } from '../src/features/yard/DocumentsTab.tsx';
import { DecisionsView, type DecisionsViewProps } from '../src/features/yard/DecisionsTab.tsx';
import { ReviewsView, type ReviewsViewProps } from '../src/features/yard/ReviewsTab.tsx';
import { api } from '../src/lib/api.ts';
import { describeEvent, errorTitle } from '../src/lib/describe.ts';
import type {
  Decision,
  Deliverable,
  DocumentDetail,
  DocumentSummary,
  LogbookEvent,
  Member,
  Review,
  ReviewDetail,
  Thread,
  ThreadDetail,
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
  { userId: 'user-sup', email: 'sam@test.local', name: 'Sam Supervisor', role: 'supervisor', joinedAt: '2026-12-21T09:00:00.000Z' },
  { userId: 'user-builder', email: 'ada@test.local', name: 'Ada Builder', role: 'builder', joinedAt: '2026-12-22T09:00:00.000Z' },
  { userId: 'user-reviewer', email: 'ray@test.local', name: 'Ray Reviewer', role: 'reviewer', joinedAt: '2026-12-23T09:00:00.000Z' },
];

const deliverable: Deliverable = {
  id: 'del-1',
  yardId: 'yard-1',
  position: 0,
  title: 'Work object backend',
  status: 'executing',
  version: 2,
  contract: { domainConstraint: 'Decisions stay immutable', architecturalBoundary: 'Wardroom module only', definitionOfDone: 'Tests pass' },
  stages: [],
  sourceRunId: null,
  archivedAt: null,
  owner: null,
  dependsOn: [],
  blockedBy: [],
  blocked: false,
  blocks: [],
  reviewState: 'not_in_review',
  createdAt: '2026-12-27T08:00:00.000Z',
  updatedAt: '2026-12-27T09:00:00.000Z',
};

const openThread: Thread = {
  id: 'thr-open',
  yardId: 'yard-1',
  deliverableId: 'del-1',
  deliverableTitle: 'Work object backend',
  title: 'Should exports wait for signed URLs?',
  body: 'Exports currently stream through the API. Signed URLs would cut load.',
  status: 'open',
  createdBy: 'user-builder',
  createdAt: '2026-12-27T10:00:00.000Z',
  resolvedAt: null,
  resolvedBy: null,
  commentCount: 1,
};

const resolvedThread: Thread = {
  ...openThread,
  id: 'thr-resolved',
  title: 'Which document kinds do we keep?',
  status: 'resolved',
  resolvedAt: '2026-12-27T11:30:00.000Z',
  resolvedBy: 'user-sup',
  commentCount: 5,
};

const decision: Decision = {
  id: 'dec-1',
  yardId: 'yard-1',
  title: 'Use signed URLs for exports',
  rationale: 'Keeps large downloads off the API process.',
  status: 'active',
  deliverableId: 'del-1',
  deliverableTitle: 'Work object backend',
  sourceThreadId: 'thr-open',
  sourceThreadTitle: 'Should exports wait for signed URLs?',
  supersedesId: null,
  supersedesTitle: null,
  supersededById: null,
  supersededByTitle: null,
  createdBy: 'user-owner',
  createdAt: '2026-12-27T11:00:00.000Z',
};

function buttonTag(html: string, label: string): string {
  const idx = html.indexOf(`>${label}</button>`);
  assert.ok(idx >= 0, `button "${label}" not found`);
  return html.slice(html.lastIndexOf('<button', idx), idx + 1);
}

// ----- Threads ---------------------------------------------------------------

function threadsProps(overrides: Partial<ThreadsViewProps> = {}): ThreadsViewProps {
  const noop = async () => true;
  return {
    threads: [openThread, resolvedThread],
    loading: false,
    error: null,
    onRetry: () => undefined,
    canBuild: true,
    yardArchived: false,
    members,
    deliverables: [deliverable],
    currentUserId: 'user-builder',
    selectedId: null,
    detail: null,
    detailLoading: false,
    detailError: null,
    onRetryDetail: () => undefined,
    onSelect: () => undefined,
    onBack: () => undefined,
    onCreate: noop,
    onComment: noop,
    onSetResolved: noop,
    ...overrides,
  };
}

describe('ThreadsView', () => {
  it('lists threads with status, deliverable, author and reply count', () => {
    const html = renderToStaticMarkup(createElement(ThreadsView, threadsProps()));
    assert.ok(html.includes('Should exports wait for signed URLs?'));
    assert.ok(html.includes('Which document kinds do we keep?'));
    assert.ok(html.includes('>Open<'));
    assert.ok(html.includes('>Resolved<'));
    assert.ok(html.includes('>Work object backend<'));
    assert.ok(html.includes('Opened by Ada Builder · 1 reply'));
    assert.ok(html.includes('Opened by Ada Builder · 5 replies'));
    assert.ok(html.includes('2 threads'));
    assert.ok(!buttonTag(html, 'New thread').includes('disabled=""'));
  });

  it('disables New thread for reviewers and for archived yards with a reason', () => {
    const reviewer = renderToStaticMarkup(createElement(ThreadsView, threadsProps({ canBuild: false, currentUserId: 'user-reviewer' })));
    const reviewerBtn = buttonTag(reviewer, 'New thread');
    assert.ok(reviewerBtn.includes('disabled=""'));
    assert.ok(reviewerBtn.includes('title="Requires the builder role or above"'));

    const archived = renderToStaticMarkup(createElement(ThreadsView, threadsProps({ yardArchived: true })));
    const archivedBtn = buttonTag(archived, 'New thread');
    assert.ok(archivedBtn.includes('disabled=""'));
    assert.ok(archivedBtn.includes('title="Restore the yard to make changes"'));
  });

  it('shows an empty state when the yard has no threads', () => {
    const html = renderToStaticMarkup(createElement(ThreadsView, threadsProps({ threads: [] })));
    assert.ok(html.includes('No threads yet'));
  });

  it('renders a resolved thread detail: comments, truncation note, linked decision, and no composer', () => {
    const detail: ThreadDetail = {
      thread: resolvedThread,
      comments: [
        { id: 'c-4', threadId: resolvedThread.id, authorUserId: 'user-sup', body: 'comment 4', createdAt: '2026-12-27T11:20:00.000Z' },
        { id: 'c-5', threadId: resolvedThread.id, authorUserId: 'user-builder', body: 'comment 5', createdAt: '2026-12-27T11:25:00.000Z' },
      ],
      decisions: [decision],
    };
    const html = renderToStaticMarkup(
      createElement(ThreadsView, threadsProps({ selectedId: resolvedThread.id, detail }))
    );
    assert.ok(html.includes('Which document kinds do we keep?'));
    assert.ok(html.includes('comment 4') && html.includes('comment 5'));
    assert.ok(html.includes('Showing the newest 2 of 5 replies.'));
    assert.ok(html.includes('This thread is resolved. Reopen it to add comments.'));
    assert.ok(html.includes('Linked decisions'));
    assert.ok(html.includes('Use signed URLs for exports'));
    assert.ok(html.includes('>Active<'));
    assert.ok(html.includes('Reopen thread'));
    assert.ok(!html.includes('Post reply'));
    assert.ok(html.includes('Resolved by Sam Supervisor'));
  });

  it('lets a builder reply on an open thread; reviewers see the role notice instead', () => {
    const detail: ThreadDetail = {
      thread: openThread,
      comments: [{ id: 'c-1', threadId: openThread.id, authorUserId: 'user-sup', body: 'Signed URLs look right.', createdAt: '2026-12-27T10:10:00.000Z' }],
      decisions: [],
    };
    const builder = renderToStaticMarkup(createElement(ThreadsView, threadsProps({ selectedId: openThread.id, detail })));
    assert.ok(builder.includes('Resolve thread'));
    assert.ok(builder.includes('Signed URLs look right.'));
    assert.ok(builder.includes('Post reply'));
    assert.ok(builder.includes('Add to the discussion…'));

    const reviewerDetail: ThreadDetail = {
      thread: openThread,
      comments: [],
      decisions: [],
    };
    const reviewer = renderToStaticMarkup(
      createElement(ThreadsView, threadsProps({ selectedId: openThread.id, detail: reviewerDetail, canBuild: false, currentUserId: 'user-reviewer' }))
    );
    assert.ok(reviewer.includes('Replying requires the builder role or above.'));
    assert.ok(!reviewer.includes('Post reply'));
    assert.ok(!reviewer.includes('Resolve thread'));
    assert.ok(reviewer.includes('No replies yet.'));
  });
});

// ----- Documents -------------------------------------------------------------

const docSummary: DocumentSummary = {
  id: 'doc-1',
  yardId: 'yard-1',
  title: 'API contract — work objects',
  kind: 'api',
  version: 3,
  createdBy: 'user-builder',
  updatedBy: 'user-sup',
  createdAt: '2026-12-27T09:00:00.000Z',
  updatedAt: '2026-12-27T12:00:00.000Z',
};

const docDetail: DocumentDetail = {
  document: {
    ...docSummary,
    version: 4,
    body: 'POST /yards/:yardId/threads opens a thread.\nPATCH /documents/:id needs If-Match.',
  },
  versions: [
    { version: 4, title: 'API contract — work objects', kind: 'api', createdBy: 'user-builder', createdAt: '2026-12-27T12:10:00.000Z' },
    { version: 3, title: 'API contract — work objects', kind: 'api', createdBy: 'user-sup', createdAt: '2026-12-27T12:00:00.000Z' },
    { version: 2, title: 'API contract — work objects', kind: 'architecture', createdBy: 'user-builder', createdAt: '2026-12-27T11:00:00.000Z' },
    { version: 1, title: 'Work objects API', kind: 'api', createdBy: 'user-builder', createdAt: '2026-12-27T09:00:00.000Z' },
  ],
};

function documentsProps(overrides: Partial<DocumentsViewProps> = {}): DocumentsViewProps {
  return {
    documents: [docSummary],
    loading: false,
    error: null,
    onRetry: () => undefined,
    canBuild: true,
    yardArchived: false,
    members,
    selectedId: null,
    detail: null,
    detailLoading: false,
    detailError: null,
    onRetryDetail: () => undefined,
    onSelect: () => undefined,
    onBack: () => undefined,
    onCreate: async () => true,
    onSave: async () => null,
    onLoadVersion: async () => null,
    ...overrides,
  };
}

describe('DocumentsView', () => {
  it('lists documents with kind label, version chip and last editor', () => {
    const html = renderToStaticMarkup(
      createElement(DocumentsView, documentsProps({
        documents: [docSummary, { ...docSummary, id: 'doc-2', title: 'Runbook — restore a yard', kind: 'runbook', version: 1, updatedBy: 'user-builder' }],
      }))
    );
    assert.ok(html.includes('API contract — work objects'));
    assert.ok(html.includes('Runbook — restore a yard'));
    assert.ok(html.includes('>API<'));
    assert.ok(html.includes('>Runbook<'));
    assert.ok(html.includes('>v3<'));
    assert.ok(html.includes('Updated by Sam Supervisor'));
    assert.ok(html.includes('Updated by Ada Builder'));
    assert.ok(html.includes('2 documents'));
    assert.ok(!buttonTag(html, 'New document').includes('disabled=""'));
  });

  it('shows the empty state and a disabled New document button for reviewers', () => {
    const empty = renderToStaticMarkup(createElement(DocumentsView, documentsProps({ documents: [], canBuild: false })));
    assert.ok(empty.includes('No documents yet'));
    const btn = buttonTag(empty, 'New document');
    assert.ok(btn.includes('disabled=""'));
    assert.ok(btn.includes('title="Requires the builder role or above"'));
    const archived = renderToStaticMarkup(createElement(DocumentsView, documentsProps({ documents: [], yardArchived: true })));
    assert.ok(buttonTag(archived, 'New document').includes('title="Restore the yard to make changes"'));
  });

  it('renders a document detail with body and full version history', () => {
    const html = renderToStaticMarkup(createElement(DocumentsView, documentsProps({ selectedId: 'doc-1', detail: docDetail })));
    assert.ok(html.includes('API contract — work objects'));
    assert.ok(html.includes('POST /yards/:yardId/threads opens a thread.'));
    assert.ok(html.includes('PATCH /documents/:id needs If-Match.'));
    assert.ok(html.includes('Created by Ada Builder'));
    assert.ok(html.includes('Updated by Sam Supervisor'));
    assert.ok(html.includes('>v4<') && html.includes('>v3<') && html.includes('>v2<') && html.includes('>v1<'));
    assert.ok(html.includes('>Current<'));
    assert.ok(html.includes('Version history'));
    assert.ok(html.includes('Work objects API'));
    assert.ok(!html.includes('Showing the newest'));
    const edit = buttonTag(html, 'Edit document');
    assert.ok(!edit.includes('disabled=""'));
    assert.ok(!html.includes('Save changes'));
  });

  it('disables editing for reviewers and archived yards with a reason', () => {
    const reviewer = renderToStaticMarkup(
      createElement(DocumentsView, documentsProps({ selectedId: 'doc-1', detail: docDetail, canBuild: false }))
    );
    const btn = buttonTag(reviewer, 'Edit document');
    assert.ok(btn.includes('disabled=""'));
    assert.ok(btn.includes('title="Requires the builder role or above"'));
    const archived = renderToStaticMarkup(
      createElement(DocumentsView, documentsProps({ selectedId: 'doc-1', detail: docDetail, yardArchived: true }))
    );
    assert.ok(buttonTag(archived, 'Edit document').includes('title="Restore the yard to make changes"'));
  });

  it('notes when older versions are outside the newest-50 window', () => {
    const many: DocumentDetail = {
      document: { ...docDetail.document, version: 60 },
      versions: Array.from({ length: 50 }, (_, i) => ({
        version: 60 - i,
        title: docDetail.document.title,
        kind: docDetail.document.kind,
        createdBy: 'user-builder',
        createdAt: '2026-12-27T12:00:00.000Z',
      })),
    };
    const html = renderToStaticMarkup(createElement(DocumentsView, documentsProps({ selectedId: 'doc-1', detail: many })));
    assert.ok(html.includes('Showing the newest 50 of 60 versions.'));
    assert.ok(!html.includes('>v10<'));
    assert.ok(html.includes('>v11<'));
  });
});

// ----- Decisions -------------------------------------------------------------

function decisionsProps(overrides: Partial<DecisionsViewProps> = {}): DecisionsViewProps {
  return {
    decisions: [
      decision,
      {
        ...decision,
        id: 'dec-old',
        title: 'Proxy exports through the API',
        rationale: 'Simplest thing that works for now.',
        status: 'superseded',
        supersedesId: 'dec-ancient',
        supersedesTitle: 'Ship with a proxy',
        supersededById: 'dec-1',
        supersededByTitle: 'Use signed URLs for exports',
        sourceThreadTitle: null,
        sourceThreadId: null,
      },
    ],
    threads: [openThread],
    loading: false,
    error: null,
    onRetry: () => undefined,
    canBuild: true,
    yardArchived: false,
    members,
    deliverables: [deliverable],
    onRecord: async () => true,
    ...overrides,
  };
}

describe('DecisionsView', () => {
  it('renders active and superseded decisions with their relations', () => {
    const html = renderToStaticMarkup(createElement(DecisionsView, decisionsProps()));
    assert.ok(html.includes('Use signed URLs for exports'));
    assert.ok(html.includes('Proxy exports through the API'));
    assert.ok(html.includes('>Active<'));
    assert.ok(html.includes('>Superseded<'));
    assert.ok(html.includes('Supersedes'));
    assert.ok(html.includes('Superseded by'));
    assert.ok(html.includes('From thread'));
    assert.ok(html.includes('Should exports wait for signed URLs?'));
    assert.ok(html.includes('Recorded by Grace Owner'));
    assert.ok(html.includes('2 decisions'));
    assert.ok(!buttonTag(html, 'Record decision').includes('disabled=""'));
  });

  it('shows the empty state and locks recording for reviewers and archived yards', () => {
    const empty = renderToStaticMarkup(createElement(DecisionsView, decisionsProps({ decisions: [], canBuild: false })));
    assert.ok(empty.includes('No decisions yet'));
    const btn = buttonTag(empty, 'Record decision');
    assert.ok(btn.includes('disabled=""'));
    assert.ok(btn.includes('title="Requires the builder role or above"'));
    const archived = renderToStaticMarkup(createElement(DecisionsView, decisionsProps({ decisions: [], yardArchived: true })));
    assert.ok(buttonTag(archived, 'Record decision').includes('title="Restore the yard to make changes"'));
  });
});

// ----- Reviews ---------------------------------------------------------------

function review(overrides: Partial<Review> = {}): Review {
  return {
    id: 'rev-1',
    yardId: 'yard-1',
    title: 'Review: document versioning',
    summary: 'Please check the If-Match conflict path before we ship.',
    status: 'requested',
    deliverableId: 'del-1',
    deliverableTitle: 'Work object backend',
    requestedBy: 'user-builder',
    decidedBy: null,
    decidedAt: null,
    decisionNote: null,
    createdAt: '2026-12-27T10:00:00.000Z',
    commentCount: 1,
    ...overrides,
  };
}

function reviewsProps(overrides: Partial<ReviewsViewProps> = {}): ReviewsViewProps {
  return {
    reviews: [review()],
    loading: false,
    error: null,
    onRetry: () => undefined,
    role: 'supervisor',
    canBuild: true,
    yardArchived: false,
    members,
    deliverables: [deliverable],
    currentUserId: 'user-sup',
    selectedId: null,
    detail: null,
    detailLoading: false,
    detailError: null,
    onRetryDetail: () => undefined,
    onSelect: () => undefined,
    onBack: () => undefined,
    onCreate: async () => true,
    onComment: async () => true,
    onDecide: async () => true,
    ...overrides,
  };
}

describe('ReviewsView', () => {
  it('lists reviews with status chips, requester and comment count', () => {
    const html = renderToStaticMarkup(
      createElement(ReviewsView, reviewsProps({
        reviews: [
          review(),
          review({ id: 'rev-2', title: 'Review: evidence gates', status: 'approved', decidedBy: 'user-owner', decidedAt: '2026-12-27T11:00:00.000Z', commentCount: 3 }),
          review({ id: 'rev-3', title: 'Review: archive flow', status: 'changes_requested', decidedBy: 'user-owner', decidedAt: '2026-12-27T11:10:00.000Z', commentCount: 0 }),
        ],
      }))
    );
    assert.ok(html.includes('Review: document versioning'));
    assert.ok(html.includes('Review: evidence gates'));
    assert.ok(html.includes('Review: archive flow'));
    assert.ok(html.includes('>Requested<'));
    assert.ok(html.includes('>Approved<'));
    assert.ok(html.includes('>Changes requested<'));
    assert.ok(html.includes('Requested by Ada Builder · 1 comment'));
    assert.ok(html.includes('Requested by Ada Builder · 3 comments'));
    assert.ok(html.includes('3 reviews'));
  });

  it('shows the empty state and locks requesting for reviewers and archived yards', () => {
    const empty = renderToStaticMarkup(createElement(ReviewsView, reviewsProps({ reviews: [], role: 'reviewer', canBuild: false, currentUserId: 'user-reviewer' })));
    assert.ok(empty.includes('No reviews yet'));
    const btn = buttonTag(empty, 'Request review');
    assert.ok(btn.includes('disabled=""'));
    assert.ok(btn.includes('title="Requires the builder role or above"'));
    const archived = renderToStaticMarkup(createElement(ReviewsView, reviewsProps({ reviews: [], yardArchived: true })));
    assert.ok(buttonTag(archived, 'Request review').includes('title="Restore the yard to make changes"'));
  });

  it('gives a supervisor who did not request the review the Approve and Request changes controls', () => {
    const detail: ReviewDetail = {
      review: review(),
      comments: [{ id: 'rc-1', reviewId: 'rev-1', authorUserId: 'user-builder', body: 'Ready for a look.', createdAt: '2026-12-27T10:05:00.000Z' }],
    };
    const html = renderToStaticMarkup(
      createElement(ReviewsView, reviewsProps({ selectedId: 'rev-1', detail, role: 'supervisor', currentUserId: 'user-sup' }))
    );
    assert.ok(html.includes('Review: document versioning'));
    assert.ok(html.includes('Please check the If-Match conflict path before we ship.'));
    assert.ok(html.includes('Ready for a look.'));
    assert.ok(html.includes('Decision'));
    assert.ok(html.includes('Approve'));
    assert.ok(html.includes('Request changes'));
    assert.ok(html.includes('Optional note for the requester…'));
    assert.ok(html.includes('Post comment'));
    assert.ok(html.includes('Requested by Ada Builder'));
  });

  it('blocks self-decision by a supervisor requester, and lets an admin requester decide', () => {
    const detail: ReviewDetail = { review: review({ requestedBy: 'user-sup' }), comments: [] };
    const selfBlocked = renderToStaticMarkup(
      createElement(ReviewsView, reviewsProps({ selectedId: 'rev-1', detail, role: 'supervisor', currentUserId: 'user-sup' }))
    );
    assert.ok(selfBlocked.includes('You requested this review — an owner, admin or another supervisor has to decide it.'));
    assert.ok(!selfBlocked.includes('>Approve<'));
    assert.ok(!selfBlocked.includes('Request changes'));

    const adminReq = renderToStaticMarkup(
      createElement(ReviewsView, reviewsProps({ selectedId: 'rev-1', detail, role: 'admin', currentUserId: 'user-sup' }))
    );
    assert.ok(adminReq.includes('>Approve<'));
  });

  it('tells reviewers only supervisors can decide, and builders that comments need the builder role', () => {
    const detail: ReviewDetail = { review: review(), comments: [] };
    const reviewer = renderToStaticMarkup(
      createElement(ReviewsView, reviewsProps({ selectedId: 'rev-1', detail, role: 'reviewer', canBuild: false, currentUserId: 'user-reviewer' }))
    );
    assert.ok(reviewer.includes('Only supervisors, admins and owners can decide a review.'));
    assert.ok(reviewer.includes('Comments require the builder role or above.'));
    assert.ok(!reviewer.includes('>Approve<'));
  });

  it('shows the outcome and closes comments once a review is decided', () => {
    const approved: ReviewDetail = {
      review: review({
        status: 'approved',
        decidedBy: 'user-owner',
        decidedAt: '2026-12-27T11:00:00.000Z',
        decisionNote: 'Conflict path looks right.',
      }),
      comments: [{ id: 'rc-1', reviewId: 'rev-1', authorUserId: 'user-builder', body: 'Ready for a look.', createdAt: '2026-12-27T10:05:00.000Z' }],
    };
    const html = renderToStaticMarkup(
      createElement(ReviewsView, reviewsProps({ selectedId: 'rev-1', detail: approved, role: 'owner', currentUserId: 'user-owner' }))
    );
    assert.ok(html.includes('Approved by Grace Owner'));
    assert.ok(html.includes('“Conflict path looks right.”'));
    assert.ok(html.includes('This review is decided — comments are closed.'));
    assert.ok(!html.includes('>Approve<'));
    assert.ok(!html.includes('Post comment'));
    assert.ok(html.includes('Ready for a look.'));

    const changes: ReviewDetail = {
      review: review({
        id: 'rev-3',
        status: 'changes_requested',
        decidedBy: 'user-owner',
        decidedAt: '2026-12-27T11:10:00.000Z',
        decisionNote: 'Add a test for stale versions.',
        commentCount: 4,
      }),
      comments: [],
    };
    const html2 = renderToStaticMarkup(
      createElement(ReviewsView, reviewsProps({ selectedId: 'rev-3', detail: changes, role: 'owner', currentUserId: 'user-owner' }))
    );
    assert.ok(html2.includes('Changes requested by Grace Owner'));
    assert.ok(html2.includes('“Add a test for stale versions.”'));
    assert.ok(html2.includes('Showing the newest 0 of 4 comments.'));
    assert.ok(html2.includes('This review is decided — comments are closed.'));
  });
});

// ----- describe: verbs and error titles --------------------------------------

function ev(verb: string, payload: Record<string, unknown>): LogbookEvent {
  return {
    id: 1,
    orgId: 'org-1',
    yardId: 'yard-1',
    actorUserId: 'user-builder',
    actorAgentSlug: null,
    verb,
    subjectType: 'thread',
    subjectId: 'subj-1',
    payload,
    createdAt: '2026-12-27T10:00:00.000Z',
  };
}

describe('Wardroom describe mappings', () => {
  it('describes all twelve work-object verbs', () => {
    const cases: Array<[string, Record<string, unknown>, string, string, string]> = [
      ['thread.created', { title: 'Signed URLs?', deliverableTitle: 'Work object backend' }, 'Thread opened', '“Signed URLs?” · on Work object backend', 'neutral'],
      ['thread.comment_added', { title: 'Signed URLs?' }, 'Thread reply', '“Signed URLs?”', 'neutral'],
      ['thread.resolved', { title: 'Signed URLs?' }, 'Thread resolved', '“Signed URLs?”', 'ok'],
      ['thread.reopened', { title: 'Signed URLs?' }, 'Thread reopened', '“Signed URLs?”', 'warn'],
      ['document.created', { title: 'API contract', kind: 'api', version: 1 }, 'Document created', '“API contract” · API · v1', 'neutral'],
      ['document.updated', { title: 'API contract', version: 2, fields: ['body', 'title'] }, 'Document updated', '“API contract” · v2 · Changed body, title', 'neutral'],
      ['decision.recorded', { title: 'Use signed URLs', deliverableTitle: 'Exports', sourceThreadTitle: 'Signed URLs?', supersedesTitle: 'Proxy exports' }, 'Decision recorded', '“Use signed URLs” · Exports · from thread “Signed URLs?” · supersedes “Proxy exports”', 'neutral'],
      ['decision.superseded', { title: 'Proxy exports', supersededByTitle: 'Use signed URLs' }, 'Decision superseded', '“Proxy exports” · by “Use signed URLs”', 'warn'],
      ['review.requested', { title: 'Review: SDK', deliverableTitle: 'SDK' }, 'Review requested', '“Review: SDK” · on SDK', 'warn'],
      ['review.comment_added', { title: 'Review: SDK' }, 'Review comment added', '“Review: SDK”', 'neutral'],
      ['review.approved', { title: 'Review: SDK', note: 'Looks good' }, 'Review approved', '“Review: SDK” · Note: Looks good', 'ok'],
      ['review.changes_requested', { title: 'Review: SDK', note: 'Add tests' }, 'Changes requested', '“Review: SDK” · Note: Add tests', 'warn'],
    ];
    for (const [verb, payload, title, detail, tone] of cases) {
      const desc = describeEvent(ev(verb, payload));
      assert.equal(desc.title, title, verb);
      assert.equal(desc.detail, detail, verb);
      assert.equal(desc.tone, tone, verb);
    }
  });

  it('titles the new Wardroom error codes', () => {
    const code = (c: string, status = 422) => errorTitle({ status, code: c });
    assert.equal(code('thread_resolved'), 'Thread is resolved');
    assert.equal(code('review_decided'), 'Review is decided');
    assert.equal(code('decision_already_superseded'), 'Decision already superseded');
    assert.equal(code('invalid_reference'), 'Reference not in this yard');
    assert.equal(code('version_conflict', 409), 'Conflict — something changed');
    assert.equal(code('already_decided', 409), 'Review already decided');
    assert.equal(code('precondition_required'), 'Action not allowed yet');
    assert.equal(code('yard_archived'), 'Yard archived');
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
      headers: { 'content-type': 'application/json', 'x-request-id': 'req-wardroom-1234' },
    });
  }) as typeof fetch;
  return calls;
}

describe('Wardroom api client', () => {
  it('creates threads and posts comments with CSRF and JSON body', async () => {
    setMockCookie('sy_csrf=csrf-w1');
    const calls = stubFetch({ thread: { id: 'thr-1', title: 'T' } });
    await api.createThread('yard-1', { title: 'T', body: 'B', deliverableId: 'del-1' });
    assert.equal(calls[0]!.url, '/api/v1/yards/yard-1/threads');
    assert.equal(calls[0]!.method, 'POST');
    assert.equal(calls[0]!.body, JSON.stringify({ title: 'T', body: 'B', deliverableId: 'del-1' }));
    assert.equal(calls[0]!.headers['x-csrf-token'], 'csrf-w1');

    const commentCalls = stubFetch({ comment: { id: 'c-1' } });
    await api.addThreadComment('thr-1', { body: 'hello' });
    assert.equal(commentCalls[0]!.url, '/api/v1/threads/thr-1/comments');
    assert.equal(commentCalls[0]!.method, 'POST');
    assert.equal(commentCalls[0]!.body, JSON.stringify({ body: 'hello' }));
    void calls;
  });

  it('resolves and reopens threads with body-less POSTs', async () => {
    setMockCookie('sy_csrf=csrf-w2');
    const calls = stubFetch({ thread: { id: 'thr-1', status: 'resolved' } });
    await api.resolveThread('thr-1');
    await api.reopenThread('thr-1');
    assert.equal(calls[0]!.url, '/api/v1/threads/thr-1/resolve');
    assert.equal(calls[0]!.method, 'POST');
    assert.equal(calls[0]!.body, undefined);
    assert.equal(calls[1]!.url, '/api/v1/threads/thr-1/reopen');
    assert.equal(calls[1]!.body, undefined);
  });

  it('builds thread and document list queries, skipping unset filters', async () => {
    const calls = stubFetch({ threads: [], documents: [], decisions: [], reviews: [] });
    await api.listThreads('yard-1', { limit: 10, status: 'open', deliverableId: 'del-1' });
    await api.listThreads('yard-1');
    await api.listDocuments('yard-1', { kind: 'runbook' });
    await api.listDecisions('yard-1', { status: 'active', deliverableId: 'del-1' });
    await api.listReviews('yard-1', { limit: 20, status: 'requested' });
    assert.equal(calls[0]!.url, '/api/v1/yards/yard-1/threads?limit=10&status=open&deliverableId=del-1');
    assert.equal(calls[1]!.url, '/api/v1/yards/yard-1/threads');
    assert.equal(calls[2]!.url, '/api/v1/yards/yard-1/documents?kind=runbook');
    assert.equal(calls[3]!.url, '/api/v1/yards/yard-1/decisions?status=active&deliverableId=del-1');
    assert.equal(calls[4]!.url, '/api/v1/yards/yard-1/reviews?limit=20&status=requested');
  });

  it('loads a document version and sends If-Match on document updates', async () => {
    setMockCookie('sy_csrf=csrf-w3');
    const calls = stubFetch({ version: { version: 2, body: 'old' } });
    const res = await api.documentVersion('doc-1', 2);
    assert.equal(calls[0]!.url, '/api/v1/documents/doc-1/versions/2');
    assert.equal(calls[0]!.method, 'GET');
    assert.equal(res.version.version, 2);

    const updateCalls = stubFetch({ document: { id: 'doc-1', version: 4 } });
    await api.updateDocument('doc-1', 3, { body: 'new body' });
    assert.equal(updateCalls[0]!.url, '/api/v1/documents/doc-1');
    assert.equal(updateCalls[0]!.method, 'PATCH');
    assert.equal(updateCalls[0]!.headers['if-match'], '"v3"');
    assert.equal(updateCalls[0]!.headers['x-csrf-token'], 'csrf-w3');
    assert.equal(updateCalls[0]!.body, JSON.stringify({ body: 'new body' }));
  });

  it('records decisions and decides reviews with the expected bodies', async () => {
    setMockCookie('sy_csrf=csrf-w4');
    const calls = stubFetch({ decision: { id: 'dec-1' }, review: { id: 'rev-1' }, comment: { id: 'rc-1' } });
    await api.recordDecision('yard-1', { title: 'D', rationale: 'Because.', threadId: 'thr-1' });
    await api.decideReview('rev-1', { decision: 'approved', note: 'LGTM' });
    await api.addReviewComment('rev-1', { body: 'nice' });
    await api.createReview('yard-1', { title: 'Review: X', summary: 'Look here', deliverableId: 'del-1' });
    assert.equal(calls[0]!.url, '/api/v1/yards/yard-1/decisions');
    assert.equal(calls[0]!.body, JSON.stringify({ title: 'D', rationale: 'Because.', threadId: 'thr-1' }));
    assert.equal(calls[1]!.url, '/api/v1/reviews/rev-1/decision');
    assert.equal(calls[1]!.body, JSON.stringify({ decision: 'approved', note: 'LGTM' }));
    assert.equal(calls[2]!.url, '/api/v1/reviews/rev-1/comments');
    assert.equal(calls[3]!.url, '/api/v1/yards/yard-1/reviews');
    assert.equal(calls[3]!.body, JSON.stringify({ title: 'Review: X', summary: 'Look here', deliverableId: 'del-1' }));
  });

  it('reads thread, review and document details', async () => {
    const calls = stubFetch({ thread: {}, comments: [], decisions: [] });
    await api.threadDetail('thr-1');
    await api.reviewDetail('rev-1');
    await api.documentDetail('doc-1');
    await api.createDocument('yard-1', { title: 'D', kind: 'note', body: 'B' });
    assert.equal(calls[0]!.url, '/api/v1/threads/thr-1');
    assert.equal(calls[1]!.url, '/api/v1/reviews/rev-1');
    assert.equal(calls[2]!.url, '/api/v1/documents/doc-1');
    assert.equal(calls[3]!.url, '/api/v1/yards/yard-1/documents');
    assert.equal(calls[3]!.method, 'POST');
  });
});
