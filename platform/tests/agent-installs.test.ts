import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setupTestApp, waitForRun, type TestApp } from './helpers.ts';

interface Account {
  token: string;
  userId: string;
  email: string;
}

describe('Agent identities, installs, versions — per-Yard installs, tool scopes, run version (OD-20, OD-43)', () => {
  let app: TestApp;
  let owner: Account;
  let admin: Account;
  let supervisor: Account;
  let builder: Account;
  let reviewer: Account;
  let outsider: Account;
  let outsiderOrgYard: string;
  let orgId: string;
  let yardA: string;
  let yardB: string;
  let yardC: string;

  const BUILTIN_SLUGS = [
    'documentation-engineer',
    'qa-engineer',
    'solution-architect',
    'transition-planner',
    'spec-writer',
    'deliverable-auditor',
    'security-reviewer',
  ];
  const AUDIT_TOOLS = ['read:yard', 'read:deliverable', 'read:evidence', 'read:repository'];
  const DRAFT_TOOLS = ['read:yard', 'read:deliverables'];

  before(async () => {
    app = await setupTestApp();
    owner = await app.register('owner');
    admin = await app.register('admin');
    supervisor = await app.register('supervisor');
    builder = await app.register('builder');
    reviewer = await app.register('reviewer');
    outsider = await app.register('outsider');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, admin.email, 'admin')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, supervisor.email, 'supervisor')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, reviewer.email, 'reviewer')).status, 201);
    const outsiderOrg = await app.createOrg(outsider.token);
    outsiderOrgYard = (await app.createYard(outsider.token, outsiderOrg.id, 'Outsider Yard')).id;
    yardA = (await app.createYard(owner.token, orgId, 'Install Yard A')).id;
    yardB = (await app.createYard(owner.token, orgId, 'Install Yard B')).id;
    yardC = (await app.createYard(owner.token, orgId, 'Install Yard C')).id;
  });

  after(async () => {
    await app.close();
  });

  async function createDeliverableIn(yardId: string, title: string): Promise<string> {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token: builder.token,
      body: {
        title,
        contract: {
          domainConstraint: 'Inside this Yard only',
          architecturalBoundary: 'Test module only',
          definitionOfDone: 'Stages complete and audited',
        },
        stages: [{ title: 'Scope' }, { title: 'Build' }],
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.deliverable.id;
  }

  const listLogbook = async (yardId: string): Promise<any[]> => {
    const res = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token: owner.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.events;
  };

  const runCount = async (yardId: string): Promise<number> => {
    const res = await app.pool.query('SELECT count(*)::int AS n FROM agent_runs WHERE yard_id = $1', [yardId]);
    return res.rows[0].n;
  };

  async function startRun(yardId: string, body: Record<string, unknown>, token: Account = builder) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, { token: token.token, body });
    return res;
  }

  test('the registry carries version, tools, source and review status; new Yards get the built-ins installed', async () => {
    const agents = await app.api('GET', '/api/v1/agents', { token: builder.token });
    assert.equal(agents.status, 200);
    assert.equal(agents.body.agents.length, 9);
    const bySlug = Object.fromEntries(agents.body.agents.map((a: any) => [a.slug, a]));
    assert.deepEqual(Object.keys(bySlug).sort(), [
      'deliverable-auditor',
      'documentation-engineer',
      'evidence-auditor',
      'qa-engineer',
      'release-notes-drafter',
      'security-reviewer',
      'solution-architect',
      'spec-writer',
      'transition-planner',
    ]);
    for (const slug of ['qa-engineer', 'security-reviewer', 'documentation-engineer']) {
      assert.equal(bySlug[slug].source, 'builtin', slug);
      assert.equal(bySlug[slug].reviewStatus, 'approved', slug);
      assert.equal(bySlug[slug].version, '1.0.0', slug);
      assert.deepEqual(bySlug[slug].tools, AUDIT_TOOLS, slug);
    }
    assert.equal(bySlug['spec-writer'].version, '1.0.0');
    assert.deepEqual(bySlug['spec-writer'].tools, DRAFT_TOOLS);
    assert.equal(bySlug['spec-writer'].source, 'builtin');
    assert.equal(bySlug['spec-writer'].reviewStatus, 'approved');
    assert.equal(bySlug['transition-planner'].version, '1.1.0');
    assert.deepEqual(bySlug['deliverable-auditor'].tools, AUDIT_TOOLS);
    assert.equal(bySlug['evidence-auditor'].source, 'catalog');
    assert.equal(bySlug['evidence-auditor'].reviewStatus, 'approved');
    assert.equal(bySlug['evidence-auditor'].defaultMode, 'audit-deliverable');
    assert.equal(bySlug['evidence-auditor'].version, '1.0.0');
    assert.equal(bySlug['release-notes-drafter'].source, 'catalog');
    assert.equal(bySlug['release-notes-drafter'].reviewStatus, 'pending');
    assert.equal(bySlug['release-notes-drafter'].version, '0.9.0');

    const anon = await app.api('GET', `/api/v1/yards/${yardA}/agent-installs`);
    assert.equal(anon.status, 401);
    const outsiderRes = await app.api('GET', `/api/v1/yards/${yardA}/agent-installs`, { token: outsider.token });
    assert.equal(outsiderRes.status, 403);

    const res = await app.api('GET', `/api/v1/yards/${yardA}/agent-installs`, { token: reviewer.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(
      res.body.installs.map((i: any) => i.agentSlug),
      BUILTIN_SLUGS
    );
    const byInstall = Object.fromEntries(res.body.installs.map((i: any) => [i.agentSlug, i]));
    assert.equal(byInstall['spec-writer'].version, '1.0.0');
    assert.equal(byInstall['spec-writer'].currentVersion, '1.0.0');
    assert.equal(byInstall['spec-writer'].outdated, false);
    assert.deepEqual(byInstall['spec-writer'].tools, DRAFT_TOOLS);
    assert.deepEqual(byInstall['deliverable-auditor'].tools, AUDIT_TOOLS);
    assert.equal(byInstall['transition-planner'].version, '1.1.0');
    assert.equal(byInstall['deliverable-auditor'].installedBy, owner.userId);
    assert.ok(byInstall['deliverable-auditor'].installedAt);

    // Built-ins are provisioned with the Yard: no separate install event, only `yard.created`.
    const verbs = (await listLogbook(yardA)).map((e: any) => e.verb);
    assert.deepEqual(verbs, ['yard.created']);
  });

  test('install requires admin, is per-Yard and per-organization; pending catalog agents are refused; events are recorded', async () => {
    const body = { agentSlug: 'evidence-auditor' };
    for (const acct of [builder, supervisor, reviewer]) {
      const res = await app.api('POST', `/api/v1/yards/${yardA}/agent-installs`, { token: acct.token, body });
      assert.equal(res.status, 403, `${acct.email} should not install`);
    }
    const anon = await app.api('POST', `/api/v1/yards/${yardA}/agent-installs`, { body });
    assert.equal(anon.status, 401);
    const stranger = await app.api('POST', `/api/v1/yards/${yardA}/agent-installs`, {
      token: outsider.token,
      body,
    });
    assert.equal(stranger.status, 403);
    const strangerRead = await app.api('GET', `/api/v1/yards/${yardA}/agent-installs`, { token: outsider.token });
    assert.equal(strangerRead.status, 403);

    const pending = await app.api('POST', `/api/v1/yards/${yardA}/agent-installs`, {
      token: admin.token,
      body: { agentSlug: 'release-notes-drafter' },
    });
    assert.equal(pending.status, 409);
    assert.equal(pending.body.error.code, 'agent_not_approved');
    assert.equal(pending.body.error.details.reviewStatus, 'pending');

    const unknown = await app.api('POST', `/api/v1/yards/${yardA}/agent-installs`, {
      token: admin.token,
      body: { agentSlug: 'no-such-agent' },
    });
    assert.equal(unknown.status, 422);
    assert.equal(unknown.body.error.code, 'agent_unavailable');

    const undeclared = await app.api('POST', `/api/v1/yards/${yardA}/agent-installs`, {
      token: admin.token,
      body: { agentSlug: 'evidence-auditor', tools: ['read:yard', 'write:evidence'] },
    });
    assert.equal(undeclared.status, 422);
    assert.equal(undeclared.body.error.code, 'tool_not_declared');
    assert.deepEqual(undeclared.body.error.details.undeclared, ['write:evidence']);
    assert.deepEqual(undeclared.body.error.details.declared, AUDIT_TOOLS);

    const installed = await app.api('POST', `/api/v1/yards/${yardA}/agent-installs`, {
      token: admin.token,
      body,
    });
    assert.equal(installed.status, 201, JSON.stringify(installed.body));
    assert.equal(installed.body.updated, false);
    assert.equal(installed.body.install.agentSlug, 'evidence-auditor');
    assert.equal(installed.body.install.version, '1.0.0');
    assert.equal(installed.body.install.outdated, false);
    assert.deepEqual(installed.body.install.tools, AUDIT_TOOLS);
    assert.equal(installed.body.install.installedBy, admin.userId);

    const twice = await app.api('POST', `/api/v1/yards/${yardA}/agent-installs`, { token: admin.token, body });
    assert.equal(twice.status, 409);
    assert.equal(twice.body.error.code, 'already_installed');
    assert.equal(twice.body.error.details.version, '1.0.0');

    const list = await app.api('GET', `/api/v1/yards/${yardA}/agent-installs`, { token: owner.token });
    assert.equal(list.body.installs.length, 8);
    assert.equal(
      list.body.installs.find((i: any) => i.agentSlug === 'evidence-auditor').version,
      '1.0.0'
    );
    // Installing in Yard A did not install it anywhere else.
    for (const other of [yardB, yardC, outsiderOrgYard]) {
      const res = await app.api('GET', `/api/v1/yards/${other}/agent-installs`, {
        token: other === outsiderOrgYard ? outsider.token : owner.token,
      });
      assert.equal(res.body.installs.length, 7, JSON.stringify(res.body));
      assert.ok(!res.body.installs.some((i: any) => i.agentSlug === 'evidence-auditor'));
    }

    const events = await listLogbook(yardA);
    const installedEvent = events.find((e: any) => e.verb === 'agent.installed');
    assert.ok(installedEvent, 'agent.installed is in the Logbook');
    assert.equal(installedEvent.actorUserId, admin.userId);
    assert.equal(installedEvent.subjectType, 'agent_install');
    assert.deepEqual(installedEvent.payload, {
      agentSlug: 'evidence-auditor',
      version: '1.0.0',
      tools: AUDIT_TOOLS,
    });
    // Refused attempts leave no event behind.
    assert.equal(events.filter((e: any) => e.verb === 'agent.installed').length, 1);
  });

  test('uninstall requires admin, records agent.uninstalled, and a second uninstall is 404', async () => {
    const installed = await app.api('POST', `/api/v1/yards/${yardB}/agent-installs`, {
      token: admin.token,
      body: { agentSlug: 'evidence-auditor' },
    });
    assert.equal(installed.status, 201, JSON.stringify(installed.body));

    const builderDel = await app.api('DELETE', `/api/v1/yards/${yardB}/agent-installs/evidence-auditor`, {
      token: builder.token,
    });
    assert.equal(builderDel.status, 403);
    const supervisorDel = await app.api('DELETE', `/api/v1/yards/${yardB}/agent-installs/evidence-auditor`, {
      token: supervisor.token,
    });
    assert.equal(supervisorDel.status, 403);

    const removed = await app.api('DELETE', `/api/v1/yards/${yardB}/agent-installs/evidence-auditor`, {
      token: admin.token,
    });
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.deepEqual(removed.body.removed, { agentSlug: 'evidence-auditor', version: '1.0.0' });

    const again = await app.api('DELETE', `/api/v1/yards/${yardB}/agent-installs/evidence-auditor`, {
      token: admin.token,
    });
    assert.equal(again.status, 404);
    assert.equal(again.body.error.code, 'not_found');

    const list = await app.api('GET', `/api/v1/yards/${yardB}/agent-installs`, { token: owner.token });
    assert.equal(list.body.installs.length, 7);

    const events = await listLogbook(yardB);
    const byVerb = (verb: string) => events.filter((e: any) => e.verb === verb);
    assert.equal(byVerb('agent.installed').length, 1);
    assert.equal(byVerb('agent.uninstalled').length, 1);
    assert.deepEqual(byVerb('agent.uninstalled')[0].payload, { agentSlug: 'evidence-auditor', version: '1.0.0' });
    assert.equal(byVerb('agent.uninstalled')[0].actorUserId, admin.userId);
  });

  test('an agent cannot act in a Yard where it is not installed; uninstalling all agents of a mode closes that mode', async () => {
    // Yard C never installed evidence-auditor. The agent is approved and serves audit mode — still refused.
    const before = await runCount(yardC);
    const refused = await startRun(yardC, { mode: 'audit-deliverable', agentSlug: 'evidence-auditor' });
    assert.equal(refused.status, 422, JSON.stringify(refused.body));
    assert.equal(refused.body.error.code, 'agent_not_installed');
    assert.deepEqual(refused.body.error.details, { agentSlug: 'evidence-auditor', yardId: yardC });
    assert.equal(await runCount(yardC), before, 'a refused run leaves no agent_runs row');
    assert.ok(!(await listLogbook(yardC)).some((e: any) => e.verb === 'agent_run.created'));

    // A pending catalog agent is not approved to act anywhere.
    const pendingRun = await startRun(yardC, { mode: 'draft-deliverable', agentSlug: 'release-notes-drafter' });
    assert.equal(pendingRun.status, 422);
    assert.equal(pendingRun.body.error.code, 'agent_not_approved');

    // Yard B: remove its built-in auditor, then the explicit agent is refused and the default has no agent.
    const del = await app.api('DELETE', `/api/v1/yards/${yardB}/agent-installs/deliverable-auditor`, {
      token: admin.token,
    });
    assert.equal(del.status, 200, JSON.stringify(del.body));
    const deliverableB = await createDeliverableIn(yardB, 'Audit target B');
    const refusedBuiltin = await startRun(yardB, {
      mode: 'audit-deliverable',
      agentSlug: 'deliverable-auditor',
      deliverableId: deliverableB,
    });
    assert.equal(refusedBuiltin.status, 422, JSON.stringify(refusedBuiltin.body));
    assert.equal(refusedBuiltin.body.error.code, 'agent_not_installed');

    const noAgent = await startRun(yardB, { mode: 'audit-deliverable', deliverableId: deliverableB });
    assert.equal(noAgent.status, 422, JSON.stringify(noAgent.body));
    assert.equal(noAgent.body.error.code, 'no_agent_for_mode');

    // Install the catalog auditor in Yard B: now the default audit run picks it and records its version.
    const installed = await app.api('POST', `/api/v1/yards/${yardB}/agent-installs`, {
      token: admin.token,
      body: { agentSlug: 'evidence-auditor' },
    });
    assert.equal(installed.status, 201, JSON.stringify(installed.body));
    const queued = await startRun(yardB, { mode: 'audit-deliverable', deliverableId: deliverableB });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    assert.equal(queued.body.run.agentSlug, 'evidence-auditor');
    assert.equal(queued.body.run.agentVersion, '1.0.0');
    assert.equal(queued.body.run.status, 'queued');
    const finished = await waitForRun(app, builder.token, queued.body.run.id);
    assert.equal(finished.body.run.status, 'succeeded', JSON.stringify(finished.body));
    assert.equal(finished.body.run.agentSlug, 'evidence-auditor');
    assert.equal(finished.body.run.agentVersion, '1.0.0');
    assert.ok(finished.body.evidence, 'audit evidence is recorded');

    // The version is on the run row and in the Yard run list; the event payload keeps its M3.1 shape.
    const fetched = await app.api('GET', `/api/v1/agent-runs/${queued.body.run.id}`, { token: reviewer.token });
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.run.agentVersion, '1.0.0');
    const runs = await app.api('GET', `/api/v1/yards/${yardB}/agent-runs`, { token: reviewer.token });
    assert.equal(runs.status, 200);
    const row = runs.body.runs.find((r: any) => r.id === queued.body.run.id);
    assert.equal(row.agentVersion, '1.0.0');
    assert.equal(row.agentSlug, 'evidence-auditor');
    const created = (await listLogbook(yardB)).find((e: any) => e.verb === 'agent_run.created');
    assert.deepEqual(created.payload, {
      mode: 'audit-deliverable',
      agentSlug: 'evidence-auditor',
      provider: 'stub',
      model: 'stub-1',
    });

    // Installed in Yard B does not make it installed in Yard C (per Yard, not per organization).
    const otherYard = await startRun(yardC, { mode: 'audit-deliverable', agentSlug: 'evidence-auditor' });
    assert.equal(otherYard.status, 422);
    assert.equal(otherYard.body.error.code, 'agent_not_installed');
  });

  test('tool scopes: a narrowed grant refuses the run, regranting updates the install and logs agent.updated', async () => {
    const deliverableC = await createDeliverableIn(yardC, 'Audit target C');
    const narrow = await app.api('POST', `/api/v1/yards/${yardC}/agent-installs`, {
      token: admin.token,
      body: { agentSlug: 'evidence-auditor', tools: ['read:yard'] },
    });
    assert.equal(narrow.status, 201, JSON.stringify(narrow.body));
    assert.deepEqual(narrow.body.install.tools, ['read:yard']);

    const before = await runCount(yardC);
    const refused = await startRun(yardC, {
      mode: 'audit-deliverable',
      agentSlug: 'evidence-auditor',
      deliverableId: deliverableC,
    });
    assert.equal(refused.status, 422, JSON.stringify(refused.body));
    assert.equal(refused.body.error.code, 'tool_not_granted');
    assert.deepEqual(refused.body.error.details, {
      agentSlug: 'evidence-auditor',
      missing: ['read:deliverable', 'read:evidence', 'read:repository'],
      granted: ['read:yard'],
    });
    assert.equal(await runCount(yardC), before, 'a refused run leaves no agent_runs row');

    // Widening the grant is an update of the same install (same version, different tools).
    const widened = await app.api('POST', `/api/v1/yards/${yardC}/agent-installs`, {
      token: admin.token,
      body: { agentSlug: 'evidence-auditor', tools: ['read:yard', 'read:deliverable', 'read:evidence', 'read:repository'] },
    });
    assert.equal(widened.status, 200, JSON.stringify(widened.body));
    assert.equal(widened.body.updated, true);
    assert.deepEqual(widened.body.install.tools, AUDIT_TOOLS);

    const updatedEvents = (await listLogbook(yardC)).filter((e: any) => e.verb === 'agent.updated');
    assert.equal(updatedEvents.length, 1);
    assert.deepEqual(updatedEvents[0].payload, {
      agentSlug: 'evidence-auditor',
      version: '1.0.0',
      tools: AUDIT_TOOLS,
      previousVersion: '1.0.0',
      previousTools: ['read:yard'],
    });

    const queued = await startRun(yardC, {
      mode: 'audit-deliverable',
      agentSlug: 'evidence-auditor',
      deliverableId: deliverableC,
    });
    assert.equal(queued.status, 202, JSON.stringify(queued.body));
    assert.equal(queued.body.run.agentVersion, '1.0.0');
    const finished = await waitForRun(app, builder.token, queued.body.run.id);
    assert.equal(finished.body.run.status, 'succeeded', JSON.stringify(finished.body));
  });

  test('versions: a newer registry version shows outdated, reinstall moves the pin, old runs keep their version', async () => {
    const yardId = yardA;
    const deliverableA = await createDeliverableIn(yardId, 'Versioned audit target');
    const first = await startRun(yardId, {
      mode: 'audit-deliverable',
      agentSlug: 'deliverable-auditor',
      deliverableId: deliverableA,
    });
    assert.equal(first.status, 202, JSON.stringify(first.body));
    assert.equal(first.body.run.agentVersion, '1.0.0');
    const firstDone = await waitForRun(app, builder.token, first.body.run.id);
    assert.equal(firstDone.body.run.status, 'succeeded', JSON.stringify(firstDone.body));

    // A registry migration publishes a new version of the agent.
    await app.pool.query("UPDATE agents SET version = '1.1.0' WHERE slug = 'deliverable-auditor'");
    try {
      const listed = await app.api('GET', `/api/v1/yards/${yardId}/agent-installs`, { token: owner.token });
      const inst = listed.body.installs.find((i: any) => i.agentSlug === 'deliverable-auditor');
      assert.equal(inst.version, '1.0.0');
      assert.equal(inst.currentVersion, '1.1.0');
      assert.equal(inst.outdated, true);

      // Same version + same tools twice would be a conflict; here the version differs → update.
      const updated = await app.api('POST', `/api/v1/yards/${yardId}/agent-installs`, {
        token: admin.token,
        body: { agentSlug: 'deliverable-auditor' },
      });
      assert.equal(updated.status, 200, JSON.stringify(updated.body));
      assert.equal(updated.body.updated, true);
      assert.equal(updated.body.install.version, '1.1.0');
      assert.equal(updated.body.install.outdated, false);

      const second = await startRun(yardId, {
        mode: 'audit-deliverable',
        agentSlug: 'deliverable-auditor',
        deliverableId: deliverableA,
      });
      assert.equal(second.status, 202, JSON.stringify(second.body));
      assert.equal(second.body.run.agentVersion, '1.1.0');
      const secondDone = await waitForRun(app, builder.token, second.body.run.id);
      assert.equal(secondDone.body.run.status, 'succeeded', JSON.stringify(secondDone.body));

      // The earlier run still records the version it ran under.
      const oldRun = await app.api('GET', `/api/v1/agent-runs/${first.body.run.id}`, { token: reviewer.token });
      assert.equal(oldRun.body.run.agentVersion, '1.0.0');
      const newRun = await app.api('GET', `/api/v1/agent-runs/${second.body.run.id}`, { token: reviewer.token });
      assert.equal(newRun.body.run.agentVersion, '1.1.0');

      const events = await listLogbook(yardId);
      const lastUpdate = events.find((e: any) => e.verb === 'agent.updated');
      assert.equal(lastUpdate.payload.previousVersion, '1.0.0');
      assert.equal(lastUpdate.payload.version, '1.1.0');
    } finally {
      await app.pool.query("UPDATE agents SET version = '1.0.0' WHERE slug = 'deliverable-auditor'");
    }
  });
});
