import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCircularRadarNodes,
  computeCohortAverageScores,
  computeCompositeScore,
  computeRadarProgressFromGeometry,
  computeRadarRadiusRatio,
  computeRadarStepFromProgress,
  computeScrollYForRadarNode,
  computeSweepContactIntensity,
  computeTriAxisRadarGeometry,
  createRandomRadarOrder,
  didSweepCrossBearing,
  normalizeAngleDeg,
} from './radarScrollLogic';

const IDS = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'];

test('createRandomRadarOrder visits every builder once and avoids sequential order', () => {
  // Deterministic RNG that would leave array unchanged if guard didn't run
  const fixedMaxOrder = createRandomRadarOrder(IDS, () => 0.9999);
  assert.equal(fixedMaxOrder.length, IDS.length);
  assert.deepEqual([...fixedMaxOrder].sort(), [...IDS].sort());
  assert.notDeepEqual(fixedMaxOrder, IDS);

  // Typical pseudo-random sequence
  let seed = 42;
  const pseudoRng = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const shuffled = createRandomRadarOrder(IDS, pseudoRng);
  assert.equal(shuffled.length, IDS.length);
  assert.deepEqual([...shuffled].sort(), [...IDS].sort());
  assert.notDeepEqual(shuffled, IDS);
});

test('computeRadarStepFromProgress steps through all randomized nodes on scroll down and reverses on scroll up', () => {
  const order = ['b4', 'b1', 'b6', 'b2', 'b5', 'b3'];
  const forward = [0.05, 0.2, 0.38, 0.55, 0.72, 0.92].map((p) =>
    computeRadarStepFromProgress(p, order).activeId
  );
  assert.deepEqual(forward, order);

  const reverse = [0.92, 0.72, 0.55, 0.38, 0.2, 0.05].map((p) =>
    computeRadarStepFromProgress(p, order).activeId
  );
  assert.deepEqual(reverse, [...order].reverse());
});

test('computeScrollYForRadarNode targets exact scroll coordinate that resolves back to the chosen node', () => {
  const order = ['b3', 'b6', 'b1', 'b5', 'b2', 'b4'];
  const runwayDocumentTop = 2400;
  const geometry = {
    runwayHeight: 2100,
    cardHeight: 420,
    viewportHeight: 900,
    stickyTopPx: 96,
  };

  for (const nodeId of order) {
    const scrollY = computeScrollYForRadarNode({
      runwayDocumentTop,
      ...geometry,
      order,
      nodeId,
    });
    const runwayTop = runwayDocumentTop - scrollY;
    const progress = computeRadarProgressFromGeometry({
      ...geometry,
      runwayTop,
    });
    const resolved = computeRadarStepFromProgress(progress, order);
    assert.equal(resolved.activeId, nodeId);
  }
});

test('computeCohortAverageScores and computeTriAxisRadarGeometry compute deterministic chart coordinates and deltas', () => {
  const average = computeCohortAverageScores([
    { domain: 90, direction: 80, verification: 100 },
    { domain: 100, direction: 90, verification: 90 },
  ]);
  assert.deepEqual(average, { domain: 95, direction: 85, verification: 95 });
  assert.equal(computeCompositeScore(average), 92);

  const geo = computeTriAxisRadarGeometry({
    scores: { domain: 120, direction: -5, verification: 95 },
    average,
    cx: 150,
    cy: 116,
    radius: 72,
  });

  assert.equal(geo.rings.length, 4);
  assert.equal(geo.axes.length, 3);
  // Clamped bounds: 120 -> 100, -5 -> 0
  assert.equal(geo.axes[0].score, 100);
  assert.equal(geo.axes[0].delta, 5);
  assert.equal(geo.axes[0].vertex.y, 44); // 116 - 72
  assert.equal(geo.axes[1].score, 0);
  assert.equal(geo.axes[1].vertex.x, 150);
  assert.equal(geo.axes[1].vertex.y, 116);
  assert.equal(geo.axes[2].score, 95);
  assert.equal(geo.scorePolygonPoints.split(' ').length, 3);
  assert.equal(geo.averagePolygonPoints.split(' ').length, 3);
});

test('computeCircularRadarNodes maps higher proof scores closer to center lock ring in clockwise order', () => {
  const layout = computeCircularRadarNodes({
    items: [
      { id: 'high', scores: { domain: 96, direction: 95, verification: 97 } },
      { id: 'mid', scores: { domain: 90, direction: 89, verification: 91 } },
      { id: 'low', scores: { domain: 80, direction: 82, verification: 81 } },
    ],
    cx: 210,
    cy: 210,
    outerRadius: 156,
    startAngleDeg: -60,
  });

  assert.equal(layout.length, 3);
  assert.equal(layout[0].bearingLabel, '030°');
  assert.equal(layout[1].bearingLabel, '150°');
  assert.equal(layout[2].bearingLabel, '270°');
  assert.ok(layout[0].radialDistance < layout[1].radialDistance);
  assert.ok(layout[1].radialDistance < layout[2].radialDistance);
  // High-score target stays safely inside dial radius with outward label
  assert.ok(layout[0].radialDistance >= 50 && layout[2].radialDistance <= 156);
});

test('computeRadarRadiusRatio aligns ring scale with plotted blips and clamps bounds', () => {
  assert.equal(computeRadarRadiusRatio(96), 0.34);
  assert.equal(computeRadarRadiusRatio(100), 0.34);
  assert.equal(computeRadarRadiusRatio(80), 0.86);
  assert.equal(computeRadarRadiusRatio(60), 0.86);
  assert.ok(
    computeRadarRadiusRatio(90) > computeRadarRadiusRatio(96) &&
      computeRadarRadiusRatio(85) > computeRadarRadiusRatio(90) &&
      computeRadarRadiusRatio(80) > computeRadarRadiusRatio(85)
  );
  const node = computeCircularRadarNodes({
    items: [{ id: 'exact', scores: { domain: 90, direction: 90, verification: 90 } }],
    outerRadius: 156,
  })[0];
  assert.equal(node.radialDistance, Number((156 * computeRadarRadiusRatio(90)).toFixed(2)));
});

test('computeSweepContactIntensity peaks at beam crossing and decays behind beam', () => {
  assert.equal(normalizeAngleDeg(-30), 330);
  assert.equal(computeSweepContactIntensity(30, 30), 1);
  assert.ok(computeSweepContactIntensity(55, 30) > 0.3);
  assert.ok(computeSweepContactIntensity(55, 30) < 0.7);
  // Just ahead of the beam should be dark (no early flash)
  assert.equal(computeSweepContactIntensity(28, 30), 0);
  // Wrap-around past 360° -> 0°
  assert.ok(computeSweepContactIntensity(10, 350, 85) > 0.4);
  assert.equal(computeSweepContactIntensity(140, 30, 85), 0);
});

test('didSweepCrossBearing detects normal and 360-wrap crossings accurately', () => {
  assert.equal(didSweepCrossBearing(28, 32, 30), true);
  assert.equal(didSweepCrossBearing(32, 36, 30), false);
  assert.equal(didSweepCrossBearing(358, 4, 0), true);
  assert.equal(didSweepCrossBearing(358, 4, 2), true);
  assert.equal(didSweepCrossBearing(358, 4, 359), true);
  assert.equal(didSweepCrossBearing(358, 4, 180), false);
  assert.equal(didSweepCrossBearing(90, 90, 90), false);
});


