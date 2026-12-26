import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDERS, PROJECTS } from '../data/shipyardsData';
import { INITIAL_YARDS } from '../data/yardPipelineData';
import {
  computeFooterPlatformMetrics,
  validateDispatchEmail,
} from './footerLogic';

test('computeFooterPlatformMetrics aggregates live counts and deduplicates showcase projects', () => {
  const graduated = [
    {
      ...PROJECTS[0],
      id: 'graduated-sbx-01',
      title: 'Graduated Sandbox',
    },
  ];

  const metrics = computeFooterPlatformMetrics({
    yards: INITIAL_YARDS,
    builders: BUILDERS,
    graduatedProjects: graduated,
    baseProjects: PROJECTS,
  });

  assert.equal(metrics.activeYards, INITIAL_YARDS.length);
  assert.equal(metrics.verifiedBuilders, BUILDERS.length);
  assert.equal(metrics.shippedLaunches, PROJECTS.length + 1);
  assert.ok(metrics.liveSandboxUrls > 0);
  assert.ok(metrics.verifiedSignals > 0);
});

test('validateDispatchEmail rejects invalid emails and normalizes valid addresses', () => {
  const empty = validateDispatchEmail('   ');
  assert.equal(empty.valid, false);
  assert.ok(empty.error);

  const malformed = validateDispatchEmail('not-an-email');
  assert.equal(malformed.valid, false);
  assert.ok(malformed.error);

  const valid = validateDispatchEmail('  Founder@AcmeRealty.COM ');
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized, 'founder@acmerealty.com');
  assert.equal(valid.error, undefined);
});
