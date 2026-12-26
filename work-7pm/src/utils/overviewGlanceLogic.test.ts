import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDERS, PROJECTS } from '../data/shipyardsData';
import { INITIAL_YARDS } from '../data/yardPipelineData';
import {
  buildOverviewGlancePayload,
  buildOverviewPlatformPulse,
} from './overviewGlanceLogic';

test('buildOverviewPlatformPulse returns 4 live metrics bound to platform data', () => {
  const pulse = buildOverviewPlatformPulse({
    yards: INITIAL_YARDS,
    builders: BUILDERS,
    projects: PROJECTS,
  });

  assert.equal(pulse.length, 4);
  assert.equal(pulse[0].value, String(INITIAL_YARDS.length));
  assert.equal(pulse[1].value, String(BUILDERS.length));
  assert.equal(pulse[3].value, '20/40/40');
  assert.equal(pulse[3].unit, '0 lines here');
});

test('buildOverviewGlancePayload exposes all 5 bifurcated gated platform modules with live stats', () => {
  const payload = buildOverviewGlancePayload({
    yards: INITIAL_YARDS,
    builders: BUILDERS,
    projects: PROJECTS,
    graduatedCount: 2,
  });

  assert.equal(payload.modules.length, 5);

  const ids = payload.modules.map((m) => m.id);
  assert.deepEqual(ids, [
    'validator-escrow',
    'dry-dock-yard',
    'cli-telemetry',
    'berth-hierarchy',
    'shipped-showcase',
  ]);

  for (const mod of payload.modules) {
    assert.ok(mod.publicGlanceItems.length >= 2);
    assert.ok(mod.gatedPlatformItems.length >= 2);
    assert.equal(mod.stats.length, 3);
    assert.ok(mod.entryLabel.length > 0);
  }

  // Verify live showcase counts reflect graduatedCount and launched projects
  const showcaseMod = payload.modules.find((m) => m.id === 'shipped-showcase');
  assert.ok(showcaseMod);
  assert.equal(showcaseMod.stats[2].value, '2');
  assert.ok(payload.escrowPreview.phases.length === 3);
  assert.ok(payload.yardPreview.deliverables.length > 0);
  assert.ok(payload.cliPreview.entries.length > 0);
  assert.ok(payload.berthHierarchyPreview.topBuilders.length > 0);
});
