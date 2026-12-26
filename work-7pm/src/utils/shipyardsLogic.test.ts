import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDERS, PROJECTS } from '../data/shipyardsData';
import { INITIAL_YARDS } from '../data/yardPipelineData';
import {
  buildSimulatedBerth,
  calculateMagneticOffset,
  computeDirectoryCliSummary,
  filterAndSortBuilders,
  filterBuilders,
  filterYardProjects,
  formatFounderBrief,
  formatHashRoute,
  matchBuildersForDomain,
  normalizeGithubHandle,
  parseHashRoute,
  searchCommandEntries,
  validateFounderBrief,
} from './shipyardsLogic';

test('filterYardProjects returns all projects for all and filters by category', () => {
  const all = filterYardProjects(PROJECTS, 'all');
  assert.equal(all.length, PROJECTS.length);

  const fintech = filterYardProjects(PROJECTS, 'fintech');
  assert.equal(fintech.length, 2);
  assert.ok(fintech.every((p) => p.category === 'fintech'));

  const health = filterYardProjects(PROJECTS, 'health');
  assert.equal(health.length, 1);
  assert.equal(health[0].title, 'ClinicQueue');
});

test('filterBuilders matches across name, domain, tools, and stack', () => {
  assert.equal(filterBuilders(BUILDERS, '').length, BUILDERS.length);

  const cursorBuilders = filterBuilders(BUILDERS, 'cursor');
  assert.equal(cursorBuilders.length, 3);

  const healthBuilders = filterBuilders(BUILDERS, 'clinics');
  assert.equal(healthBuilders.length, 1);
  assert.equal(healthBuilders[0].name, 'Sara Iqbal');

  const none = filterBuilders(BUILDERS, 'nonexistent-stack-xyz');
  assert.equal(none.length, 0);

  const healthDomain = filterBuilders(BUILDERS, '', 'Healthcare');
  assert.equal(healthDomain.length, 1);
  assert.equal(healthDomain[0].name, 'Sara Iqbal');
});

test('filterAndSortBuilders filters by Tier and sorts by velocity or rate; computeDirectoryCliSummary aggregates live URLs', () => {
  const tier4Only = filterAndSortBuilders(BUILDERS, {
    query: '',
    domainFilter: 'All',
    tierFilter: 4,
    sortBy: 'trust',
  });
  assert.equal(tier4Only.length, 3); // aarav-mehta, sara-iqbal, diego-ramos

  const byVelocity = filterAndSortBuilders(BUILDERS, {
    query: '',
    domainFilter: 'All',
    tierFilter: 'all',
    sortBy: 'velocity',
  });
  assert.equal(byVelocity[0].id, 'aarav-mehta'); // 3.4 commits/hr

  const byRate = filterAndSortBuilders(BUILDERS, {
    query: '',
    domainFilter: 'All',
    tierFilter: 'all',
    sortBy: 'rate_asc',
  });
  assert.ok(byRate[0].rate <= byRate[byRate.length - 1].rate);

  const summary = computeDirectoryCliSummary(BUILDERS);
  assert.equal(summary.totalBerths, BUILDERS.length);
  assert.equal(summary.tierCounts[4], 3);
  assert.equal(summary.tierCounts[3], 2);
  assert.equal(summary.tierCounts[2], 1);
  assert.equal(summary.totalLiveUrls, 11);
  assert.ok(summary.avgCommitsPerHour > 2.5);
});

test('matchBuildersForDomain prioritizes domain-matched builders', () => {
  const fintechMatches = matchBuildersForDomain(BUILDERS, 'Fintech');
  assert.equal(fintechMatches.length, 1);
  assert.equal(fintechMatches[0].name, 'Aarav Mehta');

  const fallbackMatches = matchBuildersForDomain(BUILDERS, 'Other');
  assert.equal(fallbackMatches.length, 2);
});

