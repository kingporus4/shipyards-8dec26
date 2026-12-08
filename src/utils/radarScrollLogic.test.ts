import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRadarProgressFromGeometry,
  computeRadarStepFromProgress,
  computeScrollYForRadarNode,
  createRandomRadarOrder,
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
