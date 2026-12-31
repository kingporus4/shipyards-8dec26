import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setupTestApp, type TestApp } from './helpers.ts';

const fullContract = {
  domainConstraint: 'Within yard scope',
  architecturalBoundary: 'Target module only',
  definitionOfDone: 'All stages done and passing evidence recorded',
};

describe('Logbook — organization timeline (M2.2, OD-37)', () => {
  let app: TestApp;

  before(async () => {
    app = await setupTestApp();
  });

  after(async () => {
    await app.close();
  });

  async function orgFeed(token: string, orgId: string, query = '') {
    return app.api('GET', `/api/v1/orgs/${orgId}/logbook${query}`, { token });
  }

  async function feed(token: string, orgId: string, query = '') {
    const res = await orgFeed(token, orgId, query);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body as { events: any[]; nextBefore: number | null; yards: any[] };
  }

  async function member(ownerToken: string, orgId: string, role: string) {
    const u = await app.register(role);
    const added = await app.addMember(ownerToken, orgId, u.email, role);
    assert.equal(added.status, 201, JSON.stringify(added.body));
    return u;
  }

  async function makeDeliverable(token: string, yardId: string, title: string) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token,
      body: { title, contract: fullContract, stages: [{ title: 'One' }, { title: 'Two' }] },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  function assertNewestFirst(events: any[]) {
    for (let i = 1; i < events.length; i += 1) {
      assert.ok(events[i - 1].id > events[i].id, `events not ordered newest-first at index ${i}`);
    }
  }

  test('returns organization-level and Yard events across every Yard, newest first, with attribution', async () => {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const builder = await member(owner.token, org.id, 'builder');
    const promoted = await app.addMember(owner.token, org.id, builder.email, 'supervisor');
    assert.equal(promoted.status, 200, JSON.stringify(promoted.body));

    const yardA = await app.createYard(owner.token, org.id, 'PropPulse AI');
    const yardB = await app.createYard(owner.token, org.id, 'Legacy Sandbox');
    const deliverable = await makeDeliverable(owner.token, yardA.id, 'Foundation schema');
    const moved = await app.api('POST', `/api/v1/deliverables/${deliverable.id}/status`, {
      token: owner.token,
      body: { to: 'executing' },
    });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));

    const page = await feed(owner.token, org.id, '?limit=100');
    const events = page.events;
    assertNewestFirst(events);
    assert.equal(page.nextBefore, null);

    // Organization-level events are readable here (they are never in a Yard's Logbook).
    const created = events.find((e) => e.verb === 'organization.created');
    assert.ok(created, 'organization.created is in the organization Logbook');
    assert.equal(created.yardId, null);
    assert.equal(created.actorUserId, owner.userId);
    assert.equal(created.subjectType, 'organization');
    assert.equal(created.subjectId, org.id);
    assert.deepEqual(created.payload, { name: org.name, slug: org.slug });

    const added = events.find((e) => e.verb === 'organization.member_added');
    assert.ok(added, 'organization.member_added is in the organization Logbook');
    assert.equal(added.yardId, null);
    assert.equal(added.actorUserId, owner.userId);
    assert.equal(added.subjectType, 'user');
    assert.equal(added.subjectId, builder.userId);
    assert.deepEqual(added.payload, { role: 'builder' });

    const changed = events.find((e) => e.verb === 'organization.member_role_changed');
    assert.ok(changed, 'organization.member_role_changed is in the organization Logbook');
    assert.equal(changed.yardId, null);
    assert.equal(changed.subjectId, builder.userId);
    assert.deepEqual(changed.payload, { from: 'builder', to: 'supervisor' });

    // Yard events from every Yard are present and carry their yardId.
    assert.equal(events.filter((e) => e.verb === 'yard.created').length, 2);
    assert.ok(events.some((e) => e.verb === 'yard.created' && e.yardId === yardA.id));
    assert.ok(events.some((e) => e.verb === 'yard.created' && e.yardId === yardB.id));
    assert.ok(events.some((e) => e.verb === 'deliverable.created' && e.yardId === yardA.id));
    assert.ok(events.some((e) => e.verb === 'deliverable.status_changed' && e.yardId === yardA.id));

    // The organization Logbook is the union of the Yard Logbooks plus org-level events.
    const yardLog = await app.api('GET', `/api/v1/yards/${yardA.id}/logbook?limit=100`, { token: owner.token });
    assert.equal(yardLog.status, 200);
    const yardIds = yardLog.body.events.map((e: any) => e.id);
    const orgYardIds = events.filter((e) => e.yardId === yardA.id).map((e) => e.id);
    assert.deepEqual(orgYardIds, yardIds, 'a Yard’s Logbook is exactly the org timeline slice for that Yard');
  });

  test('any member (reviewer+) reads the organization Logbook; outsiders 403, unknown org 404, no session 401', async () => {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const reviewer = await member(owner.token, org.id, 'reviewer');
    const builder = await member(owner.token, org.id, 'builder');
    const outsider = await app.register('outsider');
    await app.createYard(owner.token, org.id);

    for (const [who, token] of [
      ['owner', owner.token],
      ['reviewer', reviewer.token],
      ['builder', builder.token],
    ] as const) {
      const res = await orgFeed(token, org.id);
      assert.equal(res.status, 200, `${who} reads the organization Logbook: ${JSON.stringify(res.body)}`);
      assert.ok(res.body.events.length > 0, `${who} sees events`);
      assert.ok(res.body.events.some((e: any) => e.verb === 'organization.created'));
    }

    const denied = await orgFeed(outsider.token, org.id);
    assert.equal(denied.status, 403);
    assert.equal(denied.body.error.code, 'forbidden');

    const unknown = await orgFeed(owner.token, '00000000-0000-4000-8000-000000000000');
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.code, 'not_found');

    const anonymous = await app.api('GET', `/api/v1/orgs/${org.id}/logbook`);
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.body.error.code, 'unauthenticated');

    const malformed = await orgFeed(owner.token, 'not-a-uuid');
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, 'validation_failed');
  });

  test('is tenancy-scoped: another organization’s events and Yards never appear', async () => {
    const ownerA = await app.register('owner-a');
    const orgA = await app.createOrg(ownerA.token);
    const yardA = await app.createYard(ownerA.token, orgA.id, 'Alpha Yard');
    await makeDeliverable(ownerA.token, yardA.id, 'Alpha work');

    const ownerB = await app.register('owner-b');
    const orgB = await app.createOrg(ownerB.token);
    const yardB = await app.createYard(ownerB.token, orgB.id, 'Beta Yard');
    await makeDeliverable(ownerB.token, yardB.id, 'Beta work');

    const a = await feed(ownerA.token, orgA.id, '?limit=100');
    const b = await feed(ownerB.token, orgB.id, '?limit=100');

    assert.ok(a.events.length > 0 && b.events.length > 0);
    assert.ok(a.events.every((e) => e.orgId === orgA.id));
    assert.ok(b.events.every((e) => e.orgId === orgB.id));
    const bIds = new Set(b.events.map((e) => e.id));
    assert.ok(a.events.every((e) => !bIds.has(e.id)), 'no event of org B appears in org A’s Logbook');
    assert.ok(a.yards.every((y) => y.id !== yardB.id));
    assert.ok(b.yards.every((y) => y.id !== yardA.id));

    const crossA = await orgFeed(ownerB.token, orgA.id);
    assert.equal(crossA.status, 403);
    assert.equal(crossA.body.error.code, 'forbidden');
    const crossB = await orgFeed(ownerA.token, orgB.id);
    assert.equal(crossB.status, 403);
    assert.equal(crossB.body.error.code, 'forbidden');
  });

  test('cursor-paginates the whole organization history without gaps or duplicates', async () => {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    await member(owner.token, org.id, 'reviewer');
    const yard = await app.createYard(owner.token, org.id);
    for (let i = 1; i <= 8; i += 1) await makeDeliverable(owner.token, yard.id, `Item ${i}`);

    // organization.created + member_added + yard.created + 8 × deliverable.created = 11
    const all = await feed(owner.token, org.id, '?limit=100');
    assert.equal(all.events.length, 11);
    assert.equal(all.nextBefore, null);

    const walked: any[] = [];
    let before: number | undefined;
    let pages = 0;
    for (;;) {
      const page = await feed(owner.token, org.id, `?limit=4${before !== undefined ? `&before=${before}` : ''}`);
      pages += 1;
      assert.ok(page.events.length <= 4, 'limit is honoured');
      assertNewestFirst(page.events);
      walked.push(...page.events);
      if (page.nextBefore === null) break;
      assert.ok(Number.isInteger(page.nextBefore) && page.nextBefore > 0, 'nextBefore is a positive event id');
      assert.equal(page.nextBefore, page.events[page.events.length - 1].id, 'nextBefore is the last id of the page');
      before = page.nextBefore;
      assert.ok(pages < 10, 'pagination terminates');
    }

    assert.equal(pages, 3, '11 events at 4 per page = 3 pages');
    assert.deepEqual(
      walked.map((e) => e.id),
      all.events.map((e) => e.id),
      'paged walk equals the single-page list in the same order'
    );
    assert.equal(new Set(walked.map((e) => e.id)).size, walked.length, 'no duplicate events across pages');

    // `before` is exclusive: passing the first page's cursor returns only older events.
    const first = await feed(owner.token, org.id, '?limit=4');
    const cursor = first.nextBefore!;
    const older = await feed(owner.token, org.id, `?limit=100&before=${cursor}`);
    assert.ok(older.events.every((e) => e.id < cursor));
    assert.equal(older.events.length, 7);

    // Missing / nonsense limit falls back to the default (50) rather than failing.
    const fallback = await feed(owner.token, org.id, '?limit=abc');
    assert.equal(fallback.events.length, 11);
  });

  test('each page carries the Yards it references — including archived ones — and none for org-only pages', async () => {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const active = await app.createYard(owner.token, org.id, 'PropPulse AI');
    const legacy = await app.createYard(owner.token, org.id, 'Legacy Sandbox');
    await makeDeliverable(owner.token, active.id, 'Foundation schema');
    const archived = await app.api('POST', `/api/v1/yards/${legacy.id}/archive`, { token: owner.token, body: {} });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));

    const page = await feed(owner.token, org.id, '?limit=100');
    assert.equal(page.yards.length, 2, 'both referenced Yards are listed once each');
    const refA = page.yards.find((y) => y.id === active.id);
    const refB = page.yards.find((y) => y.id === legacy.id);
    assert.ok(refA && refB);
    assert.deepEqual(Object.keys(refA).sort(), ['archivedAt', 'id', 'name', 'slug', 'status']);
    assert.equal(refA.name, 'PropPulse AI');
    assert.equal(refA.slug, active.slug);
    assert.equal(refA.status, 'in_dry_dock');
    assert.equal(refA.archivedAt, null);
    assert.equal(refB.name, 'Legacy Sandbox');
    assert.equal(refB.status, 'in_dry_dock');
    assert.ok(typeof refB.archivedAt === 'string' && refB.archivedAt.length > 0, 'archived Yard is labelled, not hidden');

    // The lookup is per page: a page holding only Legacy Sandbox's archive event references only that Yard.
    const newest = await feed(owner.token, org.id, '?limit=1');
    assert.equal(newest.events.length, 1);
    assert.equal(newest.events[0].verb, 'yard.archived');
    assert.deepEqual(newest.yards.map((y) => y.id), [legacy.id]);

    // Org-only pages reference no Yards.
    const orgOnly = await feed(owner.token, org.id, '?limit=100&scope=organization');
    assert.ok(orgOnly.events.length > 0);
    assert.ok(orgOnly.events.every((e) => e.yardId === null));
    assert.deepEqual(orgOnly.yards, []);
  });

  test('scope=organization keeps only organization-level events and paginates within them; an unknown scope is refused', async () => {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const b1 = await member(owner.token, org.id, 'builder');
    await member(owner.token, org.id, 'reviewer');
    await app.addMember(owner.token, org.id, b1.email, 'admin');
    const yard = await app.createYard(owner.token, org.id);
    await makeDeliverable(owner.token, yard.id, 'Hidden from org-only scope');

    // organization.created + member_added ×2 + member_role_changed = 4 org-level events
    const orgOnly = await feed(owner.token, org.id, '?scope=organization&limit=100');
    assert.equal(orgOnly.events.length, 4);
    assert.deepEqual(
      orgOnly.events.map((e) => e.verb),
      ['organization.member_role_changed', 'organization.member_added', 'organization.member_added', 'organization.created']
    );
    assert.ok(orgOnly.events.every((e) => e.yardId === null));

    // Paging stays inside the filter.
    const p1 = await feed(owner.token, org.id, '?scope=organization&limit=2');
    assert.equal(p1.events.length, 2);
    assert.ok(p1.nextBefore !== null);
    const p2 = await feed(owner.token, org.id, `?scope=organization&limit=2&before=${p1.nextBefore}`);
    assert.equal(p2.events.length, 2);
    assert.equal(p2.nextBefore, null);
    assert.deepEqual([...p1.events, ...p2.events].map((e) => e.id), orgOnly.events.map((e) => e.id));

    // scope=all is the default.
    const explicitAll = await feed(owner.token, org.id, '?scope=all&limit=100');
    const defaultAll = await feed(owner.token, org.id, '?limit=100');
    assert.deepEqual(explicitAll.events.map((e) => e.id), defaultAll.events.map((e) => e.id));
    assert.ok(explicitAll.events.some((e) => e.yardId !== null));

    for (const bad of ['?scope=yards', '?scope=ALL', '?scope=all&scope=organization', '?scope=']) {
      const res = await orgFeed(owner.token, org.id, bad);
      assert.equal(res.status, 400, `${bad} → 400`);
      assert.equal(res.body.error.code, 'invalid_request');
      assert.equal(res.body.error.message, 'scope must be one of: all, organization.');
    }
  });

  test('reads are not events: the organization Logbook leaves the record untouched, and it stays append-only', async () => {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const reviewer = await member(owner.token, org.id, 'reviewer');
    const outsider = await app.register('outsider');
    const yard = await app.createYard(owner.token, org.id);
    await makeDeliverable(owner.token, yard.id, 'Untouched work');

    async function count() {
      const res = await app.pool.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM events WHERE org_id = $1',
        [org.id]
      );
      return res.rows[0]!.n;
    }

    const before = await count();
    assert.equal(before, 4);

    await feed(owner.token, org.id, '?limit=2');
    await feed(reviewer.token, org.id, '?limit=100&scope=organization');
    const denied = await orgFeed(outsider.token, org.id);
    assert.equal(denied.status, 403);
    const invalid = await orgFeed(owner.token, org.id, '?scope=bogus');
    assert.equal(invalid.status, 400);
    const unknown = await orgFeed(owner.token, '00000000-0000-4000-8000-000000000000');
    assert.equal(unknown.status, 404);

    assert.equal(await count(), before, 'reads and refused reads record no events');

    const first = await app.pool.query<{ id: string }>('SELECT id FROM events WHERE org_id = $1 ORDER BY id LIMIT 1', [org.id]);
    const eventId = first.rows[0]!.id;
    await assert.rejects(app.pool.query('UPDATE events SET verb = $1 WHERE id = $2', ['tampered', eventId]), /append-only/);
    await assert.rejects(app.pool.query('DELETE FROM events WHERE id = $1', [eventId]), /append-only/);
  });
});
