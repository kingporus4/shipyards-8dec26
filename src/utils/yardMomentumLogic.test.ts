import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_YARDS } from '../data/yardPipelineData';
import { computeWorkspaceMomentum } from './yardMomentumLogic';

test('computeWorkspaceMomentum aggregates deliverables, steps, escrow, and readiness accurately', () => {
  const propPulse = INITIAL_YARDS[0];
  const result = computeWorkspaceMomentum(propPulse);

  assert.equal(result.totalDeliverables, propPulse.workflows.length);
  assert.equal(result.stepsTotal, 12);
  assert.equal(result.stepsDone, 8);
  assert.equal(result.completionPct, 67);
  assert.equal(result.verifiedCount, 1);
  assert.equal(result.ciPassingCount, 1);
  assert.equal(result.inBuildCount, 1);
  assert.equal(result.scopedCount, 1);
  assert.equal(result.escrowReleasedUsd, 240);
  assert.equal(result.escrowTotalUsd, 1200);
  assert.equal(result.escrowPct, 20);
  assert.equal(result.readinessLabel, '1 awaiting sign-off');
  assert.equal(result.readinessTone, 'emerald');
});

test('computeWorkspaceMomentum handles empty workspaces and dispute holds safely', () => {
  const base = INITIAL_YARDS[0];
  const empty = computeWorkspaceMomentum({
    ...base,
    workflows: [],
    escrow: undefined,
  });

  assert.equal(empty.totalDeliverables, 0);
  assert.equal(empty.completionPct, 0);
  assert.equal(empty.escrowPct, 0);
  assert.equal(empty.readinessLabel, 'Ready to scope');
  assert.equal(empty.readinessTone, 'neutral');

  const disputed = computeWorkspaceMomentum({
    ...base,
    escrow: base.escrow
      ? { ...base.escrow, escrowStatus: 'Dispute Hold · Funds Protected' }
      : undefined,
  });
  assert.equal(disputed.readinessLabel, 'Escrow hold');
  assert.equal(disputed.readinessTone, 'amber');
});
