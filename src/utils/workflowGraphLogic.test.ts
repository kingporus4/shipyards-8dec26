import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_YARDS, PEOPLE_DIRECTORY } from '../data/yardPipelineData';
import {
  addContextualRoleDeliverable,
  addContextualSubtaskStage,
  buildContextualWorkGraph,
  computeWorkGraphMetrics,
} from './workflowGraphLogic';
import { toggleWorkflowStage } from './yardPipelineLogic';

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  );
}

test('computeWorkGraphMetrics computes real stage, deliverable, and per-role completion stats', () => {
  const yard = INITIAL_YARDS[0];
  const metrics = computeWorkGraphMetrics(yard, PEOPLE_DIRECTORY);

  assert.equal(metrics.totalDeliverables, yard.workflows.length);
  assert.ok(metrics.totalStages > 0);
  assert.equal(
    metrics.remainingStages,
    metrics.totalStages - metrics.completedStages
  );
  assert.ok(metrics.roleSummaries.length >= 4);

  const frontend = metrics.roleSummaries.find(
    (r) => r.role === 'Frontend developer'
  );
  assert.ok(frontend, 'Frontend developer role summary should be present');
  assert.equal(frontend.deliverablesCount, 1);
  assert.equal(frontend.completedStages, 2);
  assert.equal(frontend.totalStages, 3);
  assert.equal(frontend.remainingStages, 1);
  assert.equal(frontend.completionPct, 67);
});

test('Role Snippet isolates focused role branch while exposing hidden sibling roles until Full Graph unlocks', () => {
  const yard = INITIAL_YARDS[0];
  const snippetGraph = buildContextualWorkGraph(yard, PEOPLE_DIRECTORY, {
    scopeMode: 'snippet',
    focusedRole: 'Frontend developer',
    includeStageBranches: true,
  });

  assert.equal(snippetGraph.scopeMode, 'snippet');
  assert.equal(snippetGraph.focusedRole, 'Frontend developer');
  assert.equal(snippetGraph.lanes.length, 1);
  assert.equal(snippetGraph.lanes[0].role, 'Frontend developer');
  assert.equal(snippetGraph.visibleDeliverablesCount, 1);
  assert.ok(snippetGraph.hiddenRoles.length >= 3);

  const fullGraph = buildContextualWorkGraph(yard, PEOPLE_DIRECTORY, {
    scopeMode: 'full',
    focusedRole: 'Frontend developer',
    includeStageBranches: true,
  });

  assert.equal(fullGraph.scopeMode, 'full');
  assert.equal(fullGraph.hiddenRoles.length, 0);
  assert.equal(fullGraph.visibleDeliverablesCount, yard.workflows.length);
  assert.ok(fullGraph.lanes.length >= 4);

  // Guarantee zero node collisions in unlocked full flowchart
  for (let i = 0; i < fullGraph.nodes.length; i += 1) {
    for (let j = i + 1; j < fullGraph.nodes.length; j += 1) {
      assert.equal(
        boxesOverlap(fullGraph.nodes[i], fullGraph.nodes[j]),
        false,
        `Nodes ${fullGraph.nodes[i].id} and ${fullGraph.nodes[j].id} should never overlap`
      );
    }
  }
});

test('addContextualSubtaskStage branches a new sub-task straight into an existing deliverable and updates remaining counts', () => {
  const yard = INITIAL_YARDS[0];
  const frontendWf = yard.workflows.find(
    (w) => w.assigneeRole === 'Frontend developer'
  )!;
  const beforeMetrics = computeWorkGraphMetrics(yard, PEOPLE_DIRECTORY);

  const res = addContextualSubtaskStage(
    yard,
    frontendWf.id,
    { label: 'Virtualize cap-rate CSV export rows', aiAssisted: true },
    'Sara Iqbal'
  );
  assert.equal(res.error, undefined);
  assert.ok(res.yard && res.stageId);

  const updatedWf = res.yard.workflows.find((w) => w.id === frontendWf.id)!;
  assert.equal(updatedWf.stages.length, frontendWf.stages.length + 1);
  assert.ok(
    updatedWf.stages.some((s) =>
      s.label.includes('Virtualize cap-rate CSV export rows')
    )
  );

  const afterMetrics = computeWorkGraphMetrics(res.yard, PEOPLE_DIRECTORY);
  assert.equal(afterMetrics.totalStages, beforeMetrics.totalStages + 1);
  assert.equal(afterMetrics.remainingStages, beforeMetrics.remainingStages + 1);

  const completedYard = toggleWorkflowStage(res.yard, frontendWf.id, res.stageId);
  const completedMetrics = computeWorkGraphMetrics(
    completedYard,
    PEOPLE_DIRECTORY
  );
  assert.equal(
    completedMetrics.completedStages,
    afterMetrics.completedStages + 1
  );
});

