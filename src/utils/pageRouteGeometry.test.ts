import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computePageRouteGeometry,
  computeStepFlowGeometry,
} from './pageRouteGeometry.ts';

test('computePageRouteGeometry generates orthogonal rounded-elbow hero, spine, and section spur paths', () => {
  const result = computePageRouteGeometry({
    containerWidth: 1440,
    contentLeft: 120,
    contentPaddingLeft: 32,
    heroWordRight: { x: 420, y: 260 },
    heroCardRect: { left: 740, top: 120, right: 1280, bottom: 580 },
    sectionSeams: [
      { id: 'economics', label: '01 Economics', y: 650 },
      { id: 'walkthrough', label: '02 Pipeline', y: 1120 },
      { id: 'domains', label: '03 Domains', y: 1850 },
    ],
    closingHeadingLeft: { x: 152, y: 4120 },
  });

  assert.equal(result.compactMode, false);
  assert.equal(result.railX, 84);
  assert.deepEqual(result.heroStart, { x: 430, y: 260 });
  assert.equal(result.heroCardEntry.x, 740);
  assert.ok(result.heroPathD.includes('A 8 8 0 0 1'));
  assert.ok(result.heroPathD.includes('A 8 8 0 0 0'));
  assert.ok(result.spinePathD.includes(`L 84 ${4120 - 8}`));
  assert.equal(result.sectionNodes.length, 3);
  assert.equal(result.sectionNodes[0].id, 'economics');
  assert.equal(result.sectionNodes[0].x, 84);
  assert.equal(result.sectionNodes[0].y, 650);
  assert.ok(result.sectionNodes[0].spurPathD.startsWith('M 84 650'));
  assert.ok(result.sectionNodes[0].spurEnd.x <= 152 - 14);
  assert.equal(result.closingEnd.x, 136);
  assert.equal(result.closingEnd.y, 4120);
});

test('computePageRouteGeometry enters compactMode safely on mobile viewports', () => {
  const result = computePageRouteGeometry({
    containerWidth: 390,
    contentLeft: 0,
    contentPaddingLeft: 20,
    heroWordRight: { x: 260, y: 210 },
    heroCardRect: { left: 20, top: 440, right: 370, bottom: 880 },
    sectionSeams: [
      { id: 'too-early', label: 'Skipped', y: 860 },
      { id: 'valid', label: 'Valid', y: 980 },
    ],
    closingHeadingLeft: { x: 20, y: 3100 },
  });

  assert.equal(result.compactMode, true);
  assert.equal(result.heroPathD, '');
  assert.equal(result.railX, 8);
  assert.equal(result.sectionNodes.length, 1);
  assert.equal(result.sectionNodes[0].id, 'valid');
  assert.ok(result.closingEnd.x >= result.railX + 12);
});

test('computeStepFlowGeometry connects 3 step cards horizontally and branches to split panels', () => {
  const flow = computeStepFlowGeometry({
    cards: [
      { left: 0, top: 20, right: 360, bottom: 180 },
      { left: 376, top: 20, right: 736, bottom: 180 },
      { left: 752, top: 20, right: 1112, bottom: 180 },
    ],
    leftPanelTop: { x: 270, y: 208 },
    rightPanelTop: { x: 840, y: 208 },
  });

  assert.ok(flow);
  assert.equal(flow.horizontalBridges.length, 2);
  assert.equal(flow.horizontalBridges[0].pathD, 'M 360 100 L 376 100');
  assert.equal(flow.horizontalBridges[1].pathD, 'M 736 100 L 752 100');
  assert.deepEqual(flow.dropStart, { x: 556, y: 180 });
  assert.ok(flow.dropConnectorD.includes('L 270 208'));
  assert.ok(flow.dropConnectorD.includes('L 840 208'));
});

