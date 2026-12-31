import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DeliverablesTab } from '../src/features/yard/DeliverablesTab.tsx';
import { YardControls } from '../src/features/yard/YardControls.tsx';
import {
  REVIEW_STATE_LABEL,
  REVIEW_STATE_TONE,
  YARD_STATUS_ACTION,
  YARD_STATUS_HINT,
  YARD_STATUS_TONE,
  describeEvent,
  errorTitle,
} from '../src/lib/describe.ts';
import { ToastProvider } from '../src/state/toast.tsx';
import type {
  Agent,
  Deliverable,
  Evidence,
  LogbookEvent,
  Member,
  Yard,
} from '../src/lib/types.ts';

const yard: Yard = {
  id: 'yard-1',
  orgId: 'org-1',
  slug: 'proppulse-ai',
  name: 'PropPulse AI',
  productBrief: 'AI deal underwriting for independent real-estate brokers.',
  status: 'launched',
  version: 4,
  archivedAt: null,
  createdBy: 'user-owner',
  createdAt: '2026-12-20T09:00:00.000Z',
  updatedAt: '2026-12-27T02:00:00.000Z',
};

const archivedYard: Yard = {
  ...yard,
  archivedAt: '2026-12-27T03:00:00.000Z',
  version: 5,
};

const members: Member[] = [
  { userId: 'user-owner', email: 'grace@test.local', name: 'Grace Owner', role: 'owner', joinedAt: '2026-12-20T09:00:00.000Z' },
  { userId: 'user-builder', email: 'ada@test.local', name: 'Ada Builder', role: 'builder', joinedAt: '2026-12-21T09:00:00.000Z' },
];

function makeDeliverable(overrides: Partial<Deliverable> = {}): Deliverable {
  return {
    id: 'del-1',
    yardId: 'yard-1',
    position: 0,
    title: 'Shipproof harness',
    status: 'scoped',
    version: 2,
    contract: {
      domainConstraint: 'CI only touches platform and web',
      architecturalBoundary: 'No root app changes',
      definitionOfDone: 'Docs check, tests, and bench smoke pass',
    },
    stages: [
      { id: 'st-1', deliverableId: 'del-1', position: 0, title: 'Write CI workflow', completed: false, completedAt: null },
      { id: 'st-2', deliverableId: 'del-1', position: 1, title: 'Run local replica', completed: false, completedAt: null },
    ],
    sourceRunId: null,
    archivedAt: null,
    owner: null,
    dependsOn: [],
    blockedBy: [],
    blocked: false,
    blocks: [],
    reviewState: 'not_in_review',
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:05:00.000Z',
    ...overrides,
  };
}

const auditAgent: Agent = {
  slug: 'auditor',
  name: 'Auditor',
  kind: 'reviewer',
  capabilities: ['audit-deliverable'],
  defaultMode: 'audit-deliverable',
  enabled: true,
  version: '1.0.0',
  tools: ['read:yard', 'read:deliverable', 'read:evidence'],
  source: 'builtin',
  reviewStatus: 'approved',
};

const noop = () => undefined;

function renderTab(opts: {
  deliverables: Deliverable[];
  archivedDeliverables?: Deliverable[];
  archivedTotal?: number;
  evidence?: Evidence[];
  canBuild?: boolean;
  yardArchived?: boolean;
  members?: Member[];
  page?: Partial<{ limit: number; total: number; returned: number; nextAfter: number | null }>;
}) {
  const archivedDeliverables = opts.archivedDeliverables ?? [];
  return renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(DeliverablesTab, {
        yardId: 'yard-1',
        deliverables: opts.deliverables,
        archivedDeliverables,
        archivedTotal: opts.archivedTotal ?? archivedDeliverables.length,
        page: {
          limit: opts.page?.limit ?? 50,
          after: null,
          returned: opts.page?.returned ?? opts.deliverables.length,
          total: opts.page?.total ?? opts.deliverables.length,
          nextAfter: opts.page?.nextAfter ?? null,
        },
        loadingMore: false,
        onLoadMore: noop,
        yardArchived: opts.yardArchived ?? false,
        evidence: opts.evidence ?? [],
        canBuild: opts.canBuild ?? true,
        agents: [auditAgent],
        aiAvailable: true,
        members: opts.members ?? members,
        selectedId: opts.deliverables[0]?.id ?? archivedDeliverables[0]?.id ?? null,
        onSelect: noop,
        onLocalChange: noop,
        onChanged: noop,
        onOpenNew: noop,
        onOpenDraft: noop,
      })
    )
  );
}

