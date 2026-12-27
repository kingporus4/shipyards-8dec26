import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DeliverablesTab } from '../src/features/yard/DeliverablesTab.tsx';
import { ErrorState } from '../src/components/ui/States.tsx';
import { ApiError } from '../src/lib/api.ts';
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
  createdAt: '2026-12-27T00:00:00.000Z',
  updatedAt: '2026-12-27T00:05:00.000Z',
};

const auditAgent: Agent = {
  slug: 'auditor',
  name: 'Auditor',
  kind: 'reviewer',
  capabilities: ['audit-deliverable'],
  defaultMode: 'audit-deliverable',
  enabled: true,
};

const noop = () => undefined;

function renderTab(opts: {
  deliverables: Deliverable[];
  evidence?: Evidence[];
  canBuild?: boolean;
}) {
  return renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(DeliverablesTab, {
        yardId: 'yard-1',
        deliverables: opts.deliverables,
        evidence: opts.evidence ?? [],
        canBuild: opts.canBuild ?? true,
        agents: [auditAgent],
        aiAvailable: true,
        selectedId: opts.deliverables[0]?.id ?? null,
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

  it('renders 1-indexed labels, stage counts, and waiting verification gate for checks_passing', () => {
    const html = renderTab({ deliverables: [baseDeliverable], evidence: [] });
    assert.match(html, /#01 · v3/);
    assert.match(html, /Deliverable 01/);
    assert.match(html, /Shipproof harness/);
    assert.match(html, /1\/2 stages/);
    assert.match(html, /Verification gate/);
    assert.match(html, /Waiting for evidence/);
    assert.match(html, /Run audit/);
    assert.match(html, /Verify deliverable/);
    assert.match(html, /disabled=""/);
  });

  it('renders satisfied verification gate when passing AI audit evidence is linked', () => {
    const passingAudit: Evidence = {
      id: 'ev-1',
      yardId: 'yard-1',
      deliverableId: 'del-1',
      kind: 'ai_audit',
      source: 'stub',
      externalRef: 'run-1',
      url: null,
      summary: { verdict: 'pass', summary: 'All checks verified.', gaps: [], provider: 'stub', model: 'stub-1' },
      observedAt: '2026-12-27T00:06:00.000Z',
      createdBy: 'user-1',
    };
    const html = renderTab({ deliverables: [baseDeliverable], evidence: [passingAudit] });
    assert.match(html, /Satisfied/);
    assert.match(html, /passing AI audit/);
    assert.doesNotMatch(html, /Waiting for evidence/);
  });

  it('renders ErrorState with server message, code, and short request reference', () => {
    const err = new ApiError(409, 'version_conflict', 'Expected version 3, found 4.', undefined, '691e3467-dead-beef');
    const html = renderToStaticMarkup(createElement(ErrorState, { error: err, onRetry: noop }));
    assert.match(html, /role="alert"/);
    assert.match(html, /Conflict — something changed/);
    assert.match(html, /Expected version 3, found 4\./);
    assert.match(html, /version_conflict/);
    assert.match(html, /ref 691e3467/);
    assert.match(html, /Try again/);
  });
});
