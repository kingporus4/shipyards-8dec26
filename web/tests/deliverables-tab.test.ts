import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DeliverablesTab } from '../src/features/yard/DeliverablesTab.tsx';
import { EvidenceCard } from '../src/features/yard/EvidenceCard.tsx';
import { ErrorState } from '../src/components/ui/States.tsx';
import { ApiError } from '../src/lib/api.ts';
import {
  APPROVAL_STATUS_LABEL,
  STATUS_TONE,
  describeEvent,
  errorTitle,
  formatGitHubMessage,
  githubStatusLabel,
  missingContractFields,
} from '../src/lib/describe.ts';
import { ToastProvider } from '../src/state/toast.tsx';
import type { Agent, Deliverable, Evidence } from '../src/lib/types.ts';

const baseDeliverable: Deliverable = {
  id: 'del-1',
  yardId: 'yard-1',
  position: 0,
  title: 'Shipproof harness',
  status: 'checks_passing',
  version: 3,
  contract: {
    domainConstraint: 'CI only touches platform and web',
    architecturalBoundary: 'No root app changes',
    definitionOfDone: 'Docs check, tests, and bench smoke pass',
  },
  stages: [
    { id: 'st-1', deliverableId: 'del-1', position: 0, title: 'Write CI workflow', completed: true, completedAt: '2026-12-27T00:00:00.000Z' },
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
};

const allStagesDone: Deliverable = {
  ...baseDeliverable,
  stages: baseDeliverable.stages.map((s) => ({ ...s, completed: true, completedAt: '2026-12-27T00:04:00.000Z' })),
};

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
  page?: Partial<{ limit: number; total: number; returned: number; nextAfter: number | null }>;
}) {
  const archivedDeliverables = opts.archivedDeliverables ?? [];
  const total = opts.page?.total ?? opts.deliverables.length;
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
          total,
          nextAfter: opts.page?.nextAfter ?? null,
        },
        loadingMore: false,
        onLoadMore: noop,
        yardArchived: opts.yardArchived ?? false,
        evidence: opts.evidence ?? [],
        canBuild: opts.canBuild ?? true,
        agents: [auditAgent],
        aiAvailable: true,
        members: [],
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

