import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrgLogbookView, type OrgLogbookViewProps } from '../src/features/logbook/OrgLogbookView.tsx';
import { ApiError, api } from '../src/lib/api.ts';
import { describeOrgEvent } from '../src/lib/describe.ts';
import type { LogbookEvent, LogbookYardRef, Member } from '../src/lib/types.ts';
import { RouterProvider } from '../src/state/router.tsx';

const origWindow = (globalThis as { window?: unknown }).window;
const origFetch = globalThis.fetch;

function stubWindow(pathname = '/app/logbook') {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { pathname, search: '' } } });
}

afterEach(() => {
  if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
  else Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
  globalThis.fetch = origFetch;
});

const members: Member[] = [
  { userId: 'user-owner', email: 'grace@test.local', name: 'Grace Owner', role: 'owner', joinedAt: '2026-12-20T09:00:00.000Z' },
  { userId: 'user-builder', email: 'ada@test.local', name: 'Ada Builder', role: 'supervisor', joinedAt: '2026-12-21T09:00:00.000Z' },
  { userId: 'user-reviewer', email: 'ray@test.local', name: 'Ray Reviewer', role: 'reviewer', joinedAt: '2026-12-22T09:00:00.000Z' },
];

const yards: LogbookYardRef[] = [
  { id: 'yard-1', name: 'PropPulse AI', slug: 'proppulse-ai', status: 'launched', archivedAt: null },
  { id: 'yard-arch', name: 'Legacy Lab', slug: 'legacy-lab', status: 'in_dry_dock', archivedAt: '2026-12-27T04:00:00.000Z' },
];

function ev(overrides: Partial<LogbookEvent>): LogbookEvent {
  return {
    id: 1,
    orgId: 'org-1',
    yardId: null,
    actorUserId: 'user-owner',
    actorAgentSlug: null,
    verb: 'organization.created',
    subjectType: 'organization',
    subjectId: 'org-1',
    payload: { name: 'Northwind Studio', slug: 'northwind-studio' },
    createdAt: '2026-12-27T02:00:00.000Z',
    ...overrides,
  };
}

const mixedEvents: LogbookEvent[] = [
  ev({ id: 44, yardId: 'yard-arch', verb: 'yard.archived', subjectType: 'yard', subjectId: 'yard-arch', payload: { name: 'Legacy Lab', slug: 'legacy-lab' } }),
  ev({
    id: 43,
    yardId: 'yard-1',
    verb: 'deliverable.created',
    subjectType: 'deliverable',
    subjectId: 'del-1',
    actorUserId: null,
    actorAgentSlug: 'auditor',
    payload: { title: 'Checkout API', status: 'scoped', stageCount: 2 },
  }),
  ev({
    id: 42,
    verb: 'organization.member_role_changed',
    subjectType: 'user',
    subjectId: 'user-builder',
    payload: { from: 'builder', to: 'supervisor' },
  }),
  ev({ id: 41, verb: 'organization.member_added', subjectType: 'user', subjectId: 'user-reviewer', payload: { role: 'reviewer' } }),
  ev({ id: 40 }),
];

const noop = () => undefined;

function view(overrides: Partial<OrgLogbookViewProps> = {}): string {
  stubWindow();
  const props: OrgLogbookViewProps = {
    orgName: 'Northwind Studio',
    events: mixedEvents,
    yards,
    members,
    nextBefore: null,
    scope: 'all',
    loading: false,
    loadingMore: false,
    error: null,
    onScopeChange: noop,
    onLoadMore: noop,
    onRefresh: noop,
    ...overrides,
  };
  return renderToStaticMarkup(createElement(RouterProvider, null, createElement(OrgLogbookView, props)));
}

