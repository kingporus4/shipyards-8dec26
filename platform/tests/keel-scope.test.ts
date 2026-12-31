import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setupTestApp, type TestApp } from './helpers.ts';

const fullContract = {
  domainConstraint: 'Within yard scope',
  architecturalBoundary: 'Target module only',
  definitionOfDone: 'All stages done and passing evidence recorded',
};

describe('Keel — yard scope, archive, ownership, dependencies, bounded lists (M2.1b)', () => {
  let app: TestApp;

  before(async () => {
    app = await setupTestApp();
  });

  after(async () => {
    await app.close();
  });

  async function freshYard(name = 'PropPulse AI') {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const yard = await app.createYard(owner.token, org.id, name);
    return { owner, org, yard };
  }

  async function member(
    owner: { token: string },
    orgId: string,
    role: string
  ): Promise<{ token: string; userId: string; email: string }> {
    const u = await app.register(role);
    const added = await app.addMember(owner.token, orgId, u.email, role);
    assert.equal(added.status, 201, JSON.stringify(added.body));
    return u;
  }

  async function makeDeliverable(
    token: string,
    yardId: string,
    body: Record<string, unknown> = {}
  ): Promise<{ deliverable: any; etag: string | null }> {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token,
      body: { title: 'Deliverable', contract: fullContract, ...body },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return { deliverable: res.body.deliverable, etag: res.headers.get('etag') };
  }

  async function detail(token: string, yardId: string, query = '') {
    const res = await app.api('GET', `/api/v1/yards/${yardId}${query}`, { token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body;
  }

  async function events(token: string, yardId: string): Promise<any[]> {
    const res = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.events;
  }

  function advance(d: any, token: string, to: string, headers?: Record<string, string>) {
    return app.api('POST', `/api/v1/deliverables/${d.id}/status`, { token, body: { to }, headers });
  }

  /** Drives a deliverable (completing its stages) to verified with a manual sign-off. */
  async function verify(ownerToken: string, yardId: string, d: any) {
    for (const s of d.stages) {
      if (!s.completed) {
        const r = await app.api('POST', `/api/v1/stages/${s.id}/complete`, {
          token: ownerToken,
          body: { completed: true },
        });
        assert.equal(r.status, 200, JSON.stringify(r.body));
      }
    }
    for (const to of ['executing', 'checks_passing']) {
      const r = await advance(d, ownerToken, to);
      assert.equal(r.status, 200, JSON.stringify(r.body));
    }
    const sign = await app.api('POST', `/api/v1/yards/${yardId}/evidence/manual-signoff`, {
      token: ownerToken,
      body: { deliverableId: d.id, note: 'Approved for verification in tests.' },
    });
    assert.equal(sign.status, 201, JSON.stringify(sign.body));
    const v = await advance(d, ownerToken, 'verified');
    assert.equal(v.status, 200, JSON.stringify(v.body));
    return v.body.deliverable;
  }

  // -------------------------------------------------------------------------

  test('OD-30 yard edit: If-Match guarded, strict body, role-gated, logged', async () => {
    const { owner, org, yard } = await freshYard();
    assert.equal(yard.archivedAt, null);
    assert.equal(yard.version, 1);
    assert.equal(yard.status, 'in_dry_dock');

    const noHeader = await app.api('PATCH', `/api/v1/yards/${yard.id}`, {
      token: owner.token,
      body: { name: 'Renamed' },
    });
    assert.equal(noHeader.status, 422);
    assert.equal(noHeader.body.error.code, 'precondition_required');

    const empty = await app.api('PATCH', `/api/v1/yards/${yard.id}`, {
      token: owner.token,
      body: {},
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(empty.status, 400);
    assert.equal(empty.body.error.code, 'invalid_request');

    const slug = await app.api('PATCH', `/api/v1/yards/${yard.id}`, {
      token: owner.token,
      body: { slug: 'nope' },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(slug.status, 400);
    assert.equal(slug.body.error.code, 'validation_failed');

    const renamed = await app.api('PATCH', `/api/v1/yards/${yard.id}`, {
      token: owner.token,
      body: { name: 'PropPulse v2', productBrief: 'A sharper brief.' },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
    assert.equal(renamed.body.yard.name, 'PropPulse v2');
    assert.equal(renamed.body.yard.productBrief, 'A sharper brief.');
    assert.equal(renamed.body.yard.slug, yard.slug);
    assert.equal(renamed.body.yard.version, 2);
    assert.equal(renamed.headers.get('etag'), '"v2"');

    const stale = await app.api('PATCH', `/api/v1/yards/${yard.id}`, {
      token: owner.token,
      body: { name: 'Stale' },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'version_conflict');
    assert.equal(stale.body.error.details.currentVersion, 2);

    const reviewer = await member(owner, org.id, 'reviewer');
    const denied = await app.api('PATCH', `/api/v1/yards/${yard.id}`, {
      token: reviewer.token,
      body: { name: 'No' },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(denied.status, 403);

    const outsider = await app.register('outsider');
    const outsiderRes = await app.api('PATCH', `/api/v1/yards/${yard.id}`, {
      token: outsider.token,
      body: { name: 'No' },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(outsiderRes.status, 403);

    const builder = await member(owner, org.id, 'builder');
    const byBuilder = await app.api('PATCH', `/api/v1/yards/${yard.id}`, {
      token: builder.token,
      body: { productBrief: 'Builder brief.' },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(byBuilder.status, 200, JSON.stringify(byBuilder.body));
    assert.equal(byBuilder.body.yard.version, 3);
    assert.equal(byBuilder.body.yard.name, 'PropPulse v2');
    assert.equal(byBuilder.body.yard.slug, yard.slug);

    const unknown = await app.api('PATCH', '/api/v1/yards/00000000-0000-4000-8000-000000000000', {
      token: owner.token,
      body: { name: 'Ghost' },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.code, 'not_found');

    const updated = (await events(owner.token, yard.id)).filter((e) => e.verb === 'yard.updated');
    assert.equal(updated.length, 2);
    assert.deepEqual(updated[0].payload, { fields: ['productBrief'], version: 3 });
    assert.deepEqual(updated[1].payload, { fields: ['name', 'productBrief'], version: 2 });
  });

  test('OD-29 yard lifecycle: hand-set transitions, never back to dry dock, admin+, logged', async () => {
    const { owner, org, yard } = await freshYard();
    const statusUrl = `/api/v1/yards/${yard.id}/status`;

    const bogus = await app.api('POST', statusUrl, { token: owner.token, body: { to: 'sunk' } });
    assert.equal(bogus.status, 422);
    assert.equal(bogus.body.error.code, 'invalid_status');

    const skip = await app.api('POST', statusUrl, { token: owner.token, body: { to: 'refitting' } });
    assert.equal(skip.status, 422);
    assert.equal(skip.body.error.code, 'invalid_transition');
    assert.deepEqual(skip.body.error.details, {
      from: 'in_dry_dock',
      to: 'refitting',
      allowedNext: ['launched'],
    });

    const builder = await member(owner, org.id, 'builder');
    const supervisor = await member(owner, org.id, 'supervisor');
    for (const u of [builder, supervisor]) {
      const res = await app.api('POST', statusUrl, { token: u.token, body: { to: 'launched' } });
      assert.equal(res.status, 403);
    }
    const outsider = await app.register('outsider');
    const outsiderRes = await app.api('POST', statusUrl, { token: outsider.token, body: { to: 'launched' } });
    assert.equal(outsiderRes.status, 403);

    const stale = await app.api('POST', statusUrl, {
      token: owner.token,
      body: { to: 'launched', expectedVersion: 5 },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'version_conflict');
    assert.equal(stale.body.error.details.currentVersion, 1);

    const admin = await member(owner, org.id, 'admin');
    const launched = await app.api('POST', statusUrl, {
      token: admin.token,
      body: { to: 'launched', expectedVersion: 1 },
    });
    assert.equal(launched.status, 200, JSON.stringify(launched.body));
    assert.equal(launched.body.yard.status, 'launched');
    assert.equal(launched.body.yard.version, 2);
    assert.equal(launched.headers.get('etag'), '"v2"');

    const backToDock = await app.api('POST', statusUrl, {
      token: owner.token,
      body: { to: 'in_dry_dock' },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(backToDock.status, 422);
    assert.equal(backToDock.body.error.code, 'invalid_transition');
    assert.deepEqual(backToDock.body.error.details.allowedNext, ['refitting']);

    const refit = await app.api('POST', statusUrl, {
      token: owner.token,
      body: { to: 'refitting' },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(refit.status, 200, JSON.stringify(refit.body));
    assert.equal(refit.body.yard.version, 3);
    const relaunched = await app.api('POST', statusUrl, { token: owner.token, body: { to: 'launched' } });
    assert.equal(relaunched.status, 200, JSON.stringify(relaunched.body));
    assert.equal(relaunched.body.yard.status, 'launched');
    assert.equal(relaunched.body.yard.version, 4);

    const d = await detail(owner.token, yard.id);
    assert.equal(d.yard.status, 'launched');
    assert.equal(d.yard.version, 4);

    const evs = (await events(owner.token, yard.id)).filter((e) => e.verb === 'yard.status_changed');
    assert.equal(evs.length, 3);
    assert.deepEqual(evs[2].payload, { from: 'in_dry_dock', to: 'launched', version: 2 });
    assert.deepEqual(evs[0].payload, { from: 'refitting', to: 'launched', version: 4 });
  });

  test('OD-30 yard archive: admin+, hidden from default lists, readable, every write refused, restorable', async () => {
    const { owner, org, yard } = await freshYard();
    const { deliverable } = await makeDeliverable(owner.token, yard.id, {
      title: 'Archive target',
      stages: [{ title: 'Only stage' }],
    });

    const builder = await member(owner, org.id, 'builder');
    const denied = await app.api('POST', `/api/v1/yards/${yard.id}/archive`, { token: builder.token, body: {} });
    assert.equal(denied.status, 403);

    const admin = await member(owner, org.id, 'admin');
    const archived = await app.api('POST', `/api/v1/yards/${yard.id}/archive`, {
      token: admin.token,
      body: { expectedVersion: 1 },
    });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));
    assert.ok(archived.body.yard.archivedAt);
    assert.equal(archived.body.yard.version, 2);
    assert.equal(archived.headers.get('etag'), '"v2"');

    const again = await app.api('POST', `/api/v1/yards/${yard.id}/archive`, { token: admin.token, body: {} });
    assert.equal(again.status, 200);
    assert.equal(again.body.yard.version, 2, 'idempotent archive does not bump the version');

    // Hidden from the default list, visible with includeArchived.
    const defList = await app.api('GET', `/api/v1/orgs/${org.id}/yards`, { token: owner.token });
    assert.equal(defList.status, 200);
    assert.equal(defList.body.yards.length, 0);
    const allList = await app.api('GET', `/api/v1/orgs/${org.id}/yards?includeArchived=true`, { token: owner.token });
    assert.equal(allList.status, 200);
    assert.equal(allList.body.yards.length, 1);
    assert.equal(allList.body.yards[0].id, yard.id);
    assert.ok(allList.body.yards[0].archivedAt);

    // Reads stay open.
    const reviewer = await member(owner, org.id, 'reviewer');
    const read = await detail(reviewer.token, yard.id);
    assert.ok(read.yard.archivedAt);
    assert.equal(read.deliverables.length, 1);

    // Every write is refused with 422 yard_archived.
    const yv = `"v${archived.body.yard.version}"`;
    const dv = `"v${deliverable.version}"`;
    const refused: Array<[string, string, unknown, Record<string, string>?]> = [
      ['PATCH', `/api/v1/yards/${yard.id}`, { name: 'No edits' }, { 'if-match': yv }],
      ['POST', `/api/v1/yards/${yard.id}/status`, { to: 'launched' }, undefined],
      ['POST', `/api/v1/yards/${yard.id}/deliverables`, { title: 'New one', contract: fullContract }, undefined],
      ['PATCH', `/api/v1/deliverables/${deliverable.id}`, { title: 'Edited' }, { 'if-match': dv }],
      ['POST', `/api/v1/deliverables/${deliverable.id}/status`, { to: 'executing' }, undefined],
      ['POST', `/api/v1/deliverables/${deliverable.id}/archive`, {}, { 'if-match': dv }],
      ['PUT', `/api/v1/deliverables/${deliverable.id}/owner`, { ownerUserId: owner.userId }, { 'if-match': dv }],
      ['POST', `/api/v1/deliverables/${deliverable.id}/stages`, { title: 'Extra' }, { 'if-match': dv }],
      ['POST', `/api/v1/stages/${deliverable.stages[0].id}/complete`, { completed: true }, undefined],
      ['POST', `/api/v1/yards/${yard.id}/evidence/manual-signoff`, { deliverableId: deliverable.id, note: 'Should be refused.' }, undefined],
      ['POST', `/api/v1/yards/${yard.id}/evidence/github-check`, { repo: 'vercel/next.js' }, undefined],
      ['POST', `/api/v1/yards/${yard.id}/agent-runs`, { mode: 'draft-deliverable' }, undefined],
    ];
    for (const [method, path, body, headers] of refused) {
      const res = await app.api(method, path, { token: owner.token, body, headers });
      assert.equal(res.status, 422, `${method} ${path}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.error.code, 'yard_archived', `${method} ${path}`);
    }

    const archivedEvs = (await events(owner.token, yard.id)).filter((e) => e.verb === 'yard.archived');
    assert.equal(archivedEvs.length, 1);
    assert.deepEqual(archivedEvs[0].payload, { name: yard.name, slug: yard.slug });

    // Restore: writes work again.
    const reviewerRestore = await app.api('POST', `/api/v1/yards/${yard.id}/restore`, { token: reviewer.token, body: {} });
    assert.equal(reviewerRestore.status, 403);
    const restored = await app.api('POST', `/api/v1/yards/${yard.id}/restore`, { token: admin.token, body: {} });
    assert.equal(restored.status, 200, JSON.stringify(restored.body));
    assert.equal(restored.body.yard.archivedAt, null);
    assert.equal(restored.body.yard.version, 3);

    const noop = await app.api('POST', `/api/v1/yards/${yard.id}/restore`, { token: admin.token, body: {} });
    assert.equal(noop.status, 200);
    assert.equal(noop.body.yard.version, 3, 'idempotent restore does not bump the version');

    const created = await makeDeliverable(owner.token, yard.id, { title: 'Back in business' });
    assert.equal(created.deliverable.position, 1);
    const stamped = (await events(owner.token, yard.id)).filter((e) => e.verb === 'yard.restored');
    assert.equal(stamped.length, 1);
    assert.deepEqual(stamped[0].payload, { name: yard.name, slug: yard.slug });

    const listed = await app.api('GET', `/api/v1/orgs/${org.id}/yards`, { token: owner.token });
    assert.equal(listed.body.yards.length, 1);
    assert.equal(listed.body.yards[0].archivedAt, null);
  });

  test('OD-30 deliverable archive: builder+, leaves momentum/lists, read-only, restorable, edges cleaned', async () => {
    const { owner, org, yard } = await freshYard();
    const { deliverable: a } = await makeDeliverable(owner.token, yard.id, {
      title: 'Blocker A',
      stages: [{ title: 'Stage one' }],
    });
    const { deliverable: b } = await makeDeliverable(owner.token, yard.id, { title: 'Blocked B' });

    const dep = await app.api('POST', `/api/v1/deliverables/${b.id}/dependencies`, {
      token: owner.token,
      body: { dependsOnId: a.id },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(dep.status, 201, JSON.stringify(dep.body));

    const reviewer = await member(owner, org.id, 'reviewer');
    const denied = await app.api('POST', `/api/v1/deliverables/${a.id}/archive`, { token: reviewer.token, body: {} });
    assert.equal(denied.status, 403);

    let d = await detail(owner.token, yard.id);
    assert.equal(d.momentum.totalDeliverables, 2);
    assert.equal(d.deliverables.find((x: any) => x.id === b.id).blocked, true);

    const builder = await member(owner, org.id, 'builder');
    const archived = await app.api('POST', `/api/v1/deliverables/${a.id}/archive`, { token: builder.token, body: {} });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));
    assert.ok(archived.body.deliverable.archivedAt);
    assert.equal(archived.body.deliverable.version, 2);
    assert.equal(archived.headers.get('etag'), '"v2"');

    const again = await app.api('POST', `/api/v1/deliverables/${a.id}/archive`, { token: owner.token, body: {} });
    assert.equal(again.status, 200);
    assert.equal(again.body.deliverable.version, 2, 'idempotent archive does not bump the version');

    d = await detail(owner.token, yard.id);
    assert.deepEqual(d.deliverables.map((x: any) => x.id), [b.id]);
    assert.equal(d.deliverablesPage.total, 1);
    assert.equal(d.momentum.totalDeliverables, 1);
    assert.deepEqual(d.archivedDeliverables.map((x: any) => x.id), [a.id]);
    assert.ok(d.archivedDeliverables[0].archivedAt);
    assert.equal(d.archivedDeliverablesTotal, 1);
    const bAfter = d.deliverables[0];
    assert.deepEqual(bAfter.dependsOn, []);
    assert.deepEqual(bAfter.blockedBy, []);
    assert.equal(bAfter.blocked, false);
    const aAfter = d.archivedDeliverables[0];
    assert.deepEqual(aAfter.blocks, []);

    const archivedEvent = (await events(owner.token, yard.id)).find((e) => e.verb === 'deliverable.archived');
    assert.deepEqual(archivedEvent.payload, { title: 'Blocker A', dependenciesRemoved: 1 });

    // Archived deliverables are read-only.
    const av = `"v${archived.body.deliverable.version}"`;
    const refused: Array<[string, string, unknown, Record<string, string>?]> = [
      ['PATCH', `/api/v1/deliverables/${a.id}`, { title: 'Edited' }, { 'if-match': av }],
      ['POST', `/api/v1/deliverables/${a.id}/status`, { to: 'executing' }, undefined],
      ['POST', `/api/v1/deliverables/${a.id}/stages`, { title: 'Extra' }, { 'if-match': av }],
      ['PUT', `/api/v1/deliverables/${a.id}/owner`, { ownerUserId: owner.userId }, { 'if-match': av }],
      ['POST', `/api/v1/deliverables/${a.id}/dependencies`, { dependsOnId: b.id }, { 'if-match': av }],
      ['POST', `/api/v1/stages/${a.stages[0].id}/complete`, { completed: true }, undefined],
      [
        'POST',
        `/api/v1/yards/${yard.id}/evidence/manual-signoff`,
        { deliverableId: a.id, note: 'Should be refused on archived.' },
        undefined,
      ],
    ];
    for (const [method, path, body, headers] of refused) {
      const res = await app.api(method, path, { token: owner.token, body, headers });
      assert.equal(res.status, 422, `${method} ${path}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.error.code, 'deliverable_archived', `${method} ${path}`);
    }

    // Restore brings it back into the active list and momentum with a fresh version.
    const restored = await app.api('POST', `/api/v1/deliverables/${a.id}/restore`, { token: owner.token, body: {} });
    assert.equal(restored.status, 200, JSON.stringify(restored.body));
    assert.equal(restored.body.deliverable.archivedAt, null);
    assert.equal(restored.body.deliverable.version, 3);
    d = await detail(owner.token, yard.id);
    assert.equal(d.momentum.totalDeliverables, 2);
    assert.equal(d.archivedDeliverablesTotal, 0);
    assert.ok((await events(owner.token, yard.id)).some((e) => e.verb === 'deliverable.restored'));

    // Archiving a verified deliverable is allowed (organisational, not an edit).
    const { deliverable: c } = await makeDeliverable(owner.token, yard.id, { title: 'Shipped C' });
    const verified = await verify(owner.token, yard.id, c);
    const archiveVerified = await app.api('POST', `/api/v1/deliverables/${c.id}/archive`, {
      token: owner.token,
      body: {},
    });
    assert.equal(archiveVerified.status, 200, JSON.stringify(archiveVerified.body));
    assert.equal(archiveVerified.body.deliverable.status, 'verified');
    assert.ok(archiveVerified.body.deliverable.archivedAt);
  });

  test('OD-30 stage editing: add, rename, reorder, remove — versioned, permissioned, logged', async () => {
    const { owner, org, yard } = await freshYard();
    const { deliverable: d } = await makeDeliverable(owner.token, yard.id, {
      title: 'Stage edit target',
      stages: [{ title: 'A' }, { title: 'B' }, { title: 'C' }],
    });
    const id = d.id;
    const ids = (res: any) => res.body.deliverable.stages.map((s: any) => s.id);

    // If-Match is required and stale versions conflict.
    const noHeader = await app.api('POST', `/api/v1/deliverables/${id}/stages`, { token: owner.token, body: { title: 'D' } });
    assert.equal(noHeader.status, 422);
    assert.equal(noHeader.body.error.code, 'precondition_required');
    const stale = await app.api('POST', `/api/v1/deliverables/${id}/stages`, {
      token: owner.token,
      body: { title: 'D' },
      headers: { 'if-match': '"v99"' },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'version_conflict');

    // Add.
    const added = await app.api('POST', `/api/v1/deliverables/${id}/stages`, {
      token: owner.token,
      body: { title: 'D' },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    assert.equal(added.headers.get('etag'), '"v2"');
    assert.deepEqual(
      added.body.deliverable.stages.map((s: any) => [s.title, s.position]),
      [['A', 0], ['B', 1], ['C', 2], ['D', 3]]
    );
    const aId = ids(added)[0];
    const cId = ids(added)[2];

    // Rename, then a no-op rename that neither bumps nor logs.
    const renamed = await app.api('PATCH', `/api/v1/deliverables/${id}/stages/${cId}`, {
      token: owner.token,
      body: { title: 'C2' },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
    assert.equal(renamed.body.deliverable.version, 3);
    assert.equal(renamed.body.deliverable.stages[2].id, cId);
    assert.equal(renamed.body.deliverable.stages[2].title, 'C2');
    const noopRename = await app.api('PATCH', `/api/v1/deliverables/${id}/stages/${cId}`, {
      token: owner.token,
      body: { title: 'C2' },
      headers: { 'if-match': '"v3"' },
    });
    assert.equal(noopRename.status, 200);
    assert.equal(noopRename.body.deliverable.version, 3);

    // Unknown stage → 404.
    const ghostStage = await app.api('PATCH', `/api/v1/deliverables/${id}/stages/00000000-0000-4000-8000-000000000000`, {
      token: owner.token,
      body: { title: 'Ghost' },
      headers: { 'if-match': '"v3"' },
    });
    assert.equal(ghostStage.status, 404);
    assert.equal(ghostStage.body.error.code, 'not_found');

    // Reorder: D, B, A, C2.
    let order = ids(renamed);
    assert.equal(order.length, 4);
    const target = [order[3], order[1], order[0], order[2]];
    const reordered = await app.api('PUT', `/api/v1/deliverables/${id}/stages/order`, {
      token: owner.token,
      body: { stageIds: target },
      headers: { 'if-match': '"v3"' },
    });
    assert.equal(reordered.status, 200, JSON.stringify(reordered.body));
    assert.equal(reordered.body.deliverable.version, 4);
    assert.deepEqual(
      reordered.body.deliverable.stages.map((s: any) => [s.title, s.position]),
      [['D', 0], ['B', 1], ['A', 2], ['C2', 3]]
    );
    assert.deepEqual(ids(reordered), target);

    const sameOrder = await app.api('PUT', `/api/v1/deliverables/${id}/stages/order`, {
      token: owner.token,
      body: { stageIds: target },
      headers: { 'if-match': '"v4"' },
    });
    assert.equal(sameOrder.status, 200);
    assert.equal(sameOrder.body.deliverable.version, 4, 'no-op reorder does not bump');

    const missing = await app.api('PUT', `/api/v1/deliverables/${id}/stages/order`, {
      token: owner.token,
      body: { stageIds: target.slice(0, 3) },
      headers: { 'if-match': '"v4"' },
    });
    assert.equal(missing.status, 422);
    assert.equal(missing.body.error.code, 'stage_order_invalid');
    assert.deepEqual(missing.body.error.details.expected, target);
    assert.deepEqual(missing.body.error.details.received, target.slice(0, 3));

    const duplicate = await app.api('PUT', `/api/v1/deliverables/${id}/stages/order`, {
      token: owner.token,
      body: { stageIds: [target[0], target[0], target[1], target[2]] },
      headers: { 'if-match': '"v4"' },
    });
    assert.equal(duplicate.status, 422);
    assert.equal(duplicate.body.error.code, 'stage_order_invalid');

    // A stage from another deliverable is not a valid permutation member.
    const { deliverable: other } = await makeDeliverable(owner.token, yard.id, {
      title: 'Other deliverable',
      stages: [{ title: 'Foreign' }],
    });
    const cross = await app.api('PUT', `/api/v1/deliverables/${id}/stages/order`, {
      token: owner.token,
      body: { stageIds: [other.stages[0].id, target[1], target[2], target[3]] },
      headers: { 'if-match': '"v4"' },
    });
    assert.equal(cross.status, 422);
    assert.equal(cross.body.error.code, 'stage_order_invalid');

    // Stage completion never bumps the deliverable version.
    const completed = await app.api('POST', `/api/v1/stages/${aId}/complete`, {
      token: owner.token,
      body: { completed: true },
    });
    assert.equal(completed.status, 200);
    assert.equal(completed.body.stage.completed, true);
    const afterToggle = await detail(owner.token, yard.id);
    assert.equal(afterToggle.deliverables.find((x: any) => x.id === id).version, 4);

    // Remove a completed stage: positions repack to 0..n-1 and the event records wasCompleted.
    const removed = await app.api('DELETE', `/api/v1/deliverables/${id}/stages/${aId}`, {
      token: owner.token,
      headers: { 'if-match': '"v4"' },
    });
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.equal(removed.body.deliverable.version, 5);
    assert.deepEqual(
      removed.body.deliverable.stages.map((s: any) => [s.title, s.position]),
      [['D', 0], ['B', 1], ['C2', 2]]
    );
    const ghostDelete = await app.api('DELETE', `/api/v1/deliverables/${id}/stages/${aId}`, {
      token: owner.token,
      headers: { 'if-match': '"v5"' },
    });
    assert.equal(ghostDelete.status, 404);

    // Reviewer can read but not edit stages.
    const reviewer = await member(owner, org.id, 'reviewer');
    const denied = await app.api('POST', `/api/v1/deliverables/${id}/stages`, {
      token: reviewer.token,
      body: { title: 'Nope' },
      headers: { 'if-match': '"v5"' },
    });
    assert.equal(denied.status, 403);

    const evs = await events(owner.token, yard.id);
    const count = (verb: string) => evs.filter((e) => e.verb === verb).length;
    assert.equal(count('stage.added'), 1);
    assert.equal(count('stage.renamed'), 1);
    assert.equal(count('stage.reordered'), 1);
    assert.equal(count('stage.removed'), 1);
    assert.deepEqual(evs.find((e) => e.verb === 'stage.renamed').payload, {
      deliverableId: id,
      deliverableTitle: 'Stage edit target',
      stageId: cId,
      from: 'C',
      to: 'C2',
    });
    assert.deepEqual(evs.find((e) => e.verb === 'stage.reordered').payload.order, ['D', 'B', 'A', 'C2']);
    assert.equal(evs.find((e) => e.verb === 'stage.removed').payload.wasCompleted, true);
    assert.equal(evs.find((e) => e.verb === 'stage.added').payload.position, 3);
  });

  test('OD-30 stage limits and verified freeze', async () => {
    const { owner, yard } = await freshYard();
    const many = Array.from({ length: 29 }, (_, i) => ({ title: `Step ${i + 1}` }));
    const { deliverable } = await makeDeliverable(owner.token, yard.id, { title: 'Almost full', stages: many });
    const thirtieth = await app.api('POST', `/api/v1/deliverables/${deliverable.id}/stages`, {
      token: owner.token,
      body: { title: 'Step 30' },
      headers: { 'if-match': `"v${deliverable.version}"` },
    });
    assert.equal(thirtieth.status, 201, JSON.stringify(thirtieth.body));
    assert.equal(thirtieth.body.deliverable.stages.length, 30);
    const overflow = await app.api('POST', `/api/v1/deliverables/${deliverable.id}/stages`, {
      token: owner.token,
      body: { title: 'Step 31' },
      headers: { 'if-match': `"v${thirtieth.body.deliverable.version}"` },
    });
    assert.equal(overflow.status, 422);
    assert.equal(overflow.body.error.code, 'stage_limit_reached');
    assert.equal(overflow.body.error.details.limit, 30);

    const tooMany = Array.from({ length: 31 }, (_, i) => ({ title: `Over ${i + 1}` }));
    const rejected = await app.api('POST', `/api/v1/yards/${yard.id}/deliverables`, {
      token: owner.token,
      body: { title: 'Too many stages', contract: fullContract, stages: tooMany },
    });
    assert.equal(rejected.status, 400);

    // Verified deliverables freeze every stage edit.
    const { deliverable: v1 } = await makeDeliverable(owner.token, yard.id, {
      title: 'Frozen',
      stages: [{ title: 'Only' }],
    });
    const verified = await verify(owner.token, yard.id, v1);
    const vh = `"v${verified.version}"`;
    const frozen: Array<[string, string, unknown?]> = [
      ['POST', `/api/v1/deliverables/${v1.id}/stages`, { title: 'Late addition' }],
      ['PATCH', `/api/v1/deliverables/${v1.id}/stages/${v1.stages[0].id}`, { title: 'Renamed late' }],
      ['PUT', `/api/v1/deliverables/${v1.id}/stages/order`, { stageIds: [v1.stages[0].id] }],
      ['DELETE', `/api/v1/deliverables/${v1.id}/stages/${v1.stages[0].id}`, undefined],
    ];
    for (const [method, path, body] of frozen) {
      const res = await app.api(method, path, { token: owner.token, body, headers: { 'if-match': vh } });
      assert.equal(res.status, 422, `${method} ${path}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.error.code, 'deliverable_frozen', `${method} ${path}`);
    }
  });

  test('OD-7 ownership: set/clear, member validation, verified allowed, archived refused, logged', async () => {
    const { owner, org, yard } = await freshYard();
    const { deliverable } = await makeDeliverable(owner.token, yard.id, { title: 'Owned work' });
    const id = deliverable.id;
    const builder = await member(owner, org.id, 'builder');
    const url = `/api/v1/deliverables/${id}/owner`;

    assert.equal(deliverable.owner, null);

    const noHeader = await app.api('PUT', url, { token: owner.token, body: { ownerUserId: owner.userId } });
    assert.equal(noHeader.status, 422);
    assert.equal(noHeader.body.error.code, 'precondition_required');

    const stale = await app.api('PUT', url, {
      token: owner.token,
      body: { ownerUserId: owner.userId },
      headers: { 'if-match': '"v9"' },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'version_conflict');

    const assigned = await app.api('PUT', url, {
      token: builder.token,
      body: { ownerUserId: owner.userId },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
    assert.equal(assigned.headers.get('etag'), '"v2"');
    assert.equal(assigned.body.deliverable.version, 2);
    assert.deepEqual(assigned.body.deliverable.owner, {
      userId: owner.userId,
      name: 'owner',
      email: owner.email,
    });

    // The detail read hydrates the owner too.
    const d = await detail(owner.token, yard.id);
    assert.equal(d.deliverables[0].owner.userId, owner.userId);

    const same = await app.api('PUT', url, {
      token: owner.token,
      body: { ownerUserId: owner.userId },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(same.status, 200);
    assert.equal(same.body.deliverable.version, 2, 'no-op owner write does not bump');

    // Non-members are refused with the same code whether or not the user exists.
    const outsider = await app.register('outsider');
    for (const candidate of [outsider.userId, '00000000-0000-4000-8000-000000000000']) {
      const res = await app.api('PUT', url, {
        token: owner.token,
        body: { ownerUserId: candidate },
        headers: { 'if-match': '"v2"' },
      });
      assert.equal(res.status, 422);
      assert.equal(res.body.error.code, 'owner_not_member');
      assert.equal(res.body.error.details.ownerUserId, candidate);
    }

    const reviewer = await member(owner, org.id, 'reviewer');
    const denied = await app.api('PUT', url, {
      token: reviewer.token,
      body: { ownerUserId: owner.userId },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(denied.status, 403);

    const outsiderOwner = await app.register('outsider-owner');
    const otherOrg = await app.createOrg(outsiderOwner.token);
    const otherYard = await app.createYard(outsiderOwner.token, otherOrg.id, 'Other yard');
    const otherDeliv = await makeDeliverable(outsiderOwner.token, otherYard.id, { title: 'Foreign' });
    const crossOrg = await app.api('PUT', `/api/v1/deliverables/${otherDeliv.deliverable.id}/owner`, {
      token: owner.token,
      body: { ownerUserId: owner.userId },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(crossOrg.status, 403);

    // Clear.
    const cleared = await app.api('PUT', url, {
      token: owner.token,
      body: { ownerUserId: null },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
    assert.equal(cleared.body.deliverable.owner, null);
    assert.equal(cleared.body.deliverable.version, 3);

    // Ownership is a responsibility label, not scope: allowed on a verified deliverable.
    const verified = await verify(owner.token, yard.id, cleared.body.deliverable);
    assert.equal(verified.status, 'verified');
    const onVerified = await app.api('PUT', url, {
      token: owner.token,
      body: { ownerUserId: builder.userId },
      headers: { 'if-match': `"v${verified.version}"` },
    });
    assert.equal(onVerified.status, 200, JSON.stringify(onVerified.body));
    assert.equal(onVerified.body.deliverable.owner.userId, builder.userId);

    // Archived deliverables refuse owner changes.
    const archived = await app.api('POST', `/api/v1/deliverables/${id}/archive`, { token: owner.token, body: {} });
    assert.equal(archived.status, 200);
    const onArchived = await app.api('PUT', url, {
      token: owner.token,
      body: { ownerUserId: null },
      headers: { 'if-match': `"v${archived.body.deliverable.version}"` },
    });
    assert.equal(onArchived.status, 422);
    assert.equal(onArchived.body.error.code, 'deliverable_archived');

    const ownerEvents = (await events(owner.token, yard.id)).filter((e) => e.verb === 'deliverable.owner_changed');
    assert.equal(ownerEvents.length, 3);
    const oldest = ownerEvents[2];
    assert.deepEqual(oldest.payload, {
      deliverableId: id,
      deliverableTitle: 'Owned work',
      ownerUserId: owner.userId,
      ownerName: 'owner',
    });
    const clearedEvent = ownerEvents[1];
    assert.equal(clearedEvent.payload.ownerUserId, null);
    assert.equal(clearedEvent.payload.ownerName, null);
    const builderEvent = ownerEvents[0];
    assert.equal(builderEvent.payload.ownerUserId, builder.userId);
    assert.equal(builderEvent.payload.ownerName, 'builder');
  });

  test('OD-8 dependencies: same-yard edges, no self/cycles, removable, informative only', async () => {
    const { owner, org, yard } = await freshYard();
    const { deliverable: a } = await makeDeliverable(owner.token, yard.id, { title: 'Alpha' });
    const { deliverable: b } = await makeDeliverable(owner.token, yard.id, { title: 'Beta' });
    const { deliverable: c } = await makeDeliverable(owner.token, yard.id, { title: 'Gamma' });
    const depUrl = (id: string) => `/api/v1/deliverables/${id}/dependencies`;

    const noHeader = await app.api('POST', depUrl(b.id), { token: owner.token, body: { dependsOnId: a.id } });
    assert.equal(noHeader.status, 422);
    assert.equal(noHeader.body.error.code, 'precondition_required');

    const stale = await app.api('POST', depUrl(b.id), {
      token: owner.token,
      body: { dependsOnId: a.id },
      headers: { 'if-match': '"v7"' },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'version_conflict');

    // B depends on A.
    const added = await app.api('POST', depUrl(b.id), {
      token: owner.token,
      body: { dependsOnId: a.id },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    assert.equal(added.headers.get('etag'), '"v2"');
    assert.deepEqual(added.body.deliverable.dependsOn, [{ id: a.id, title: 'Alpha', status: 'scoped' }]);
    assert.deepEqual(added.body.deliverable.blockedBy, [{ id: a.id, title: 'Alpha', status: 'scoped' }]);
    assert.equal(added.body.deliverable.blocked, true);

    let d = await detail(owner.token, yard.id);
    assert.deepEqual(d.deliverables.find((x: any) => x.id === a.id).blocks, [
      { id: b.id, title: 'Beta', status: 'scoped' },
    ]);
    assert.equal(d.deliverables.find((x: any) => x.id === a.id).blocked, false);
    assert.equal(d.deliverables.find((x: any) => x.id === c.id).blocked, false);

    // Duplicate add is an idempotent no-op.
    const dup = await app.api('POST', depUrl(b.id), {
      token: owner.token,
      body: { dependsOnId: a.id },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(dup.status, 201);
    assert.equal(dup.body.deliverable.version, 2);

    // Self.
    const self = await app.api('POST', depUrl(b.id), {
      token: owner.token,
      body: { dependsOnId: b.id },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(self.status, 422);
    assert.equal(self.body.error.code, 'dependency_invalid');
    assert.equal(self.body.error.details.reason, 'self');

    // Missing and cross-org targets are 404; cross-yard is 422 dependency_invalid.
    const missing = await app.api('POST', depUrl(b.id), {
      token: owner.token,
      body: { dependsOnId: '00000000-0000-4000-8000-000000000000' },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, 'not_found');

    const stranger = await app.register('stranger');
    const strangerOrg = await app.createOrg(stranger.token);
    const strangerYard = await app.createYard(stranger.token, strangerOrg.id, 'Stranger yard');
    const { deliverable: foreign } = await makeDeliverable(stranger.token, strangerYard.id, { title: 'Foreign' });
    const otherOrgRes = await app.api('POST', depUrl(b.id), {
      token: owner.token,
      body: { dependsOnId: foreign.id },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(otherOrgRes.status, 404);
    assert.equal(otherOrgRes.body.error.code, 'not_found');

    const yard2 = await app.createYard(owner.token, org.id, 'Second yard');
    const { deliverable: elsewhere } = await makeDeliverable(owner.token, yard2.id, { title: 'Elsewhere' });
    const crossYard = await app.api('POST', depUrl(b.id), {
      token: owner.token,
      body: { dependsOnId: elsewhere.id },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(crossYard.status, 422);
    assert.equal(crossYard.body.error.code, 'dependency_invalid');
    assert.equal(crossYard.body.error.details.reason, 'cross_yard');

    // Archived targets are refused.
    const archivedTarget = await app.api('POST', `/api/v1/deliverables/${elsewhere.id}/archive`, {
      token: owner.token,
      body: {},
    });
    assert.equal(archivedTarget.status, 200);
    const { deliverable: sameYardArchived } = await makeDeliverable(owner.token, yard.id, { title: 'Soon archived' });
    const archiveSame = await app.api('POST', `/api/v1/deliverables/${sameYardArchived.id}/archive`, {
      token: owner.token,
      body: {},
    });
    assert.equal(archiveSame.status, 200);
    const toArchived = await app.api('POST', depUrl(b.id), {
      token: owner.token,
      body: { dependsOnId: sameYardArchived.id },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(toArchived.status, 422);
    assert.equal(toArchived.body.error.code, 'dependency_invalid');
    assert.equal(toArchived.body.error.details.reason, 'archived');

    // Two-node cycle: A → B while B → A exists.
    const twoCycle = await app.api('POST', depUrl(a.id), {
      token: owner.token,
      body: { dependsOnId: b.id },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(twoCycle.status, 422);
    assert.equal(twoCycle.body.error.code, 'dependency_cycle');
    assert.equal(twoCycle.body.error.details.deliverableId, a.id);
    assert.equal(twoCycle.body.error.details.dependsOnId, b.id);
    assert.deepEqual(twoCycle.body.error.details.cycle, [a.id, b.id, a.id]);
    assert.match(twoCycle.body.error.message, /Alpha → Beta → Alpha/);

    // Three-node cycle: C → B (ok), then A → C is refused with the full chain.
    const cOnB = await app.api('POST', depUrl(c.id), {
      token: owner.token,
      body: { dependsOnId: b.id },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(cOnB.status, 201, JSON.stringify(cOnB.body));
    const threeCycle = await app.api('POST', depUrl(a.id), {
      token: owner.token,
      body: { dependsOnId: c.id },
      headers: { 'if-match': '"v1"' },
    });
    assert.equal(threeCycle.status, 422);
    assert.equal(threeCycle.body.error.code, 'dependency_cycle');
    assert.deepEqual(threeCycle.body.error.details.cycle, [a.id, c.id, b.id, a.id]);
    assert.match(threeCycle.body.error.message, /Alpha → Gamma → Beta → Alpha/);

    // Reviewer cannot add dependencies.
    const reviewer = await member(owner, org.id, 'reviewer');
    const denied = await app.api('POST', depUrl(c.id), {
      token: reviewer.token,
      body: { dependsOnId: a.id },
      headers: { 'if-match': '"v2"' },
    });
    assert.equal(denied.status, 403);

    // Dependencies are informative: B (blocked on A) can still move forward.
    const moved = await advance(b, owner.token, 'executing');
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.equal(moved.body.deliverable.blocked, true);

    // Remove the edge: needs If-Match, then is 404 on retry.
    const noHeaderDelete = await app.api('DELETE', `${depUrl(b.id)}/${a.id}`, { token: owner.token });
    assert.equal(noHeaderDelete.status, 422);
    assert.equal(noHeaderDelete.body.error.code, 'precondition_required');
    const removed = await app.api('DELETE', `${depUrl(b.id)}/${a.id}`, {
      token: owner.token,
      headers: { 'if-match': `"v${moved.body.deliverable.version}"` },
    });
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.deepEqual(removed.body.deliverable.dependsOn, []);
    assert.deepEqual(removed.body.deliverable.blockedBy, []);
    assert.equal(removed.body.deliverable.blocked, false);
    const removedAgain = await app.api('DELETE', `${depUrl(b.id)}/${a.id}`, {
      token: owner.token,
      headers: { 'if-match': `"v${removed.body.deliverable.version}"` },
    });
    assert.equal(removedAgain.status, 404);
    assert.equal(removedAgain.body.error.code, 'not_found');

    // Depending on a verified deliverable is allowed and reads as unblocked.
    const verifiedA = await verify(owner.token, yard.id, a);
    assert.equal(verifiedA.status, 'verified');
    const onVerified = await app.api('POST', depUrl(b.id), {
      token: owner.token,
      body: { dependsOnId: a.id },
      headers: { 'if-match': `"v${removed.body.deliverable.version}"` },
    });
    assert.equal(onVerified.status, 201, JSON.stringify(onVerified.body));
    assert.deepEqual(onVerified.body.deliverable.dependsOn, [{ id: a.id, title: 'Alpha', status: 'verified' }]);
    assert.deepEqual(onVerified.body.deliverable.blockedBy, []);
    assert.equal(onVerified.body.deliverable.blocked, false);

    // A verified deliverable freezes its dependency list.
    const { deliverable: v2 } = await makeDeliverable(owner.token, yard.id, { title: 'Verified blocker' });
    const verifiedV2 = await verify(owner.token, yard.id, v2);
    const frozen = await app.api('POST', depUrl(v2.id), {
      token: owner.token,
      body: { dependsOnId: a.id },
      headers: { 'if-match': `"v${verifiedV2.version}"` },
    });
    assert.equal(frozen.status, 422);
    assert.equal(frozen.body.error.code, 'deliverable_frozen');

    const evs = await events(owner.token, yard.id);
    const addedEvents = evs.filter((e) => e.verb === 'deliverable.dependency_added');
    assert.equal(addedEvents.length, 3, 'B→A (once), C→B, B→A again after removal');
    assert.deepEqual(addedEvents[addedEvents.length - 1].payload, {
      deliverableId: b.id,
      deliverableTitle: 'Beta',
      dependsOnId: a.id,
      dependsOnTitle: 'Alpha',
    });
    const removedEvent = evs.find((e) => e.verb === 'deliverable.dependency_removed');
    assert.deepEqual(removedEvent.payload, {
      deliverableId: b.id,
      deliverableTitle: 'Beta',
      dependsOnId: a.id,
      dependsOnTitle: 'Alpha',
    });
  });

  test('OD-8 derived reviewState: lifecycle + evidence, never stored', async () => {
    const { owner, yard } = await freshYard();
    const { deliverable } = await makeDeliverable(owner.token, yard.id, { title: 'Review state probe' });
    const state = async () => (await detail(owner.token, yard.id)).deliverables.find((x: any) => x.id === deliverable.id).reviewState;

    assert.equal(deliverable.reviewState, 'not_in_review');
    assert.equal((await advance(deliverable, owner.token, 'executing')).body.deliverable.reviewState, 'not_in_review');
    const passing = await advance(deliverable, owner.token, 'checks_passing');
    assert.equal(passing.body.deliverable.reviewState, 'awaiting_evidence');
    const sign = await app.api('POST', `/api/v1/yards/${yard.id}/evidence/manual-signoff`, {
      token: owner.token,
      body: { deliverableId: deliverable.id, note: 'Signed off before verification.' },
    });
    assert.equal(sign.status, 201);
    assert.equal(await state(), 'evidence_on_record');
    const verified = await advance(deliverable, owner.token, 'verified');
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.equal(verified.body.deliverable.reviewState, 'closed');
    assert.equal(await state(), 'closed');
  });

  test('OD-31 bounded lists: paging, momentum over all active, invalid params, cap 500', async () => {
    const { owner, org, yard } = await freshYard();
    const created: any[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const { deliverable } = await makeDeliverable(owner.token, yard.id, { title: `Item ${i}` });
      created.push(deliverable);
    }

    let page = await detail(owner.token, yard.id, '?limit=2');
    assert.deepEqual(page.deliverables.map((x: any) => x.position), [0, 1]);
    assert.deepEqual(page.deliverablesPage, { limit: 2, after: null, returned: 2, total: 5, nextAfter: 1 });
    assert.equal(page.momentum.totalDeliverables, 5);
    assert.equal(page.deliverables[0].title, 'Item 1');
    assert.ok(Array.isArray(page.deliverables[0].stages));
    assert.equal(page.deliverables[0].owner, null);
    assert.equal(page.deliverables[0].reviewState, 'not_in_review');

    page = await detail(owner.token, yard.id, '?limit=2&after=1');
    assert.deepEqual(page.deliverables.map((x: any) => x.position), [2, 3]);
    assert.deepEqual(page.deliverablesPage, { limit: 2, after: 1, returned: 2, total: 5, nextAfter: 3 });

    page = await detail(owner.token, yard.id, '?limit=2&after=3');
    assert.deepEqual(page.deliverables.map((x: any) => x.position), [4]);
    assert.deepEqual(page.deliverablesPage, { limit: 2, after: 3, returned: 1, total: 5, nextAfter: null });

    // Default and clamped limits, tolerated junk.
    page = await detail(owner.token, yard.id);
    assert.equal(page.deliverablesPage.limit, 50);
    assert.equal(page.deliverablesPage.returned, 5);
    assert.equal(page.deliverablesPage.nextAfter, null);
    page = await detail(owner.token, yard.id, '?limit=500');
    assert.equal(page.deliverablesPage.limit, 100);
    page = await detail(owner.token, yard.id, '?limit=abc&after=abc');
    assert.equal(page.deliverablesPage.limit, 50);
    assert.equal(page.deliverablesPage.after, null);
    page = await detail(owner.token, yard.id, '?after=-3');
    assert.equal(page.deliverablesPage.after, null);
    assert.equal(page.deliverablesPage.returned, 5);
    page = await detail(owner.token, yard.id, '?after=999');
    assert.equal(page.deliverablesPage.returned, 0);
    assert.equal(page.deliverablesPage.nextAfter, null);

    // Archived deliverables leave the active page and momentum but stay listed separately.
    const archived = await app.api('POST', `/api/v1/deliverables/${created[1].id}/archive`, { token: owner.token, body: {} });
    assert.equal(archived.status, 200);
    page = await detail(owner.token, yard.id, '?limit=2');
    assert.deepEqual(page.deliverables.map((x: any) => x.title), ['Item 1', 'Item 3']);
    assert.equal(page.deliverablesPage.total, 4);
    assert.equal(page.momentum.totalDeliverables, 4);
    assert.equal(page.archivedDeliverablesTotal, 1);
    assert.equal(page.archivedDeliverables[0].id, created[1].id);
    const cursorNext = await detail(owner.token, yard.id, '?limit=2&after=1');
    assert.deepEqual(cursorNext.deliverables.map((x: any) => x.title), ['Item 3', 'Item 4']);
    assert.equal(cursorNext.deliverablesPage.nextAfter, 3);

    // listYards momentum ignores archived deliverables too.
    const list = await app.api('GET', `/api/v1/orgs/${org.id}/yards`, { token: owner.token });
    assert.equal(list.body.yards[0].momentum.totalDeliverables, 4);

    // Hard cap: 500 active deliverables per yard.
    const { deliverable: capSeed } = await makeDeliverable(owner.token, yard.id, { title: 'Cap seed' });
    const capYard = await app.createYard(owner.token, org.id, 'Crowded yard');
    await app.pool.query(
      `INSERT INTO deliverables
         (yard_id, title, contract_domain_constraint, contract_architectural_boundary, contract_definition_of_done,
          position, created_by)
       SELECT $1, 'Seed ' || g, 'd', 'a', 'o', g - 1, $2 FROM generate_series(1, 500) AS g`,
      [capYard.id, owner.userId]
    );
    const blocked = await app.api('POST', `/api/v1/yards/${capYard.id}/deliverables`, {
      token: owner.token,
      body: { title: 'One too many', contract: fullContract },
    });
    assert.equal(blocked.status, 422, JSON.stringify(blocked.body));
    assert.equal(blocked.body.error.code, 'yard_deliverable_limit');
    assert.equal(blocked.body.error.details.limit, 500);

    const capPage = await detail(owner.token, capYard.id, '?limit=100');
    assert.equal(capPage.deliverablesPage.total, 500);
    assert.equal(capPage.deliverablesPage.returned, 100);
    assert.equal(capPage.deliverablesPage.nextAfter, 99);
    assert.equal(capPage.momentum.totalDeliverables, 500);

    // Archiving one frees a slot; the next create takes position 500.
    const victim = await app.pool.query<{ id: string }>(
      'SELECT id FROM deliverables WHERE yard_id = $1 ORDER BY position LIMIT 1',
      [capYard.id]
    );
    const freed = await app.api('POST', `/api/v1/deliverables/${victim.rows[0]!.id}/archive`, {
      token: owner.token,
      body: {},
    });
    assert.equal(freed.status, 200);
    const seat = await app.api('POST', `/api/v1/yards/${capYard.id}/deliverables`, {
      token: owner.token,
      body: { title: 'Freed seat', contract: fullContract },
    });
    assert.equal(seat.status, 201, JSON.stringify(seat.body));
    assert.equal(seat.body.deliverable.position, 500);
    assert.equal(capSeed.position, 5);
  });
});
