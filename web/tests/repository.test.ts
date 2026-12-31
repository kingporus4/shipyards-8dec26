import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RepositoryTab } from '../src/features/yard/RepositoryTab.tsx';
import { api } from '../src/lib/api.ts';
import {
  AGENT_TOOL_LABEL,
  CONTEXT_SOURCE_LABEL,
  describeContextManifest,
  describeEvent,
} from '../src/lib/describe.ts';
import { ToastProvider } from '../src/state/toast.tsx';
import type {
  ContextManifest,
  LogbookEvent,
  RepositoryConnection,
  RepositoryReadContext,
} from '../src/lib/types.ts';

const origFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = origFetch;
});

const SHA = '1111111111111111111111111111111111111111';

const connection: RepositoryConnection = {
  id: 'conn-1',
  orgId: 'org-1',
  yardId: 'yard-1',
  provider: 'github',
  repo: 'acme/shop',
  htmlUrl: 'https://github.com/acme/shop',
  defaultBranch: 'main',
  isPrivate: true,
  status: 'connected',
  paths: ['README.md', 'docs/guide.md', 'missing.md', 'image.png', 'big.md'],
  ref: SHA,
  refKind: 'commit',
  commit: {
    sha: SHA,
    shortSha: '1111111',
    message: 'Add pricing page',
    author: 'ada',
    date: '2026-12-29T10:00:00Z',
    url: 'https://github.com/acme/shop/commit/1111111',
  },
  snapshotAt: '2026-12-31T10:00:00.000Z',
  files: [
    { path: 'README.md', sha: 'blob-README.md', bytes: 38, truncated: false },
    { path: 'docs/guide.md', sha: 'blob-docs/guide.md', bytes: 16384, truncated: true },
  ],
  missing: ['missing.md'],
  unread: [{ path: 'image.png', status: 'error', message: 'File is not a text file.' }],
  omitted: ['big.md'],
  totalBytes: 16422,
  connectedBy: 'user-owner',
  connectedByName: 'Grace Owner',
  connectedAt: '2026-12-31T10:00:00.000Z',
  disconnectedBy: null,
  disconnectedByName: null,
  disconnectedAt: null,
};

const context: RepositoryReadContext = {
  connectionId: 'conn-1',
  provider: 'github',
  repo: 'acme/shop',
  htmlUrl: 'https://github.com/acme/shop',
  ref: SHA,
  refKind: 'commit',
  commit: connection.commit,
  pinnedAt: '2026-12-31T10:00:00.000Z',
  isPrivate: true,
  files: [
    { path: 'README.md', sha: 'blob-README.md', bytes: 38, truncated: false, content: '# Acme Shop\n\nA small storefront.' },
    { path: 'docs/guide.md', sha: 'blob-docs/guide.md', bytes: 16384, truncated: true, content: '# Guide\nContact [REDACTED:email] for access.' },
  ],
  missing: ['missing.md'],
  unread: [{ path: 'image.png', status: 'error', message: 'File is not a text file.' }],
  omitted: ['big.md'],
  bytes: 16422,
};