function renderControls(opts: { yard: Yard; canBuild: boolean; canAdmin: boolean }) {
  return renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(YardControls, {
        yard: opts.yard,
        canBuild: opts.canBuild,
        canAdmin: opts.canAdmin,
        onYardChange: noop,
        onChanged: noop,
      })
    )
  );
}

describe('Yard scope, ownership, dependencies and stage editing (M2.1b)', () => {
  it('explains blocked deliverables on the row, in the tab summary and on the detail', () => {
    const foundation = makeDeliverable({ id: 'del-base', title: 'Foundation schema', status: 'scoped' });
    const blocked = makeDeliverable({
      id: 'del-2',
      position: 1,
      title: 'Checkout API',
      status: 'executing',
      blocked: true,
      blockedBy: [{ id: 'del-base', title: 'Foundation schema', status: 'scoped' }],
    });
    const html = renderTab({ deliverables: [blocked, foundation] });
    assert.match(html, /1 deliverable is blocked by unfinished dependencies/);
    assert.match(html, /Checkout API<\/span> — waiting on Foundation schema \(Scoped\)/);
    assert.match(html, /never stop a lifecycle move/);
    assert.match(html, /Blocked — waiting on Foundation schema \(Scoped\)/);
    assert.match(html, /Dependencies are informative: they explain what is outstanding and never stop a lifecycle move\./);
  });

  it('shows ownership read-only for reviewers and as a member picker for builders', () => {
    const owned = makeDeliverable({
      owner: { userId: 'user-owner', name: 'Grace Owner', email: 'grace@test.local' },
    });
    const builderHtml = renderTab({ deliverables: [owned], canBuild: true });
    assert.match(builderHtml, /id="owner-select-del-1"/);
    assert.match(builderHtml, /<option value="">Unassigned<\/option>/);
    assert.match(builderHtml, /Grace Owner \(owner\)/);
    assert.match(builderHtml, /Ada Builder \(builder\)/);
    assert.match(builderHtml, /A responsibility label pointing at an organization member — it grants no permissions\./);

    const reviewerHtml = renderTab({ deliverables: [owned], canBuild: false });
    assert.doesNotMatch(reviewerHtml, /id="owner-select-del-1"/);
    assert.match(reviewerHtml, /Grace Owner/);
    assert.match(reviewerHtml, /grace@test\.local/);
    assert.match(reviewerHtml, /A responsibility label pointing at an organization member — it grants no permissions\./);
  });

  it('renders archived deliverables read-only under Archived with restore only for builders', () => {
    const archived = makeDeliverable({
      id: 'del-arch',
      position: 4,
      title: 'Legacy importer',
      status: 'checks_passing',
      version: 7,
      archivedAt: '2026-12-27T04:00:00.000Z',
    });
    const builderHtml = renderTab({ deliverables: [], archivedDeliverables: [archived], canBuild: true });
    assert.match(builderHtml, /Archived · 1/);
    assert.match(builderHtml, /Legacy importer/);
    assert.match(builderHtml, /Archived Dec 27, 2026/);
    assert.match(builderHtml, /Archived — read-only\./);
    assert.match(builderHtml, /Nothing was deleted\./);
    assert.match(builderHtml, /Restore deliverable/);
    assert.doesNotMatch(builderHtml, /Edit contract/);
    assert.doesNotMatch(builderHtml, /Edit stages/);
    assert.doesNotMatch(builderHtml, /Archive deliverable/);
    assert.match(builderHtml, /No active deliverables\. Restore one below or create a new one\./);

    const reviewerHtml = renderTab({ deliverables: [], archivedDeliverables: [archived], canBuild: false });
    assert.match(reviewerHtml, /Archived — read-only\./);
    assert.doesNotMatch(reviewerHtml, /Restore deliverable/);
  });

  it('makes an archived yard read-only and explains why creation is unavailable', () => {
    const html = renderTab({ deliverables: [makeDeliverable()], yardArchived: true });
    assert.match(html, /Yard archived — read-only\./);
    assert.match(html, /Restore the yard to make changes\./);
    assert.doesNotMatch(html, /Edit contract/);
    assert.doesNotMatch(html, /Edit stages/);
    assert.doesNotMatch(html, /Archive deliverable/);
    assert.doesNotMatch(html, /Verification gate/);

    const emptyHtml = renderTab({ deliverables: [], canBuild: true, yardArchived: true });
    assert.match(emptyHtml, /This yard is archived and has no deliverables\. Restore the yard to scope work\./);
    assert.doesNotMatch(emptyHtml, /New deliverable/);
    assert.doesNotMatch(emptyHtml, /Draft with AI/);
  });

  it('gates stage editing by role and lifecycle, and freezes dependencies after verification', () => {
    const scopedBuilder = renderTab({ deliverables: [makeDeliverable()], canBuild: true });
    assert.match(scopedBuilder, /Edit stages/);
    assert.match(scopedBuilder, /Archive deliverable/);
    assert.match(scopedBuilder, /No dependencies\.|Nothing — this deliverable is not waiting on another\./);

    const scopedReviewer = renderTab({ deliverables: [makeDeliverable()], canBuild: false });
    assert.doesNotMatch(scopedReviewer, /Edit stages/);
    assert.doesNotMatch(scopedReviewer, /Archive deliverable/);

    const verified = makeDeliverable({
      status: 'verified',
      version: 9,
      reviewState: 'closed',
      stages: [
        { id: 'st-1', deliverableId: 'del-1', position: 0, title: 'Write CI workflow', completed: true, completedAt: '2026-12-27T00:01:00.000Z' },
        { id: 'st-2', deliverableId: 'del-1', position: 1, title: 'Run local replica', completed: true, completedAt: '2026-12-27T00:02:00.000Z' },
      ],
    });
    const verifiedHtml = renderTab({ deliverables: [verified], canBuild: true });
    assert.doesNotMatch(verifiedHtml, /Edit stages/);
    assert.doesNotMatch(verifiedHtml, /Edit contract/);
    assert.match(verifiedHtml, /Stages are frozen after verification/);
    assert.match(verifiedHtml, /Dependency links are frozen after verification\./);
    assert.match(verifiedHtml, /Archive deliverable/);
    assert.match(verifiedHtml, /Closed/);

    const checks = makeDeliverable({ status: 'checks_passing', reviewState: 'evidence_on_record' });
    assert.match(renderTab({ deliverables: [checks], canBuild: true }), /Evidence on record/);
  });

  it('lists dependencies with statuses and blocking counts', () => {
    const d = makeDeliverable({
      dependsOn: [{ id: 'del-base', title: 'Foundation schema', status: 'verified' }],
      blocks: [{ id: 'del-3', title: 'Checkout API', status: 'scoped' }],
    });
    const html = renderTab({ deliverables: [d] });
    assert.match(html, /1 waiting · 1 blocking/);
    assert.match(html, /Depends on/);
    assert.match(html, /Foundation schema/);
    assert.match(html, /Blocks/);
    assert.match(html, /Checkout API/);
    assert.match(html, /Dependencies are informative: a deliverable reads as blocked while something it depends on is not yet verified/);
  });

  it('shows how many deliverables are shown, offers Show more, and labels truncated archive lists', () => {
    const paged = renderTab({ deliverables: [makeDeliverable()], page: { total: 120, returned: 1, nextAfter: 1 } });
    assert.match(paged, /Showing 1 of 120 deliverables/);
    assert.match(paged, /Show more/);

    const complete = renderTab({ deliverables: [makeDeliverable()], page: { total: 1, returned: 1, nextAfter: null } });
    assert.match(complete, /Showing 1 of 1 deliverable/);
    assert.doesNotMatch(complete, /Show more/);

    const archived = makeDeliverable({ id: 'del-arch', archivedAt: '2026-12-27T04:00:00.000Z' });
    const truncatedArchive = renderTab({
      deliverables: [makeDeliverable()],
      archivedDeliverables: [archived],
      archivedTotal: 60,
    });
    assert.match(truncatedArchive, /Archived · 60/);
    assert.match(truncatedArchive, /showing newest 1 of 60/);
  });

  it('renders yard controls with status, version and role-gated actions', () => {
    const builderAdmin = renderControls({ yard, canBuild: true, canAdmin: true });
    assert.match(builderAdmin, /Launched/);
    assert.match(builderAdmin, /Live for its users\. Regression work happens in refitting\./);
    assert.match(builderAdmin, /v4/);
    assert.match(builderAdmin, /Edit details/);
    assert.match(builderAdmin, /Move to refitting/);
    assert.match(builderAdmin, />Archive</);
    assert.doesNotMatch(builderAdmin, /Restore yard/);

    const dryDock = renderControls({ yard: { ...yard, status: 'in_dry_dock' }, canBuild: true, canAdmin: true });
    assert.match(dryDock, /In dry dock/);
    assert.match(dryDock, /Mark launched/);
    assert.match(dryDock, /Being scoped and built\. Nothing is live yet\./);

    const reviewer = renderControls({ yard, canBuild: false, canAdmin: false });
    assert.match(reviewer, /Edit details/);
    assert.ok((reviewer.match(/disabled=""/g) ?? []).length >= 3, 'all yard actions are disabled for reviewers');

    const archivedAdmin = renderControls({ yard: archivedYard, canBuild: true, canAdmin: true });
    assert.match(archivedAdmin, /Archived\./);
    assert.match(archivedAdmin, /This yard is read-only — nothing was deleted\. Restore it to make changes\./);
    assert.match(archivedAdmin, /Restore yard/);
    assert.doesNotMatch(archivedAdmin, /Edit details/);
    assert.doesNotMatch(archivedAdmin, /disabled=""/);

    const archivedReviewer = renderControls({ yard: archivedYard, canBuild: false, canAdmin: false });
    assert.match(archivedReviewer, /Restore yard/);
    assert.ok((archivedReviewer.match(/disabled=""/g) ?? []).length >= 1);
  });

  it('maps yard lifecycle, review states and new error codes to human labels', () => {
    assert.deepEqual(YARD_STATUS_ACTION, {
      in_dry_dock: 'Mark launched',
      launched: 'Move to refitting',
      refitting: 'Return to launched',
    });
    assert.equal(YARD_STATUS_TONE.in_dry_dock, 'neutral');
    assert.equal(YARD_STATUS_TONE.launched, 'ok');
    assert.equal(YARD_STATUS_TONE.refitting, 'warn');
    assert.match(YARD_STATUS_HINT.refitting, /Stays live/);
    assert.deepEqual(REVIEW_STATE_LABEL, {
      not_in_review: 'Not in review',
      awaiting_evidence: 'Awaiting evidence',
      evidence_on_record: 'Evidence on record',
      closed: 'Closed',
    });
    assert.equal(REVIEW_STATE_TONE.awaiting_evidence, 'warn');
    assert.equal(REVIEW_STATE_TONE.evidence_on_record, 'ok');

    const expected: Record<string, string> = {
      yard_archived: 'Yard archived',
      deliverable_archived: 'Deliverable archived',
      owner_not_member: 'Owner must be a member',
      dependency_cycle: 'Dependency cycle',
      dependency_invalid: 'Dependency not allowed',
      stage_limit_reached: 'Stage limit reached',
      stage_order_invalid: 'Stage order invalid',
      yard_deliverable_limit: 'Yard is at its deliverable limit',
      invalid_transition: 'Transition not allowed',
      invalid_status: 'Unknown status',
    };
    for (const [code, title] of Object.entries(expected)) {
      assert.equal(errorTitle({ status: 422, code }), title, code);
    }
  });

  it('describes the new logbook verbs for yard, deliverable, ownership, dependency and stage changes', () => {
    const ev = (verb: string, payload: Record<string, unknown>): LogbookEvent => ({
      id: 1,
      orgId: 'org-1',
      yardId: 'yard-1',
      verb,
      subjectType: verb.split('.')[0]!,
      subjectId: 'subj-1',
      actorUserId: 'user-owner',
      actorAgentSlug: null,
      payload,
      createdAt: '2026-12-27T02:00:00.000Z',
    });

    assert.deepEqual(describeEvent(ev('yard.updated', { fields: ['name', 'productBrief'], version: 5 })), {
      title: 'Yard updated',
      detail: 'Changed name, productBrief · v5',
      tone: 'neutral',
    });
    assert.deepEqual(describeEvent(ev('yard.status_changed', { from: 'in_dry_dock', to: 'launched', version: 6 })), {
      title: 'Yard moved to launched',
      detail: 'In dry dock → Launched · v6',
      tone: 'ok',
    });
    assert.equal(describeEvent(ev('yard.archived', { name: 'PropPulse AI', slug: 'proppulse-ai' })).title, 'Yard archived');
    assert.equal(describeEvent(ev('yard.archived', { name: 'PropPulse AI' })).tone, 'warn');
    assert.equal(describeEvent(ev('yard.restored', { name: 'PropPulse AI' })).title, 'Yard restored');
    assert.deepEqual(describeEvent(ev('deliverable.archived', { title: 'Legacy importer', dependenciesRemoved: 2 })), {
      title: 'Deliverable archived',
      detail: '“Legacy importer” · 2 dependencies removed',
      tone: 'warn',
    });
    assert.deepEqual(describeEvent(ev('deliverable.owner_changed', { deliverableTitle: 'Checkout API', ownerUserId: 'u-2', ownerName: 'Ada Builder' })), {
      title: 'Owner assigned',
      detail: 'Checkout API · to Ada Builder',
      tone: 'neutral',
    });
    assert.deepEqual(describeEvent(ev('deliverable.owner_changed', { deliverableTitle: 'Checkout API', ownerUserId: null })), {
      title: 'Owner cleared',
      detail: 'Checkout API',
      tone: 'neutral',
    });
    assert.equal(
      describeEvent(ev('deliverable.dependency_added', { deliverableTitle: 'Checkout API', dependsOnTitle: 'Foundation schema' })).detail,
      'Checkout API depends on Foundation schema'
    );
    assert.equal(
      describeEvent(ev('deliverable.dependency_removed', { deliverableTitle: 'Checkout API', dependsOnTitle: 'Foundation schema' })).detail,
      'Checkout API no longer depends on Foundation schema'
    );
    assert.deepEqual(describeEvent(ev('stage.added', { title: 'Load test', deliverableTitle: 'Checkout API' })), {
      title: 'Stage added',
      detail: 'Load test · Checkout API',
      tone: 'neutral',
    });
    assert.deepEqual(describeEvent(ev('stage.renamed', { from: 'Load test', to: 'Soak test' })), {
      title: 'Stage renamed',
      detail: 'Load test → Soak test',
      tone: 'neutral',
    });
    assert.deepEqual(describeEvent(ev('stage.removed', { title: 'Soak test', wasCompleted: true })), {
      title: 'Stage removed',
      detail: 'Soak test · was completed',
      tone: 'neutral',
    });
    assert.deepEqual(describeEvent(ev('stage.reordered', { order: ['B', 'A', 'C'] })), {
      title: 'Stages reordered',
      detail: 'B → A → C',
      tone: 'neutral',
    });
  });
});
