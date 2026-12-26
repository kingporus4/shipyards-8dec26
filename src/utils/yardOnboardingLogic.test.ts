import test from 'node:test';
import assert from 'node:assert/strict';
import { computeYardSetupChecklist } from './yardOnboardingLogic';

test('computeYardSetupChecklist tracks completed steps and percentage accurately', () => {
  const initial = computeYardSetupChecklist({
    githubChecked: false,
    visitedWorkGraph: false,
    hasDeliverableActivity: false,
  });
  assert.equal(initial.completedCount, 0);
  assert.equal(initial.totalCount, 3);
  assert.equal(initial.allDone, false);
  assert.equal(initial.progressPct, 0);

  const partial = computeYardSetupChecklist({
    githubChecked: true,
    visitedWorkGraph: true,
    hasDeliverableActivity: false,
  });
  assert.equal(partial.completedCount, 2);
  assert.equal(partial.progressPct, 67);
  assert.equal(partial.allDone, false);

  const complete = computeYardSetupChecklist({
    githubChecked: true,
    visitedWorkGraph: true,
    hasDeliverableActivity: true,
  });
  assert.equal(complete.completedCount, 3);
  assert.equal(complete.progressPct, 100);
  assert.equal(complete.allDone, true);
});