describe('DeliverablesTab & ErrorState rendering', () => {
  it('renders empty state with actions for builders and read-only copy for reviewers', () => {
    const builderHtml = renderTab({ deliverables: [], canBuild: true });
    assert.match(builderHtml, /No deliverables yet/);
    assert.match(builderHtml, /New deliverable/);
    assert.match(builderHtml, /Draft with AI/);

    const reviewerHtml = renderTab({ deliverables: [], canBuild: false });
    assert.match(reviewerHtml, /No deliverables yet/);
    assert.doesNotMatch(reviewerHtml, /New deliverable/);
    assert.doesNotMatch(reviewerHtml, /Draft with AI/);
  });

  it('renders 1-indexed labels, stage counts, warn tone, and waiting verification gate for checks_passing', () => {
    const html = renderTab({ deliverables: [baseDeliverable], evidence: [] });
    assert.match(html, /#01 · v3/);
    assert.match(html, /Deliverable 01/);
    assert.match(html, /Shipproof harness/);
    assert.match(html, /1\/2 stages/);
    assert.match(html, /Verification gate/);
    assert.match(html, /Waiting for stages/);
    assert.match(html, /Run local replica/);
    assert.match(html, /Run audit/);
    assert.match(html, /Verify deliverable/);
    assert.match(html, /disabled=""/);
    assert.equal(STATUS_TONE.checks_passing, 'warn');
    assert.equal(STATUS_TONE.verified, 'ok');
    assert.match(html, /Edit contract/);

    const evidenceWaitHtml = renderTab({ deliverables: [allStagesDone], evidence: [] });
    assert.match(evidenceWaitHtml, /Waiting for evidence/);
    assert.doesNotMatch(evidenceWaitHtml, /Waiting for stages/);
  });

  it('hides Edit contract and labels deliverable frozen when closed (verified)', () => {
    const verified: Deliverable = { ...allStagesDone, status: 'verified', version: 4 };
    const html = renderTab({ deliverables: [verified], evidence: [] });
    assert.match(html, /This deliverable is closed and frozen\./);
    assert.doesNotMatch(html, /Edit contract/);
    assert.match(html, /Stages are frozen after verification/);
  });

  it('keeps verification gate blocked with distinct message when passing evidence exists but stages are open (OD-26)', () => {
    const passingAudit: Evidence = {
      id: 'ev-1',
      yardId: 'yard-1',
      deliverableId: 'del-1',
      kind: 'ai_audit',
      source: 'stub',
      externalRef: 'run-1',
      url: null,
      summary: {
        verdict: 'pass',
        summary: 'All checks verified.',
        gaps: [],
        provider: 'stub',
        model: 'stub-1',
        requestedByName: 'Ada Builder',
      },
      observedAt: '2026-12-27T00:06:00.000Z',
      createdBy: 'user-1',
    };
    const blockedHtml = renderTab({ deliverables: [baseDeliverable], evidence: [passingAudit] });
    assert.match(blockedHtml, /Waiting for stages/);
    assert.match(blockedHtml, /Passing evidence is on record, but 1 stage is still open: Run local replica\./);
    assert.match(blockedHtml, /requested by/);
    assert.match(blockedHtml, /Ada Builder/);

    const satisfiedHtml = renderTab({ deliverables: [allStagesDone], evidence: [passingAudit] });
    assert.match(satisfiedHtml, /Satisfied/);
    assert.match(satisfiedHtml, /passing AI audit/);
    assert.doesNotMatch(satisfiedHtml, /Waiting for stages/);
    assert.doesNotMatch(satisfiedHtml, /Waiting for evidence/);
  });

  it('flags incomplete-contract deliverables visibly on rows and detail (OD-24)', () => {
    const incomplete: Deliverable = {
      ...baseDeliverable,
      status: 'scoped',
      contract: { domainConstraint: 'Only billing', architecturalBoundary: '  ', definitionOfDone: '' },
    };
    assert.deepEqual(missingContractFields(incomplete.contract), ['architecturalBoundary', 'definitionOfDone']);
    const html = renderTab({ deliverables: [incomplete] });
    assert.match(html, /Incomplete contract/);
    assert.match(html, /Missing Architectural boundary, Definition of done\./);
  });

  it('renders manual sign-off evidence card, logbook description, and audit requester metadata (OD-25, OD-27)', () => {
    const signoff: Evidence = {
      id: 'ev-signoff',
      yardId: 'yard-1',
      deliverableId: 'del-1',
      kind: 'manual_signoff',
      source: 'manual',
      externalRef: 'del-1',
      url: null,
      summary: {
        note: 'Reviewed checklist and verified rollout safety.',
        signedOffByName: 'Grace Owner',
        signedOffByRole: 'owner',
      },
      observedAt: '2026-12-27T01:00:00.000Z',
      createdBy: 'user-owner',
    };
    const html = renderToStaticMarkup(createElement(EvidenceCard, { evidence: signoff, deliverables: [baseDeliverable] }));
    assert.match(html, /Manual sign-off/);
    assert.match(html, /Reviewed checklist and verified rollout safety\./);
    assert.match(html, /Grace Owner/);
    assert.match(html, /owner/);

    const fullAudit: Evidence = {
      id: 'ev-audit',
      yardId: 'yard-1',
      deliverableId: 'del-1',
      kind: 'ai_audit',
      source: 'foundry',
      externalRef: 'abcdef12-3456',
      url: null,
      summary: {
        verdict: 'pass',
        summary: 'Looks complete.',
        gaps: [],
        provider: 'stub',
        model: 'stub-1',
        requestedByName: 'Ada Builder',
      },
      observedAt: '2026-12-27T01:05:00.000Z',
      createdBy: 'user-builder',
    };
    const auditHtml = renderToStaticMarkup(createElement(EvidenceCard, { evidence: fullAudit }));
    assert.match(auditHtml, /requested by/);
    assert.match(auditHtml, /Ada Builder/);

    const desc = describeEvent({
      id: 2,
      orgId: 'org-1',
      yardId: 'yard-1',
      verb: 'evidence.manual_signoff',
      subjectType: 'evidence',
      subjectId: 'ev-signoff',
      actorUserId: 'user-owner',
      actorAgentSlug: null,
      payload: {
        deliverableTitle: 'Shipproof harness',
        signedOffByName: 'Grace Owner',
        signedOffByRole: 'owner',
        note: 'Approved for release.',
      },
      createdAt: '2026-12-27T01:00:00.000Z',
    });
    assert.equal(desc.title, 'Manual sign-off recorded');
    assert.match(desc.detail, /Grace Owner · owner/);

    assert.equal(errorTitle({ status: 422, code: 'contract_incomplete' }), 'Contract incomplete');
    assert.equal(errorTitle({ status: 422, code: 'stages_incomplete' }), 'Stages incomplete');
    assert.equal(errorTitle({ status: 422, code: 'deliverable_frozen' }), 'Deliverable frozen');
  });

  it('renders ErrorState with server message and shared code · ref separator', () => {
    const err = new ApiError(409, 'version_conflict', 'Expected version 3, found 4.', undefined, '691e3467-dead-beef');
    const html = renderToStaticMarkup(createElement(ErrorState, { error: err, onRetry: noop }));
    assert.match(html, /role="alert"/);
    assert.match(html, /Conflict — something changed/);
    assert.match(html, /Expected version 3, found 4\./);
    assert.match(html, /version_conflict · ref 691e3467/);
    assert.match(html, /Try again/);
  });

  it('renders GitHub snapshot cards and Logbook events with checked phrasing instead of live', () => {
    assert.equal(githubStatusLabel('live'), 'checked');
    assert.equal(formatGitHubMessage('Live on master · 43fca52'), 'Checked on master · 43fca52');
    assert.equal(APPROVAL_STATUS_LABEL.applied, 'Approved & applied');

    const ghEvidence: Evidence = {
      id: 'ev-gh',
      yardId: 'yard-1',
      deliverableId: null,
      kind: 'github_repo',
      source: 'github',
      externalRef: 'expressjs/express',
      url: 'https://github.com/expressjs/express',
      summary: {
        ok: true,
        status: 'live',
        repo: 'expressjs/express',
        message: 'Live on master · 43fca52',
        defaultBranch: 'master',
        stars: 69917,
        openIssues: 296,
        isPrivate: false,
        checkedAt: '2026-12-27T10:24:00.000Z',
        htmlUrl: 'https://github.com/expressjs/express',
        latestCommit: { sha: '43fca52deadbeef', shortSha: '43fca52', message: 'Fix docs', author: 'lazerg', date: '2026-11-02T00:00:00.000Z' },
      },
      observedAt: '2026-12-27T10:24:00.000Z',
      createdBy: 'user-1',
    };
    const cardHtml = renderToStaticMarkup(createElement(EvidenceCard, { evidence: ghEvidence }));
    assert.match(cardHtml, /GitHub · checked/);
    assert.match(cardHtml, /Checked on master · 43fca52/);
    assert.doesNotMatch(cardHtml, /GitHub · live/i);
    assert.doesNotMatch(cardHtml, /Live on master/i);

    const logDesc = describeEvent({
      id: 1,
      orgId: 'org-1',
      yardId: 'yard-1',
      verb: 'evidence.github_checked',
      subjectType: 'evidence',
      subjectId: 'ev-gh',
      actorUserId: 'user-1',
      actorAgentSlug: null,
      payload: { repo: 'expressjs/express', status: 'live', ok: true },
      createdAt: '2026-12-27T10:24:00.000Z',
    });
    assert.equal(logDesc.detail, 'expressjs/express · checked');
  });
});