test('validateFounderBrief rejects empty required fields and accepts complete input', () => {
  const invalid = validateFounderBrief({
    what: '   ',
    domain: 'Healthcare',
    budget: 'Hourly',
    done: '',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.what);
  assert.ok(invalid.errors.done);

  const valid = validateFounderBrief({
    what: 'Dental booking flow',
    domain: 'Healthcare',
    budget: 'Hourly — around $25–40 / hr',
    done: 'Live patient scheduling with SMS reminders.',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('formatFounderBrief formats structured text deterministically', () => {
  const text = formatFounderBrief({
    what: 'Clinic intake app',
    domain: 'Healthcare',
    budget: 'Fixed price for first launch',
    done: 'Live URL usable by reception',
  });
  assert.match(text, /SHIPYARDS — FOUNDER BRIEF/);
  assert.match(text, /Building: Clinic intake app/);
  assert.match(text, /Domain: Healthcare/);
});

test('normalizeGithubHandle and buildSimulatedBerth handle URLs, @ prefixes, and empty strings', () => {
  assert.equal(normalizeGithubHandle('https://github.com/aaravm'), 'aaravm');
  assert.equal(normalizeGithubHandle('@sara-iqbal'), 'sara-iqbal');
  assert.equal(normalizeGithubHandle('   '), '');

  assert.equal(buildSimulatedBerth('   '), null);
  const preview = buildSimulatedBerth('https://github.com/aaravm');
  assert.ok(preview);
  assert.equal(preview.handle, 'aaravm');
  assert.match(preview.repoSlug, /^github\.com\/aaravm\//);
  assert.ok(preview.scores.domain >= 80 && preview.scores.domain <= 100);
});

test('searchCommandEntries matches sections, builders, projects, berth numbers, and empty states', () => {
  const all = searchCommandEntries('', BUILDERS, PROJECTS);
  assert.equal(all.sections.length, 5);
  assert.equal(all.builders.length, BUILDERS.length);
  assert.equal(all.projects.length, PROJECTS.length);
  assert.equal(all.flat.length, 5 + BUILDERS.length + PROJECTS.length);

  const ledger = searchCommandEntries('ledger', BUILDERS, PROJECTS);
  assert.ok(ledger.projects.some((p) => p.title === 'LedgerLite'));
  assert.ok(ledger.builders.some((b) => b.title === 'Aarav Mehta'));

  const berth021 = searchCommandEntries('#021', BUILDERS, PROJECTS);
  assert.equal(berth021.builders.length, 1);
  assert.equal(berth021.builders[0].title, 'Sara Iqbal');

  const sectionMatch = searchCommandEntries('founders', BUILDERS, PROJECTS);
  assert.equal(sectionMatch.sections[0].viewId, 'hire');

  const withWorkspaces = searchCommandEntries(
    'proppulse',
    BUILDERS,
    PROJECTS,
    INITIAL_YARDS
  );
  assert.equal(withWorkspaces.workspaces.length, 1);
  assert.equal(withWorkspaces.workspaces[0].title, 'PropPulse AI');

  const empty = searchCommandEntries('nonexistent-query-999', BUILDERS, PROJECTS);
  assert.equal(empty.flat.length, 0);
});

test('parseHashRoute and formatHashRoute handle top-level views and deep links cleanly', () => {
  assert.deepEqual(parseHashRoute(''), { view: 'home' });
  assert.deepEqual(parseHashRoute('#overview'), { view: 'home' });
  assert.deepEqual(parseHashRoute('#login'), { view: 'login' });
  assert.deepEqual(parseHashRoute('#yard/showcase'), {
    view: 'yard',
    yardMode: 'showcase',
  });
  assert.deepEqual(parseHashRoute('#yard/yard-proppulse'), {
    view: 'yard',
    yardMode: 'workspace',
    yardId: 'yard-proppulse',
  });
  assert.deepEqual(parseHashRoute('#builders/014'), {
    view: 'builders',
    berthNo: '014',
  });
  assert.deepEqual(parseHashRoute('#project/ledgerlite'), {
    view: 'yard',
    yardMode: 'showcase',
    projectId: 'ledgerlite',
  });
  assert.deepEqual(parseHashRoute('#unknown-route'), { view: 'home' });

  assert.equal(formatHashRoute({ view: 'home' }), '#overview');
  assert.equal(formatHashRoute({ view: 'login' }), '#login');
  assert.equal(
    formatHashRoute({ view: 'yard', yardMode: 'showcase' }),
    '#yard/showcase'
  );
  assert.equal(
    formatHashRoute({ view: 'yard', yardMode: 'workspace', yardId: 'yard-proppulse' }),
    '#yard/yard-proppulse'
  );
  assert.equal(
    formatHashRoute({ view: 'builders', berthNo: '014' }),
    '#builders/014'
  );
  assert.equal(
    formatHashRoute({ view: 'yard', projectId: 'ledgerlite' }),
    '#project/ledgerlite'
  );
});

test('calculateMagneticOffset returns bounded spring coordinates and handles zero bounds', () => {
  const rect = { left: 100, top: 200, width: 140, height: 44 };
  assert.deepEqual(calculateMagneticOffset(170, 222, rect), { x: 0, y: 0 });

  const slight = calculateMagneticOffset(180, 212, rect, 4, 0.25);
  assert.equal(slight.x, 2.5);
  assert.equal(slight.y, -2.5);

  const clamped = calculateMagneticOffset(500, 0, rect, 4, 0.5);
  assert.equal(clamped.x, 4);
  assert.equal(clamped.y, -4);

  assert.deepEqual(
    calculateMagneticOffset(150, 150, { left: 0, top: 0, width: 0, height: 40 }),
    { x: 0, y: 0 }
  );
});

test('searchCommandEntries includes matching quick actions alongside workspaces and builders', () => {
  const actions = [
    {
      kind: 'action' as const,
      id: 'act-new-deliverable',
      actionId: 'new-deliverable',
      title: 'Scope New Deliverable',
      subtitle: 'Create a spec-backed deliverable in PropPulse AI',
      meta: 'Shortcut · N',
      keywords: 'create task deliverable spec',
    },
  ];
  const res = searchCommandEntries('deliverable', BUILDERS, PROJECTS, INITIAL_YARDS, actions);
  assert.equal(res.actions.length, 1);
  assert.equal(res.actions[0].actionId, 'new-deliverable');
  assert.equal(res.flat[0].kind, 'action');
});
