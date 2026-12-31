import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ToastProvider } from '../src/state/toast.tsx';
import { AgentsTab } from '../src/features/yard/AgentsTab.tsx';
import { api } from '../src/lib/api.ts';
import { describeEvent, describeRunAgent } from '../src/lib/describe.ts';
import type { Agent, AgentInstall, LogbookEvent, Member } from '../src/lib/types.ts';

const origFetch = globalThis.fetch;
const origDocument = (globalThis as { document?: unknown }).document;

afterEach(() => {
  globalThis.fetch = origFetch;
  if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else Object.defineProperty(globalThis, 'document', { configurable: true, value: origDocument });
});

const members: Member[] = [
  { userId: 'user-owner', email: 'grace@test.local', name: 'Grace Owner', role: 'owner', joinedAt: '2026-12-20T09:00:00.000Z' },
];

const agents: Agent[] = [
  {
    slug: 'solution-architect',
    name: 'Solution Architect',
    kind: 'builder',
    capabilities: ['deliverable-drafting'],
    defaultMode: 'draft-deliverable',
    enabled: true,
    version: '1.0.0',
    tools: ['read:yard', 'read:deliverables'],
    source: 'builtin',
    reviewStatus: 'approved',
  },
  {
    slug: 'deliverable-auditor',
    name: 'Deliverable Auditor',
    kind: 'reviewer',
    capabilities: ['deliverable-audit'],
    defaultMode: 'audit-deliverable',
    enabled: true,
    version: '1.1.0',
    tools: ['read:yard', 'read:deliverable', 'read:evidence'],
    source: 'builtin',
    reviewStatus: 'approved',
  },
  {
    slug: 'evidence-auditor',
    name: 'Evidence Auditor',
    kind: 'reviewer',
    capabilities: ['deliverable-audit', 'evidence-audit'],
    defaultMode: 'audit-deliverable',
    enabled: true,
    version: '1.0.0',
    tools: ['read:yard', 'read:deliverable', 'read:evidence'],
    source: 'catalog',
    reviewStatus: 'approved',
  },
  {
    slug: 'release-notes-drafter',
    name: 'Release Notes Drafter',
    kind: 'founder',
    capabilities: ['release-notes'],
    defaultMode: 'draft-deliverable',
    enabled: true,
    version: '0.9.0',
    tools: ['read:yard', 'read:deliverables'],
    source: 'catalog',
    reviewStatus: 'pending',
  },
];

const installs: AgentInstall[] = [
  {
    agentSlug: 'solution-architect',
    name: 'Solution Architect',
    kind: 'builder',
    defaultMode: 'draft-deliverable',
    version: '1.0.0',
    currentVersion: '1.0.0',
    outdated: false,
    tools: ['read:yard', 'read:deliverables'],
    installedBy: 'user-owner',
    installedAt: '2026-12-30T09:00:00.000Z',
  },
  {
    agentSlug: 'deliverable-auditor',
    name: 'Deliverable Auditor',
    kind: 'reviewer',
    defaultMode: 'audit-deliverable',
    version: '1.0.0',
    currentVersion: '1.1.0',
    outdated: true,
    tools: ['read:yard'],
    installedBy: 'user-owner',
    installedAt: '2026-12-30T09:00:00.000Z',
  },
];

function render(opts: { canAdmin?: boolean; installs?: AgentInstall[]; yardArchived?: boolean } = {}) {
  const list = opts.installs ?? installs;
  return renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(AgentsTab, {
        yardId: 'yard-1',
        agents,
        installs: list,
        loading: false,
        error: null,
        onRetry: () => undefined,
        members,
        canAdmin: opts.canAdmin ?? true,
        yardArchived: opts.yardArchived ?? false,
        onChanged: () => undefined,
      })
    )
  );
}

function event(verb: string, payload: Record<string, unknown>): LogbookEvent {
  return {
    id: 1,
    orgId: 'org-1',
    yardId: 'yard-1',
    actorUserId: 'user-owner',
    actorAgentSlug: null,
    verb,
    subjectType: 'agent_install',
    subjectId: null,
    payload,
    createdAt: '2026-12-30T09:00:00.000Z',
  };
}