test('addContextualRoleDeliverable creates a role-scoped branch linked to the active milestone and extends the graph', () => {
  const yard = INITIAL_YARDS[0];
  const beforeMetrics = computeWorkGraphMetrics(yard, PEOPLE_DIRECTORY);

  const res = addContextualRoleDeliverable(
    yard,
    {
      title: 'Interactive tenant clause diff drawer',
      role: 'Frontend developer',
      subtasks: ['Build diff tokenizer', 'Render side-by-side highlights'],
    },
    'Sara Iqbal'
  );

  assert.equal(res.error, undefined);
  assert.ok(res.yard && res.workflowId);

  const addedWf = res.yard.workflows.find((w) => w.id === res.workflowId)!;
  assert.equal(addedWf.assigneeRole, 'Frontend developer');
  assert.ok(addedWf.branchName.startsWith('feat/'));
  assert.equal(addedWf.stages.length, 2);

  const linkedToMilestone = (res.yard.milestones ?? []).some((m) =>
    m.linkedWorkflowIds.includes(res.workflowId!)
  );
  assert.equal(linkedToMilestone, true);

  const afterGraph = buildContextualWorkGraph(res.yard, PEOPLE_DIRECTORY, {
    scopeMode: 'snippet',
    focusedRole: 'Frontend developer',
    includeStageBranches: true,
  });
  assert.equal(afterGraph.visibleDeliverablesCount, 2);

  const afterMetrics = computeWorkGraphMetrics(res.yard, PEOPLE_DIRECTORY);
  assert.equal(
    afterMetrics.totalDeliverables,
    beforeMetrics.totalDeliverables + 1
  );
});

test('flowchart zoom and pan math preserves cursor anchor and fits large node trees cleanly', async () => {
  const {
    GRAPH_MAX_SCALE,
    GRAPH_MIN_SCALE,
    clampGraphScale,
    computeFitGraphViewport,
    panGraphByDelta,
    zoomGraphAtPoint,
  } = await import('./workflowGraphLogic');

  assert.equal(clampGraphScale(0.1), GRAPH_MIN_SCALE);
  assert.equal(clampGraphScale(4.0), GRAPH_MAX_SCALE);

  const fit = computeFitGraphViewport(908, 1200, 960, 600);
  assert.ok(fit.scale < 1 && fit.scale >= GRAPH_MIN_SCALE);
  assert.ok(fit.x > 0);
  assert.ok(fit.y >= 24);

  const anchor = { x: 400, y: 260 };
  const initial = { x: 20, y: 20, scale: 0.8 };
  const worldXBefore = (anchor.x - initial.x) / initial.scale;
  const worldYBefore = (anchor.y - initial.y) / initial.scale;

  const zoomed = zoomGraphAtPoint(initial, 1.2, anchor.x, anchor.y);
  const worldXAfter = (anchor.x - zoomed.x) / zoomed.scale;
  const worldYAfter = (anchor.y - zoomed.y) / zoomed.scale;

  assert.ok(Math.abs(worldXBefore - worldXAfter) < 2);
  assert.ok(Math.abs(worldYBefore - worldYAfter) < 2);

  const panned = panGraphByDelta(initial, 60, -40, 908, 800, 960, 600);
  assert.equal(panned.x, 80);
  assert.equal(panned.y, -20);
});

test('minimap metrics project viewport accurately and clamp extreme corner clicks inside safe bounds', async () => {
  const { computeMinimapMetrics, computeViewportForMinimapPoint } =
    await import('./workflowGraphLogic');

  const viewport = { x: -120, y: -180, scale: 1.0 };
  const metrics = computeMinimapMetrics({
    graphWidth: 908,
    graphHeight: 1200,
    containerWidth: 960,
    containerHeight: 470,
    viewport,
    minimapWidth: 164,
    minimapHeight: 100,
  });

  assert.equal(metrics.width, 164);
  assert.equal(metrics.height, 100);
  assert.ok(metrics.scale > 0 && metrics.scale < 1);
  assert.ok(metrics.viewRect.x >= 1 && metrics.viewRect.y >= 1);
  assert.ok(metrics.viewRect.x + metrics.viewRect.width <= metrics.width - 1);
  assert.ok(metrics.viewRect.y + metrics.viewRect.height <= metrics.height - 1);

  // Clicking far bottom-right clamps safely so graph never vanishes off-screen
  const extreme = computeViewportForMinimapPoint({
    minimapX: 500,
    minimapY: 500,
    metrics,
    graphWidth: 908,
    graphHeight: 1200,
    containerWidth: 960,
    containerHeight: 470,
    viewport,
  });
  assert.ok(Number.isFinite(extreme.x) && Number.isFinite(extreme.y));
  assert.ok(extreme.x >= 96 - 908 * viewport.scale);
  assert.ok(extreme.y >= 96 - 1200 * viewport.scale);
});
