import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHOWCASE_TOUR_STEPS,
  computeScrollYForShowcaseTab,
  computeShowcaseProgressFromGeometry,
  computeShowcaseStepFromProgress,
} from './showcaseTourLogic';

test('maps scroll progress forward 1->4 and back 4->1 symmetrically', () => {
  const forwardSamples = [0, 0.12, 0.26, 0.51, 0.76, 1].map((p) =>
    computeShowcaseStepFromProgress(p)
  );

  assert.deepEqual(
    forwardSamples.map((s) => s.activeTab),
    ['workspace', 'workspace', 'pipeline', 'ci', 'github', 'github']
  );
  assert.equal(forwardSamples[0].stepProgress, 0);
  assert.equal(forwardSamples[5].stepProgress, 1);

  // Reversing scroll back up mirrors exact sequence in reverse
  const reverseSamples = [0.9, 0.65, 0.4, 0.1].map((p) =>
    computeShowcaseStepFromProgress(p)
  );
  assert.deepEqual(
    reverseSamples.map((s) => s.activeTab),
    ['github', 'ci', 'pipeline', 'workspace']
  );
});

test('sticky runway geometry progresses smoothly from 0 to 1 while pinned and clamps outside bounds', () => {
  const base = {
    runwayHeight: 1900,
    cardHeight: 540,
    viewportHeight: 900,
    stickyTopPx: 80,
  };

  // Before reaching showcase
  assert.equal(
    computeShowcaseProgressFromGeometry({ ...base, runwayTop: 420 }),
    0
  );

  // Just pinned at top-20 (80px)
  assert.equal(
    computeShowcaseProgressFromGeometry({ ...base, runwayTop: 80 }),
    0
  );

  // Midpoint of sticky runway travel (travel = 1360 -> half = 680 -> runwayTop = 80 - 680 = -600)
  const midProgress = computeShowcaseProgressFromGeometry({
    ...base,
    runwayTop: -600,
  });
  assert.equal(midProgress, 0.5);
  assert.equal(computeShowcaseStepFromProgress(midProgress).activeTab, 'ci');

  // Reversing wheel upward back toward runwayTop = -260 moves back into AI Pipeline
  const backProgress = computeShowcaseProgressFromGeometry({
    ...base,
    runwayTop: -260,
  });
  assert.equal(backProgress, 0.25);
  assert.equal(
    computeShowcaseStepFromProgress(backProgress).activeTab,
    'pipeline'
  );

  // Past runway bottom clamps to 1 (GitHub Signal)
  assert.equal(
    computeShowcaseProgressFromGeometry({ ...base, runwayTop: -1500 }),
    1
  );
});

test('computeScrollYForShowcaseTab targets exact scroll position whose geometry lands on that tab', () => {
  const runwayDocumentTop = 1000;
  const geometry = {
    runwayHeight: 1900,
    cardHeight: 540,
    viewportHeight: 900,
    stickyTopPx: 80,
  };

  for (const tabId of SHOWCASE_TOUR_STEPS) {
    const scrollY = computeScrollYForShowcaseTab({
      runwayDocumentTop,
      ...geometry,
      tabId,
    });
    const runwayTop = runwayDocumentTop - scrollY;
    const progress = computeShowcaseProgressFromGeometry({
      ...geometry,
      runwayTop,
    });
    const resolved = computeShowcaseStepFromProgress(progress);
    assert.equal(resolved.activeTab, tabId);
  }
});