describe('Organization Logbook (M2.2, OD-37)', () => {
  it('renders organization-level events with an Organization chip and member names', () => {
    const html = view();
    assert.match(html, /<h1[^>]*>Logbook<\/h1>/);
    assert.match(html, /Northwind Studio/);
    assert.match(html, /Every recorded action in this organization, newest first\. Open a yard’s name to read only its activity\./);
    assert.match(html, /role="tablist" aria-label="Logbook scope"/);
    assert.match(html, /aria-selected="true"[^>]*>Everything/);
    assert.match(html, /aria-selected="false"[^>]*>Organization/);

    assert.match(html, /Organization created/);
    assert.match(html, /Member added/);
    assert.match(html, /Member role changed/);
    // Membership events resolve the subject's name from the member list.
    assert.match(html, /Ray Reviewer · reviewer/);
    assert.match(html, /Ada Builder · builder → supervisor/);
    // Exactly the three org-level events carry an Organization chip.
    assert.equal((html.match(/>Organization<\/span>/g) ?? []).length, 3);

    assert.match(html, /Beginning of this organization’s history/);
    assert.doesNotMatch(html, /Load older entries/);
  });

  it('renders yard events with a link to the yard Logbook, an archived marker and fallback chips', () => {
    const html = view({
      events: [
        ev({ id: 50, yardId: 'yard-arch', verb: 'yard.archived', subjectType: 'yard', subjectId: 'yard-arch', payload: { name: 'Legacy Lab' } }),
        ev({
          id: 49,
          yardId: 'yard-1',
          verb: 'deliverable.created',
          subjectType: 'deliverable',
          subjectId: 'del-1',
          actorUserId: null,
          actorAgentSlug: 'auditor',
          payload: { title: 'Checkout API', status: 'scoped', stageCount: 2 },
        }),
        ev({ id: 48, yardId: 'yard-ghost', verb: 'stage.completed', subjectType: 'deliverable', payload: { title: 'Load test' } }),
        ev({ id: 47, actorUserId: null, verb: 'yard.restored', subjectType: 'yard', payload: {} }),
      ],
    });
    assert.match(html, /href="\/app\/yards\/yard-1\?tab=logbook"/);
    assert.match(html, /title="Open PropPulse AI"/);
    assert.match(html, /href="\/app\/yards\/yard-arch\?tab=logbook"/);
    assert.match(html, /title="Open Legacy Lab \(archived\) — read-only"/);
    assert.match(html, /Legacy Lab<span[^>]*>· archived<\/span>/);
    // A yard id with no lookup entry still renders, without a dead link.
    assert.match(html, />Yard<\/span>/);
    assert.doesNotMatch(html, /yards\/yard-ghost/);
    // Attribution: agents, members and system actors.
    assert.match(html, /auditor · agent/);
    assert.match(html, /Grace Owner/);
    assert.match(html, /System/);
  });

  it('switches helper copy, tab state and empty states by scope', () => {
    const orgScope = view({ scope: 'organization', events: [mixedEvents[2]!, mixedEvents[3]!, mixedEvents[4]!] });
    assert.match(orgScope, /aria-selected="false"[^>]*>Everything/);
    assert.match(orgScope, /aria-selected="true"[^>]*>Organization/);
    assert.match(orgScope, /Organization-level events only — who joined the organization and role changes\./);
    assert.doesNotMatch(orgScope, /Yard archived/);

    const emptyOrg = view({ scope: 'organization', events: [] });
    assert.match(emptyOrg, /No organization-level events yet/);
    assert.match(emptyOrg, /Membership and organization changes are recorded here as they happen\./);

    const emptyAll = view({ events: [] });
    assert.match(emptyAll, /Nothing in the logbook yet/);
    assert.match(emptyAll, /Organization and yard activity is recorded here as it happens\./);
  });

  it('offers Load older entries while more history exists and shows the loading state', () => {
    const html = view({ nextBefore: 40 });
    assert.match(html, /Load older entries/);
    assert.doesNotMatch(html, /Beginning of this organization’s history/);

    const loadingMore = view({ nextBefore: 40, loadingMore: true });
    assert.match(loadingMore, /disabled=""[^>]*aria-busy="true"|aria-busy="true"[^>]*disabled=""/);
    assert.match(loadingMore, /Loading…/);
    assert.doesNotMatch(loadingMore, /Load older entries/);
  });

  it('shows a skeleton on first load, the error state on failure, and keeps entries on a failed refresh', () => {
    const loading = view({ events: [], loading: true });
    assert.match(loading, /animate-pulse/);
    assert.doesNotMatch(loading, /Nothing in the logbook yet/);
    assert.doesNotMatch(loading, /No organization-level events yet/);

    const failed = new ApiError(403, 'forbidden', 'You need the reviewer role or higher.');
    const errorOnly = view({ events: [], error: failed });
    assert.match(errorOnly, /role="alert"/);
    assert.match(errorOnly, /Not permitted/);
    assert.match(errorOnly, /You need the reviewer role or higher\./);
    assert.match(errorOnly, /forbidden/);
    assert.match(errorOnly, /Try again/);

    const withEntries = view({ error: failed, nextBefore: 40 });
    assert.match(withEntries, /Showing the last loaded entries — refresh failed: You need the reviewer role or higher\./);
    assert.match(withEntries, /Organization created/);
    assert.match(withEntries, /Load older entries/);
  });

  it('groups events by day with Today and Yesterday headers', () => {
    const now = new Date();
    const todayNoon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).toISOString();
    const yNoon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12).toISOString();
    const html = view({
      events: [ev({ id: 60, createdAt: todayNoon }), ev({ id: 59, createdAt: yNoon })],
    });
    assert.match(html, />Today<\/h3>/);
    assert.match(html, />Yesterday<\/h3>/);
    const todayIdx = html.indexOf('>Today</h3>');
    const yesterdayIdx = html.indexOf('>Yesterday</h3>');
    assert.ok(todayIdx >= 0 && yesterdayIdx > todayIdx, 'newest day comes first');
  });

  it('describeOrgEvent resolves membership subjects to member names and falls back cleanly', () => {
    assert.deepEqual(describeOrgEvent(ev({ verb: 'organization.member_added', subjectType: 'user', subjectId: 'user-reviewer', payload: { role: 'reviewer' } }), members), {
      title: 'Member added',
      detail: 'Ray Reviewer · reviewer',
      tone: 'neutral',
    });
    assert.deepEqual(
      describeOrgEvent(
        ev({ verb: 'organization.member_role_changed', subjectType: 'user', subjectId: 'user-builder', payload: { from: 'builder', to: 'supervisor' } }),
        members
      ),
      { title: 'Member role changed', detail: 'Ada Builder · builder → supervisor', tone: 'neutral' }
    );
    assert.deepEqual(
      describeOrgEvent(ev({ verb: 'organization.member_added', subjectType: 'user', subjectId: 'user-gone', payload: { role: 'builder' } }), members),
      { title: 'Member added', detail: 'builder', tone: 'neutral' }
    );
    assert.deepEqual(describeOrgEvent(ev({}), members), {
      title: 'Organization created',
      detail: 'Northwind Studio',
      tone: 'neutral',
    });
  });

  it('listOrgLogbook builds the org route with limit, before and scope', async () => {
    stubWindow();
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      urls.push(String(input));
      return new Response(JSON.stringify({ events: [], nextBefore: null, yards: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-org-logbook' },
      });
    }) as typeof fetch;

    await api.listOrgLogbook('org-1', { limit: 50 });
    await api.listOrgLogbook('org-1', { limit: 25, before: 42, scope: 'organization' });
    await api.listOrgLogbook('org-1', { scope: 'all' });
    await api.listOrgLogbook('org-1');

    assert.deepEqual(urls, [
      '/api/v1/orgs/org-1/logbook?limit=50',
      '/api/v1/orgs/org-1/logbook?limit=25&before=42&scope=organization',
      '/api/v1/orgs/org-1/logbook',
      '/api/v1/orgs/org-1/logbook',
    ]);
  });
});