function render(overrides: Partial<Parameters<typeof RepositoryTab>[0]> = {}) {
  return renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(RepositoryTab, {
        yardId: 'yard-1',
        connection: null,
        context: null,
        contextLoading: false,
        contextError: null,
        loading: false,
        error: null,
        onRetry: () => undefined,
        canAdmin: true,
        yardArchived: false,
        onChanged: () => undefined,
        ...overrides,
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
    subjectType: 'repository_connection',
    subjectId: 'conn-1',
    payload,
    createdAt: '2026-12-31T10:00:00.000Z',
  };
}

describe('repository connection and read context (M4.1) — Repository tab, describe, api client', () => {
  it('empty state: an admin sees the connect form; other members see the role note', () => {
    const admin = render();
    assert.ok(admin.includes('No repository is connected to this Yard'));
    assert.ok(admin.includes('GitHub repository'));
    assert.ok(admin.includes('Declared read paths'));
    assert.ok(admin.includes('Connect repository'));
    assert.ok(admin.includes('A private'));
    assert.ok(admin.includes('GitHub token can read it'));
    assert.ok(!admin.includes('Connecting and disconnecting a repository requires the admin role.'));

    const member = render({ canAdmin: false });
    assert.ok(!member.includes('Connect repository'));
    assert.ok(!member.includes('repository-repo'));
    assert.ok(member.includes('Connecting and disconnecting a repository requires the admin role.'));

    const archived = render({ yardArchived: true });
    assert.ok(archived.includes('This Yard is archived — the repository connection is read-only until it is restored.'));
    assert.ok(!archived.includes('Connect repository'));
  });

  it('connected state: pinned commit, declared paths, snapshot files with content, limits, missing/unread/omitted notices', () => {
    const html = render({ connection, context });
    assert.ok(html.includes('acme/shop'));
    assert.ok(html.includes('href="https://github.com/acme/shop"'));
    assert.ok(html.includes('Private'));
    assert.ok(html.includes('Connected'));
    assert.ok(html.includes('Connected by Grace Owner'));
    assert.ok(html.includes('default branch main'));
    assert.ok(html.includes('Pinned snapshot'));
    assert.ok(html.includes('1111111'));
    assert.ok(html.includes('Add pricing page'));
    assert.ok(html.includes('ada'));
    assert.ok(html.includes('View commit'));
    assert.ok(html.includes(SHA));
    assert.ok(html.includes('Declared paths:'));
    for (const p of connection.paths) assert.ok(html.includes(p), p);
    assert.ok(html.includes('2 of 5 declared read'));
    assert.ok(html.includes('16.0 KB of 32.0 KB limit'));
    assert.ok(html.includes('Snapshot files'));
    assert.ok(html.includes('38 B'));
    assert.ok(html.includes('truncated'));
    // File content comes from the context read.
    assert.ok(html.includes('# Acme Shop'));
    assert.ok(html.includes('A small storefront.'));
    assert.ok(html.includes('# Guide'));
    assert.ok(html.includes('[REDACTED:email]'));
    assert.ok(html.includes('Not found at this commit:'));
    assert.ok(html.includes('missing.md'));
    assert.ok(html.includes('Could not be read at this commit:'));
    assert.ok(html.includes('image.png (error)'));
    assert.ok(html.includes('Omitted past the snapshot byte limit:'));
    assert.ok(html.includes('big.md'));
    assert.ok(html.includes('Disconnect repository'));
    assert.ok(!html.includes('Connecting and disconnecting a repository requires the admin role.'));
  });

  it('connected state: non-admins and archived Yards cannot disconnect; a context failure is reported', () => {
    const member = render({ connection, context, canAdmin: false });
    assert.ok(!member.includes('Disconnect repository'));
    assert.ok(member.includes('Connecting and disconnecting a repository requires the admin role.'));

    const archived = render({ connection, context, yardArchived: true });
    assert.ok(archived.includes('This Yard is archived — the repository connection is read-only until it is restored.'));
    assert.ok(!archived.includes('Disconnect repository'));

    const loadingContent = render({ connection, context: null, contextLoading: true });
    assert.ok(loadingContent.includes('Loading content…'));
    assert.ok(!loadingContent.includes('Content unavailable.'));

    const unavailable = render({ connection, context: null, contextLoading: false });
    assert.ok(unavailable.includes('Content unavailable.'));
    assert.ok(unavailable.includes('File contents could not be loaded') === false);
  });

  it('a connection with no files read explains the snapshot and still shows the pinned commit', () => {
    const html = render({
      connection: { ...connection, paths: [], files: [], missing: [], unread: [], omitted: [], totalBytes: 0 },
      context: { ...context, files: [], missing: [], unread: [], omitted: [], bytes: 0 },
    });
    assert.ok(html.includes('none — metadata only'));
    assert.ok(html.includes('No files were read for this snapshot.'));
    assert.ok(html.includes('Pinned snapshot'));
  });

  it('describes repository.connected and repository.disconnected Logbook events', () => {
    const connected = describeEvent(
      event('repository.connected', {
        provider: 'github',
        repo: 'acme/shop',
        ref: SHA,
        isPrivate: true,
        paths: ['README.md', 'docs/guide.md'],
      })
    );
    assert.equal(connected.title, 'Repository connected');
    assert.equal(connected.detail, 'acme/shop · @ 1111111 · private · README.md, docs/guide.md');
    assert.equal(connected.tone, 'ok');

    const publicRepo = describeEvent(
      event('repository.connected', { repo: 'acme/shop', ref: SHA, isPrivate: false, paths: [] })
    );
    assert.equal(publicRepo.detail, 'acme/shop · @ 1111111 · public');

    const disconnected = describeEvent(event('repository.disconnected', { repo: 'acme/shop', ref: SHA }));
    assert.equal(disconnected.title, 'Repository disconnected');
    assert.equal(disconnected.detail, 'acme/shop · pinned at 1111111');
    assert.equal(disconnected.tone, 'warn');
  });

  it('manifest summary, source label and tool label know the repository source', () => {
    assert.equal(CONTEXT_SOURCE_LABEL.repository, 'Repository');
    assert.equal(AGENT_TOOL_LABEL['read:repository'], 'Read the connected repository snapshot');

    const manifest: ContextManifest = {
      contractVersion: 2,
      mode: 'audit-deliverable',
      sources: [
        { kind: 'yard', label: 'Yard brief', rows: 1, bytes: 10, truncated: false, refs: [{ id: 'yard-1', version: 3 }] },
        { kind: 'deliverable', label: 'Subject deliverable', rows: 1, bytes: 10, truncated: false, refs: [{ id: 'del-1', version: 2 }] },
        { kind: 'evidence', label: 'Deliverable evidence verdicts', rows: 1, bytes: 10, truncated: false, refs: [{ id: 'ev-1', version: 't' }] },
        { kind: 'repository', label: 'Repository snapshot', rows: 2, bytes: 512, truncated: false, refs: [{ id: 'acme/shop', version: SHA }] },
      ],
      contextBytes: 542,
      maxContextBytes: 131072,
      promptBytes: 40,
      redactions: [],
    };
    assert.equal(
      describeContextManifest(manifest),
      'Yard v3 · Deliverable v2 · Evidence ×1 · Repository @1111111 ×2 · 542 B · no redactions'
    );

    const noRepo: ContextManifest = {
      ...manifest,
      sources: [
        manifest.sources[0]!,
        manifest.sources[1]!,
        manifest.sources[2]!,
        { kind: 'repository', label: 'Repository snapshot', rows: 0, bytes: 4, truncated: false, refs: [] },
      ],
      contextBytes: 34,
    };
    assert.equal(
      describeContextManifest(noRepo),
      'Yard v3 · Deliverable v2 · Evidence ×1 · Repository ×0 · 34 B · no redactions'
    );
  });

  it('api client reads, connects and disconnects the Yard repository', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith('/repository/context')) {
        return new Response(JSON.stringify({ context }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (init?.method === 'DELETE') {
        return new Response(JSON.stringify({ connection: { ...connection, status: 'disconnected' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ connection }), { status: 201, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ connection: null }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

    const empty = await api.getRepository('yard-1');
    assert.equal(calls[0]!.url, '/api/v1/yards/yard-1/repository');
    assert.equal(calls[0]!.init?.method, 'GET');
    assert.equal(empty.connection, null);

    const ctx = await api.getRepositoryContext('yard-1');
    assert.equal(calls[1]!.url, '/api/v1/yards/yard-1/repository/context');
    assert.equal(calls[1]!.init?.method, 'GET');
    assert.equal(ctx.context.files[0]!.content, '# Acme Shop\n\nA small storefront.');

    const connected = await api.connectRepository('yard-1', { repo: 'acme/shop', paths: ['README.md'] });
    assert.equal(calls[2]!.url, '/api/v1/yards/yard-1/repository');
    assert.equal(calls[2]!.init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[2]!.init?.body)), { repo: 'acme/shop', paths: ['README.md'] });
    assert.equal(connected.connection?.ref, SHA);

    const off = await api.disconnectRepository('yard-1');
    assert.equal(calls[3]!.url, '/api/v1/yards/yard-1/repository');
    assert.equal(calls[3]!.init?.method, 'DELETE');
    assert.equal(off.connection?.status, 'disconnected');
  });
});