describe('agent identities, installs, versions — Agents tab, run agent, logbook', () => {
  it('renders installed agents with version, tool scopes, update, and the catalog with approval state', () => {
    const html = render();
    assert.ok(html.includes('Installed in this Yard'));
    assert.ok(html.includes('2 installed · 4 in the registry'));
    assert.ok(html.includes('Solution Architect'));
    assert.ok(html.includes('v1.0.0'));
    assert.ok(html.includes('Read the Yard brief'));
    assert.ok(html.includes('Read active deliverables'));
    assert.ok(html.includes('Installed by Grace Owner'));
    // deliverable-auditor is pinned at 1.0.0 while the registry is at 1.1.0, and its grant is narrowed.
    assert.ok(html.includes('update available · v1.1.0'));
    assert.ok(html.includes('Update to v1.1.0'));
    assert.ok(!html.includes('No tools granted — runs are refused until a scope is restored.'));
    assert.ok(html.includes('Read deliverable evidence verdicts'));
    assert.ok(html.includes('Uninstall'));
    // Catalog: approved agent is installable, pending agent is shown but has no Install action of its own.
    assert.ok(html.includes('Not installed in this Yard'));
    assert.ok(html.includes('Evidence Auditor'));
    assert.ok(html.includes('awaiting review'));
    assert.ok(html.includes('A catalog agent becomes installable only after the registry marks it approved.'));
    const pendingCard = html.slice(html.indexOf('release-notes-drafter'));
    assert.ok(!pendingCard.slice(0, pendingCard.indexOf('</li>')).includes('>Install<'), 'pending agent has no Install button');
    const approvedCard = html.slice(html.indexOf('evidence-auditor'));
    assert.ok(approvedCard.slice(0, approvedCard.indexOf('</li>')).includes('>Install<'), 'approved catalog agent has an Install button');
  });

  it('hides install and uninstall actions without the admin role; empty installs explains refusals', () => {
    const html = render({ canAdmin: false });
    assert.ok(html.includes('installing and uninstalling require the admin role'));
    assert.ok(!html.includes('Update to v1.1.0'));
    assert.ok(!html.includes('>Uninstall<'));
    assert.ok(!html.includes('>Install<'));

    const empty = render({ installs: [] });
    assert.ok(empty.includes('No agents are installed in this Yard. Agent runs are refused until an agent is installed.'));
  });

  it('describeRunAgent puts the agent and its installed version on a run row', () => {
    assert.equal(describeRunAgent({ agentSlug: 'deliverable-auditor', agentVersion: '1.0.0' }), 'deliverable-auditor v1.0.0');
    assert.equal(describeRunAgent({ agentSlug: 'deliverable-auditor', agentVersion: null }), 'deliverable-auditor');
  });

  it('describes agent install, update and uninstall Logbook events', () => {
    const installed = describeEvent(
      event('agent.installed', {
        agentSlug: 'evidence-auditor',
        version: '1.0.0',
        tools: ['read:yard', 'read:deliverable', 'read:evidence'],
      })
    );
    assert.equal(installed.title, 'Agent installed');
    assert.equal(installed.detail, 'evidence-auditor · v1.0.0 · read:yard, read:deliverable, read:evidence');

    const updated = describeEvent(
      event('agent.updated', {
        agentSlug: 'deliverable-auditor',
        version: '1.1.0',
        tools: ['read:yard', 'read:deliverable', 'read:evidence'],
        previousVersion: '1.0.0',
        previousTools: ['read:yard'],
      })
    );
    assert.equal(updated.title, 'Agent install updated');
    assert.equal(updated.detail, 'deliverable-auditor · v1.0.0 → v1.1.0 · tools: read:yard, read:deliverable, read:evidence');

    const uninstalled = describeEvent(
      event('agent.uninstalled', { agentSlug: 'evidence-auditor', version: '1.0.0' })
    );
    assert.equal(uninstalled.title, 'Agent uninstalled');
    assert.equal(uninstalled.detail, 'evidence-auditor · v1.0.0');
    assert.equal(uninstalled.tone, 'warn');
  });

  it('api client lists, installs and uninstalls agents in a Yard', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (init?.method === 'DELETE') {
        return new Response(JSON.stringify({ removed: { agentSlug: 'evidence-auditor', version: '1.0.0' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ install: installs[0], updated: false }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ installs }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

    const listed = await api.listAgentInstalls('yard-1');
    assert.equal(calls[0]!.url, '/api/v1/yards/yard-1/agent-installs');
    assert.equal(calls[0]!.init?.method, 'GET');
    assert.equal(listed.installs.length, 2);

    const installed = await api.installAgent('yard-1', { agentSlug: 'evidence-auditor' });
    assert.equal(calls[1]!.url, '/api/v1/yards/yard-1/agent-installs');
    assert.equal(calls[1]!.init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[1]!.init?.body)), { agentSlug: 'evidence-auditor' });
    assert.equal(installed.updated, false);

    const removed = await api.uninstallAgent('yard-1', 'evidence-auditor');
    assert.equal(calls[2]!.url, '/api/v1/yards/yard-1/agent-installs/evidence-auditor');
    assert.equal(calls[2]!.init?.method, 'DELETE');
    assert.equal(removed.removed.version, '1.0.0');
  });
});
