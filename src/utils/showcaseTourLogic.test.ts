import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHOWCASE_TOUR_STEPS,
  computeAdaptiveRunwayGeometry,
  computeClickLockDurationMs,
  computeContinuousStepFill,
  computeKeyboardTabIndex,
  computeScrollYForShowcaseTab,
  computeShowcaseDirection,
  computeShowcaseProgressFromGeometry,
  computeShowcaseStepFromProgress,
  computeShowcaseStepWithHysteresis,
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

test('releaseHoldPx keeps Stage 04 pinned at progress 1 before runway release while staying in lockstep with tab clicks', () => {
  const runwayDocumentTop = 1200;
  const geometry = {
    runwayHeight: 1766, // 486 card + 1120 active travel + 160 release hold
    cardHeight: 486,
    viewportHeight: 900,
    stickyTopPx: 140,
    releaseHoldPx: 160,
  };

  // At active travel completion (runwayTop = 140 - 1120 = -980), progress hits 1
  assert.equal(
    computeShowcaseProgressFromGeometry({ ...geometry, runwayTop: -980 }),
    1
  );
  // Throughout the 160px hold buffer, progress remains locked at 1
  assert.equal(
    computeShowcaseProgressFromGeometry({ ...geometry, runwayTop: -1100 }),
    1
  );

  // Tab click targets still map back to exact intended tab centers
  for (const tabId of SHOWCASE_TOUR_STEPS) {
    const scrollY = computeScrollYForShowcaseTab({
      runwayDocumentTop,
      ...geometry,
      tabId,
    });
    const progress = computeShowcaseProgressFromGeometry({
      ...geometry,
      runwayTop: runwayDocumentTop - scrollY,
    });
    assert.equal(computeShowcaseStepFromProgress(progress).activeTab, tabId);
  }
});

test('computeContinuousStepFill keeps passed tabs at 1, active proportional, and future at 0', () => {
  const atMidPipeline = 0.375;
  assert.equal(computeContinuousStepFill(atMidPipeline, 0), 1);
  assert.equal(computeContinuousStepFill(atMidPipeline, 1), 0.5);
  assert.equal(computeContinuousStepFill(atMidPipeline, 2), 0);
  assert.equal(computeContinuousStepFill(atMidPipeline, 3), 0);

  assert.equal(computeContinuousStepFill(1, 3), 1);
  assert.equal(computeContinuousStepFill(0, 0), 0);
  assert.equal(computeContinuousStepFill(-0.2, 0), 0);
  assert.equal(computeContinuousStepFill(1.4, 3), 1);
});

test('computeShowcaseDirection reports forward vs backward step changes cleanly', () => {
  assert.equal(computeShowcaseDirection(0, 1), 1);
  assert.equal(computeShowcaseDirection(1, 3), 1);
  assert.equal(computeShowcaseDirection(3, 1), -1);
  assert.equal(computeShowcaseDirection(2, 0), -1);
  assert.equal(computeShowcaseDirection(1, 1), 1);
});

test('computeShowcaseStepWithHysteresis prevents boundary jitter while allowing immediate multi-stage flicks', () => {
  // Tiny wobble across 0.25 stays on stage 0 until past deadband (0.275)
  assert.equal(computeShowcaseStepWithHysteresis(0.255, 0), 0);
  assert.equal(computeShowcaseStepWithHysteresis(0.28, 0), 1);

  // Reverse wobble just below 0.25 stays on stage 1 until below 0.225
  assert.equal(computeShowcaseStepWithHysteresis(0.242, 1), 1);
  assert.equal(computeShowcaseStepWithHysteresis(0.22, 1), 0);

  // Fast multi-stage flick jumps immediately without being blocked
  assert.equal(computeShowcaseStepWithHysteresis(0.88, 0), 3);
  assert.equal(computeShowcaseStepWithHysteresis(0.1, 3), 0);
});

test('computeAdaptiveRunwayGeometry centers below header with releaseHoldPx and disables sticky safely on narrow or short viewports', () => {
  const desktop = computeAdaptiveRunwayGeometry({
    cardHeight: 486,
    viewportWidth: 1440,
    viewportHeight: 900,
    headerClearancePx: 76,
    stageScrollPx: 280,
    releaseHoldPx: 160,
  });
  assert.equal(desktop.stickyEnabled, true);
  assert.equal(desktop.stickyTopPx, 172);
  assert.equal(desktop.travelPx, 1120);
  assert.equal(desktop.releaseHoldPx, 160);
  assert.equal(desktop.runwayMinHeightPx, 1766);

  const shortLaptop = computeAdaptiveRunwayGeometry({
    cardHeight: 486,
    viewportWidth: 1280,
    viewportHeight: 680,
    headerClearancePx: 76,
  });
  assert.equal(shortLaptop.stickyEnabled, true);
  assert.equal(shortLaptop.stickyTopPx, 135);

  const tooShort = computeAdaptiveRunwayGeometry({
    cardHeight: 486,
    viewportWidth: 1280,
    viewportHeight: 540,
  });
  assert.equal(tooShort.stickyEnabled, false);
  assert.equal(tooShort.releaseHoldPx, 0);

  const tablet = computeAdaptiveRunwayGeometry({
    cardHeight: 486,
    viewportWidth: 900,
    viewportHeight: 900,
  });
  assert.equal(tablet.stickyEnabled, false);
});

test('computeClickLockDurationMs scales with distance and respects reduced motion', () => {
  assert.equal(computeClickLockDurationMs(1200, true), 120);
  assert.equal(computeClickLockDurationMs(0, false), 650);
  assert.equal(computeClickLockDurationMs(1000, false), 1000);
  assert.equal(computeClickLockDurationMs(5000, false), 1800);
});

test('computeKeyboardTabIndex supports ArrowLeft, ArrowRight, Home, and End with wrap-around', () => {
  assert.equal(computeKeyboardTabIndex('ArrowRight', 0), 1);
  assert.equal(computeKeyboardTabIndex('ArrowRight', 3), 0);
  assert.equal(computeKeyboardTabIndex('ArrowLeft', 0), 3);
  assert.equal(computeKeyboardTabIndex('ArrowLeft', 2), 1);
  assert.equal(computeKeyboardTabIndex('Home', 3), 0);
  assert.equal(computeKeyboardTabIndex('End', 0), 3);
  assert.equal(computeKeyboardTabIndex('Enter', 1), null);
});
