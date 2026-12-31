import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createGitHubClient, type GitHubClient } from '../src/modules/evidence/github.ts';
import {
  StubProvider,
  type AiProvider,
  type AiRunInput,
  type AiRunOptions,
  type AiRunOutput,
} from '../src/modules/foundry/provider.ts';
import {
  MAX_FILE_BYTES,
  MAX_SNAPSHOT_BYTES,
  buildRepositorySnapshot,
  isValidRepoPath,
} from '../src/modules/slipway/service.ts';
import { setupTestApp, waitForRun, type TestApp } from './helpers.ts';

interface Account {
  token: string;
  userId: string;
  email: string;
  name: string;
}

class CapturingProvider implements AiProvider {
  readonly name = 'stub';
  readonly model = 'stub-1';
  readonly available = true;
  readonly calls: AiRunInput[] = [];
  private readonly inner = new StubProvider();

  async run(input: AiRunInput, opts?: AiRunOptions): Promise<AiRunOutput> {
    this.calls.push(structuredClone(input));
    return this.inner.run(input, opts);
  }
}

const GITHUB_TOKEN = 'ghp_slipwaytesttoken1234567890abcdef';
const SHA_SHOP = '1111111111111111111111111111111111111111';
const SHA_SECRET = '2222222222222222222222222222222222222222';
const RAW_SHOP_EMAIL = 'ops@shop.example';
const RAW_SHOP_BEARER = 'abcdefghijklmnop123456';
const RAW_SECRET_KEY = 'supersecretvalue';
const GUIDE_TEXT = `# Guide\n\nContact ${RAW_SHOP_EMAIL} for access.\nAuthorization: Bearer ${RAW_SHOP_BEARER}\n`;
const README_TEXT = '# Acme Shop\n\nA small storefront.';
const SECRET_README = '# Secret app\n\nInternal only.';
const SECRET_CONFIG = `# Config\napi_key=${RAW_SECRET_KEY}\n`;

type FakeFile = { text: string } | { status: number } | { encoding: 'none' };

interface FakeRepo {
  isPrivate: boolean;
  branch: string;
  commit: { sha: string; message: string; author: string; login: string; date: string } | null;
  files: Record<string, FakeFile>;
}

const REPOS: Record<string, FakeRepo> = {
  'acme/shop': {
    isPrivate: false,
    branch: 'main',
    commit: {
      sha: SHA_SHOP,
      message: 'Add pricing page\n\nLong body that should not reach the summary.',
      author: 'Ada Lovelace',
      login: 'ada',
      date: '2026-12-29T10:00:00Z',
    },
    files: {
      'README.md': { text: README_TEXT },
      'docs/guide.md': { text: GUIDE_TEXT },
      'missing.md': { status: 404 },
      'image.png': { encoding: 'none' },
      'big.md': { text: 'x'.repeat(20_000) },
      'big2.md': { text: 'y'.repeat(20_000) },
      'big3.md': { text: 'z'.repeat(20_000) },
    },
  },
  'acme/secret-app': {
    isPrivate: true,
    branch: 'main',
    commit: {
      sha: SHA_SECRET,
      message: 'Initial private import',
      author: 'Release Bot',
      login: 'release-bot',
      date: '2026-12-28T08:00:00Z',
    },
    files: {
      'README.md': { text: SECRET_README },
      'config.md': { text: SECRET_CONFIG },
    },
  },
  'acme/flaky': {
    isPrivate: false,
    branch: 'main',
    commit: { sha: SHA_SHOP, message: 'x', author: 'x', login: 'x', date: '2026-01-01T00:00:00Z' },
    files: {},
  },
  'acme/empty': {
    isPrivate: false,
    branch: 'main',
    commit: null,
    files: {},
  },
};

interface RecordedRequest {
  url: string;
  auth: string | null;
}

function makeFakeGitHubFetch(requests: RecordedRequest[]): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const auth = headers.Authorization ?? null;
    requests.push({ url, auth });
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    const notFound = () => json({ message: 'Not Found' }, 404);

    if (url === 'https://api.github.com/repos/acme/flaky') return json({ message: 'rate limited' }, 403);

    const rest = url.replace('https://api.github.com', '');
    const repoMatch = /^\/repos\/([^/]+\/[^/]+)$/.exec(rest);
    if (repoMatch) {
      const slug = repoMatch[1]!;
      const repo = REPOS[slug];
      if (!repo) return notFound();
      if (repo.isPrivate && auth !== `Bearer ${GITHUB_TOKEN}`) return notFound();
      return json({
        full_name: slug,
        html_url: `https://github.com/${slug}`,
        default_branch: repo.branch,
        private: repo.isPrivate,
      });
    }
    const commitsMatch = /^\/repos\/([^/]+\/[^/]+)\/commits\?per_page=1$/.exec(rest);
    if (commitsMatch) {
      const slug = commitsMatch[1]!;
      const repo = REPOS[slug];
      if (!repo) return notFound();
      if (repo.isPrivate && auth !== `Bearer ${GITHUB_TOKEN}`) return notFound();
      if (!repo.commit) return json([]);
      const c = repo.commit;
      return json([
        {
          sha: c.sha,
          html_url: `https://github.com/${slug}/commit/${c.sha.slice(0, 7)}`,
          commit: { message: c.message, author: { name: c.author, date: c.date } },
          author: { login: c.login },
        },
      ]);
    }
    const contentsMatch = /^\/repos\/([^/]+\/[^/]+)\/contents\/(.+)\?ref=(.+)$/.exec(rest);
    if (contentsMatch) {
      const slug = contentsMatch[1]!;
      const path = decodeURIComponent(contentsMatch[2]!);
      const repo = REPOS[slug];
      if (!repo) return notFound();
      if (repo.isPrivate && auth !== `Bearer ${GITHUB_TOKEN}`) return notFound();
      const file = repo.files[path];
      if (!file) return notFound();
      if ('status' in file) return json({ message: 'Not Found' }, file.status);
      if ('encoding' in file) return json({ type: 'file', sha: 'sha-img', encoding: 'none', content: '' });
      const buf = Buffer.from(file.text, 'utf8');
      return json({
        type: 'file',
        sha: `blob-${path}`,
        size: buf.length,
        encoding: 'base64',
        content: buf.toString('base64'),
      });
    }
    return notFound();
  }) as typeof fetch;
}

describe('Slipway — repository connection and read context (M4.1; OD-49, OD-50, OD-56, OD-58)', () => {
  let app: TestApp;
  let provider: CapturingProvider;
  let requests: RecordedRequest[];
  let owner: Account;
  let admin: Account;
  let sup: Account;
  let builder: Account;
  let reviewer: Account;
  let outsider: Account;
  let otherOwner: Account;
  let orgId: string;
  let yard: string;
  let yardAdmin: string;
  let yardFiles: string;
  let yardBig: string;
  let yardPrivate: string;
  let yardArchived: string;
  let yardEmpty: string;

  before(async () => {
    provider = new CapturingProvider();
    requests = [];
    const github = createGitHubClient({ token: GITHUB_TOKEN, fetchImpl: makeFakeGitHubFetch(requests) });
    app = await setupTestApp({ ai: provider, github });
    owner = await app.register('owner');
    admin = await app.register('admin');
    sup = await app.register('sup');
    builder = await app.register('builder');
    reviewer = await app.register('reviewer');
    outsider = await app.register('outsider');
    otherOwner = await app.register('other-owner');
    orgId = (await app.createOrg(owner.token)).id;
    assert.equal((await app.addMember(owner.token, orgId, admin.email, 'admin')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, sup.email, 'supervisor')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, builder.email, 'builder')).status, 201);
    assert.equal((await app.addMember(owner.token, orgId, reviewer.email, 'reviewer')).status, 201);
    const otherOrgId = (await app.createOrg(otherOwner.token)).id;
    assert.ok(otherOrgId);

    yard = (await app.createYard(owner.token, orgId, 'Slipway Yard')).id;
    yardAdmin = (await app.createYard(owner.token, orgId, 'Admin Yard')).id;
    yardFiles = (await app.createYard(owner.token, orgId, 'Files Yard')).id;
    yardBig = (await app.createYard(owner.token, orgId, 'Big Yard')).id;
    yardPrivate = (await app.createYard(owner.token, orgId, 'Private Yard')).id;
    yardArchived = (await app.createYard(owner.token, orgId, 'Archived Yard')).id;
    yardEmpty = (await app.createYard(owner.token, orgId, 'Empty Yard')).id;
  });

  after(async () => {
    await app.close();
  });

  // ---- helpers --------------------------------------------------------------

  const connect = (yardId: string, account: Account, body: Record<string, unknown>) =>
    app.api('POST', `/api/v1/yards/${yardId}/repository`, { token: account.token, body });

  const getRepo = (yardId: string, account: Account) =>
    app.api('GET', `/api/v1/yards/${yardId}/repository`, { token: account.token });

  const getContext = (yardId: string, account: Account) =>
    app.api('GET', `/api/v1/yards/${yardId}/repository/context`, { token: account.token });

  const disconnect = (yardId: string, account: Account) =>
    app.api('DELETE', `/api/v1/yards/${yardId}/repository`, { token: account.token });

  async function yardLogbook(yardId: string): Promise<any[]> {
    const res = await app.api('GET', `/api/v1/yards/${yardId}/logbook?limit=100`, { token: owner.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.events;
  }

  async function createDeliverable(yardId: string, title: string): Promise<any> {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/deliverables`, {
      token: builder.token,
      body: {
        title,
        contract: {
          domainConstraint: `Within ${title}`,
          architecturalBoundary: 'Test module only',
          definitionOfDone: 'All stages complete and audited',
        },
        stages: [{ title: 'Design' }, { title: 'Build' }],
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.deliverable;
  }

  async function startRun(yardId: string, body: Record<string, unknown>) {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/agent-runs`, { token: builder.token, body });
    assert.equal(res.status, 202, JSON.stringify(res.body));
    const finished = await waitForRun(app, builder.token, res.body.run.id);
    assert.equal(finished.body.run.status, 'succeeded', JSON.stringify(finished.body));
    return res.body.run;
  }

  // ---- tests ----------------------------------------------------------------

  test('path validation: repo-relative paths only', () => {
    for (const ok of ['README.md', 'docs/guide.md', 'src/app_v2.ts', '.env.example', 'a/b/c.txt']) {
      assert.equal(isValidRepoPath(ok), true, ok);
    }
    for (const bad of [
      '',
      '/etc/passwd',
      'docs/',
      '../secret',
      'a/../b',
      'a/./b',
      'a\\b',
      'has space.md',
      'q?.md',
      'hash#.md',
      'pct%.md',
      'x'.repeat(201),
    ]) {
      assert.equal(isValidRepoPath(bad), false, bad);
    }
  });

  test('empty Yard: no connection, context read refused, audit run sees repository null with zero rows', async () => {
    const empty = await getRepo(yardEmpty, reviewer);
    assert.equal(empty.status, 200, JSON.stringify(empty.body));
    assert.equal(empty.body.connection, null);

    const refused = await getContext(yardEmpty, reviewer);
    assert.equal(refused.status, 404);
    assert.equal(refused.body.error.code, 'repository_not_connected');

    const deliverable = await createDeliverable(yardEmpty, 'No-repo target');
    const run = await startRun(yardEmpty, { mode: 'audit-deliverable', deliverableId: deliverable.id });
    const manifest = run.contextManifest;
    assert.equal(manifest.contractVersion, 2);
    assert.deepEqual(
      manifest.sources.map((s: any) => s.kind),
      ['yard', 'deliverable', 'evidence', 'repository']
    );
    const repoSource = manifest.sources[3];
    assert.equal(repoSource.kind, 'repository');
    assert.equal(repoSource.label, 'Repository snapshot');
    assert.equal(repoSource.rows, 0);
    assert.deepEqual(repoSource.refs, []);
    assert.equal(repoSource.truncated, false);
    assert.equal(run.input.context.repository, null);
  });

  test('connect pins the latest commit, snapshots the declared paths, and logs the event without file content', async () => {
    const res = await connect(yard, owner, { repo: 'acme/shop', paths: ['README.md', 'docs/guide.md'] });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const c = res.body.connection;
    assert.equal(c.provider, 'github');
    assert.equal(c.repo, 'acme/shop');
    assert.equal(c.htmlUrl, 'https://github.com/acme/shop');
    assert.equal(c.defaultBranch, 'main');
    assert.equal(c.isPrivate, false);
    assert.equal(c.status, 'connected');
    assert.deepEqual(c.paths, ['README.md', 'docs/guide.md']);
    assert.equal(c.ref, SHA_SHOP);
    assert.equal(c.refKind, 'commit');
    assert.equal(c.commit.sha, SHA_SHOP);
    assert.equal(c.commit.shortSha, SHA_SHOP.slice(0, 7));
    assert.equal(c.commit.message, 'Add pricing page');
    assert.equal(c.commit.author, 'ada');
    assert.deepEqual(
      c.files.map((f: any) => [f.path, f.truncated, f.bytes]),
      [
        ['README.md', false, Buffer.byteLength(README_TEXT, 'utf8')],
        ['docs/guide.md', false, Buffer.byteLength(GUIDE_TEXT, 'utf8')],
      ]
    );
    assert.equal(c.files[0].sha, 'blob-README.md');
    assert.deepEqual(c.missing, []);
    assert.deepEqual(c.unread, []);
    assert.deepEqual(c.omitted, []);
    assert.equal(c.totalBytes, Buffer.byteLength(README_TEXT, 'utf8') + Buffer.byteLength(GUIDE_TEXT, 'utf8'));
    assert.equal(c.connectedBy, owner.userId);
    assert.equal(c.connectedByName, owner.name);
    assert.ok(c.connectedAt);
    assert.equal(c.disconnectedAt, null);

    // The outbound calls used the server token and fetched the file at the pinned commit.
    const contentsCalls = requests.filter((r) => r.url.includes('/contents/'));
    assert.ok(contentsCalls.some((r) => r.url.endsWith(`/contents/README.md?ref=${SHA_SHOP}`)));
    assert.ok(contentsCalls.some((r) => r.url.endsWith(`/contents/docs/guide.md?ref=${SHA_SHOP}`)));
    for (const r of requests) assert.equal(r.auth, `Bearer ${GITHUB_TOKEN}`);

    // Reviewer reads the connection; builder reads the context (file content at the pinned ref).
    const seen = await getRepo(yard, reviewer);
    assert.equal(seen.status, 200, JSON.stringify(seen.body));
    assert.equal(seen.body.connection.id, c.id);
    assert.ok(!JSON.stringify(seen.body).includes('A small storefront'), 'connection resource carries metadata only');

    const ctx = await getContext(yard, builder);
    assert.equal(ctx.status, 200, JSON.stringify(ctx.body));
    const context = ctx.body.context;
    assert.equal(context.repo, 'acme/shop');
    assert.equal(context.ref, SHA_SHOP);
    assert.equal(context.refKind, 'commit');
    assert.equal(context.isPrivate, false);
    assert.deepEqual(context.files, [
      { path: 'README.md', sha: 'blob-README.md', bytes: Buffer.byteLength(README_TEXT, 'utf8'), truncated: false, content: README_TEXT },
      { path: 'docs/guide.md', sha: 'blob-docs/guide.md', bytes: Buffer.byteLength(GUIDE_TEXT, 'utf8'), truncated: false, content: GUIDE_TEXT },
    ]);

    // The Logbook records the connection: metadata and file names only, never content or token.
    const events = await yardLogbook(yard);
    const event = events.find((e) => e.verb === 'repository.connected');
    assert.ok(event, 'repository.connected event');
    assert.equal(event.subjectType, 'repository_connection');
    assert.equal(event.subjectId, c.id);
    assert.equal(event.payload.provider, 'github');
    assert.equal(event.payload.repo, 'acme/shop');
    assert.equal(event.payload.htmlUrl, 'https://github.com/acme/shop');
    assert.equal(event.payload.defaultBranch, 'main');
    assert.equal(event.payload.isPrivate, false);
    assert.equal(event.payload.ref, SHA_SHOP);
    assert.equal(event.payload.refKind, 'commit');
    assert.deepEqual(event.payload.paths, ['README.md', 'docs/guide.md']);
    assert.deepEqual(event.payload.files, ['README.md', 'docs/guide.md']);
    assert.deepEqual(event.payload.missing, []);
    assert.deepEqual(event.payload.unread, []);
    assert.deepEqual(event.payload.omitted, []);
    assert.equal(event.payload.totalBytes, c.totalBytes);
    assert.equal(event.payload.content, undefined);
    const eventJson = JSON.stringify(event);
    for (const leaked of ['A small storefront', RAW_SHOP_EMAIL, RAW_SHOP_BEARER, GITHUB_TOKEN]) {
      assert.ok(!eventJson.includes(leaked), `leaked in event: ${leaked}`);
    }

    // The snapshot's original content is stored untouched.
    const row = await app.pool.query('SELECT snapshot FROM repository_connections WHERE id = $1', [c.id]);
    assert.equal(row.rows[0].snapshot.files[1].content, GUIDE_TEXT);
  });

  test('reading requires membership: anonymous 401, outsider and another organization 403', async () => {
    const anonRepo = await app.api('GET', `/api/v1/yards/${yard}/repository`);
    assert.equal(anonRepo.status, 401);
    const anonCtx = await app.api('GET', `/api/v1/yards/${yard}/repository/context`);
    assert.equal(anonCtx.status, 401);
    const anonPost = await app.api('POST', `/api/v1/yards/${yard}/repository`, { body: { repo: 'acme/shop' } });
    assert.equal(anonPost.status, 401);

    for (const path of [`/api/v1/yards/${yard}/repository`, `/api/v1/yards/${yard}/repository/context`]) {
      for (const account of [outsider, otherOwner]) {
        const res = await app.api('GET', path, { token: account.token });
        assert.equal(res.status, 403, `${account.name} ${path}`);
      }
    }
    const strangerPost = await connect(yardAdmin, outsider, { repo: 'acme/shop' });
    assert.equal(strangerPost.status, 403);
    const strangerDelete = await disconnect(yard, outsider);
    assert.equal(strangerDelete.status, 403);
  });

  test('connect and disconnect are admin+ only; an admin member connects with the default path', async () => {
    for (const account of [reviewer, builder, sup]) {
      const res = await connect(yardAdmin, account, { repo: 'acme/shop' });
      assert.equal(res.status, 403, account.name);
    }
    const rows = await app.pool.query('SELECT count(*)::int AS n FROM repository_connections WHERE yard_id = $1', [yardAdmin]);
    assert.equal(rows.rows[0].n, 0);

    const res = await connect(yardAdmin, admin, { repo: 'acme/shop' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(res.body.connection.paths, ['README.md']);
    assert.deepEqual(
      res.body.connection.files.map((f: any) => f.path),
      ['README.md']
    );
    assert.equal(res.body.connection.connectedBy, admin.userId);
    assert.equal(res.body.connection.connectedByName, admin.name);
  });

  test('invalid input is refused before any GitHub call: invalid_repo, invalid_path, schema', async () => {
    const before = requests.length;
    const badRepos = ['not-a-slug', 'https://gitlab.com/acme/shop', 'acme/../evil', 'acme/', 'acme/..', 'owner..name/repo'];
    for (const repo of badRepos) {
      const res = await connect(yardFiles, owner, { repo });
      assert.equal(res.status, 400, repo);
      assert.equal(res.body.error.code, 'invalid_repo', repo);
    }
    const traversal = await connect(yardFiles, owner, { repo: 'acme/shop', paths: ['../etc/passwd'] });
    assert.equal(traversal.status, 400);
    assert.equal(traversal.body.error.code, 'invalid_path');
    assert.deepEqual(traversal.body.error.details.invalidPaths, ['../etc/passwd']);

    const mixed = await connect(yardFiles, owner, { repo: 'acme/shop', paths: ['README.md', '/etc/hosts', 'docs\\win.md', 'a b.md', 'q?.md'] });
    assert.equal(mixed.status, 400);
    assert.equal(mixed.body.error.code, 'invalid_path');
    assert.deepEqual(mixed.body.error.details.invalidPaths, ['/etc/hosts', 'docs\\win.md', 'a b.md', 'q?.md']);

    const tooMany = await connect(yardFiles, owner, { repo: 'acme/shop', paths: Array.from({ length: 9 }, (_, i) => `f${i}.md`) });
    assert.equal(tooMany.status, 400);
    assert.equal(tooMany.body.error.code, 'validation_failed');

    const notArray = await connect(yardFiles, owner, { repo: 'acme/shop', paths: 'README.md' });
    assert.equal(notArray.status, 400);

    assert.equal(requests.length, before, 'no GitHub request was made for invalid input');
    const rows = await app.pool.query('SELECT count(*)::int AS n FROM repository_connections WHERE yard_id = $1', [yardFiles]);
    assert.equal(rows.rows[0].n, 0);
  });

  test('a repository the server cannot see is repo_not_found; a failing or commitless repository is repo_unavailable', async () => {
    const missing = await connect(yardFiles, owner, { repo: 'acme/private-thing' });
    assert.equal(missing.status, 422);
    assert.equal(missing.body.error.code, 'repo_not_found');

    const flaky = await connect(yardFiles, owner, { repo: 'acme/flaky' });
    assert.equal(flaky.status, 422);
    assert.equal(flaky.body.error.code, 'repo_unavailable');

    const empty = await connect(yardFiles, owner, { repo: 'acme/empty' });
    assert.equal(empty.status, 422);
    assert.equal(empty.body.error.code, 'repo_unavailable');

    const rows = await app.pool.query('SELECT count(*)::int AS n FROM repository_connections WHERE yard_id = $1', [yardFiles]);
    assert.equal(rows.rows[0].n, 0);
    const events = (await yardLogbook(yardFiles)).filter((e) => e.verb === 'repository.connected');
    assert.equal(events.length, 0);
  });

  test('missing files and unreadable files are recorded next to the files that were read', async () => {
    const res = await connect(yardFiles, owner, { repo: 'acme/shop', paths: ['README.md', 'missing.md', 'image.png'] });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const c = res.body.connection;
    assert.deepEqual(
      c.files.map((f: any) => f.path),
      ['README.md']
    );
    assert.deepEqual(c.missing, ['missing.md']);
    assert.equal(c.unread.length, 1);
    assert.equal(c.unread[0].path, 'image.png');
    assert.equal(c.unread[0].status, 'error');
    assert.deepEqual(c.omitted, []);
    const ctx = await getContext(yardFiles, reviewer);
    assert.deepEqual(ctx.body.context.files.map((f: any) => f.path), ['README.md']);
    assert.deepEqual(ctx.body.context.missing, ['missing.md']);
  });

  test('per-file and total byte caps truncate files and omit declared paths past the total', async () => {
    const res = await connect(yardBig, owner, { repo: 'acme/shop', paths: ['big.md', 'big2.md', 'big3.md'] });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const c = res.body.connection;
    assert.deepEqual(
      c.files.map((f: any) => [f.path, f.bytes, f.truncated]),
      [
        ['big.md', MAX_FILE_BYTES, true],
        ['big2.md', MAX_FILE_BYTES, true],
      ]
    );
    assert.equal(c.totalBytes, MAX_SNAPSHOT_BYTES);
    assert.deepEqual(c.omitted, ['big3.md']);
    const ctx = await getContext(yardBig, reviewer);
    for (const f of ctx.body.context.files) {
      assert.equal(Buffer.byteLength(f.content, 'utf8'), MAX_FILE_BYTES);
    }
    const events = await yardLogbook(yardBig);
    const event = events.find((e) => e.verb === 'repository.connected');
    assert.deepEqual(event.payload.omitted, ['big3.md']);
    assert.equal(event.payload.totalBytes, MAX_SNAPSHOT_BYTES);
  });

  test('a private repository connects only through the server token; the token never leaves the server', async () => {
    const before = requests.length;
    const res = await connect(yardPrivate, owner, { repo: 'acme/secret-app', paths: ['README.md', 'config.md'] });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const c = res.body.connection;
    assert.equal(c.isPrivate, true);
    assert.equal(c.ref, SHA_SECRET);
    assert.deepEqual(
      c.files.map((f: any) => f.path),
      ['README.md', 'config.md']
    );
    const after = requests.slice(before);
    assert.ok(after.length >= 4);
    for (const r of after) assert.equal(r.auth, `Bearer ${GITHUB_TOKEN}`);

    const ctx = await getContext(yardPrivate, reviewer);
    assert.equal(ctx.status, 200);
    assert.equal(ctx.body.context.isPrivate, true);
    assert.equal(ctx.body.context.files[1].content, SECRET_CONFIG);

    const events = await yardLogbook(yardPrivate);
    const responseJson = JSON.stringify(res.body);
    const eventJson = JSON.stringify(events);
    const row = await app.pool.query('SELECT row_to_json(rc) AS r FROM repository_connections rc WHERE rc.id = $1', [c.id]);
    for (const haystack of [responseJson, eventJson, JSON.stringify(row.rows[0].r)]) {
      assert.ok(!haystack.includes(GITHUB_TOKEN), 'server token leaked');
    }
    assert.equal(events.find((e) => e.verb === 'repository.connected').payload.isPrivate, true);

    // Without the token the same repository is invisible to the client: private repos need server credentials (OD-58).
    const anonClient = createGitHubClient({ token: null, fetchImpl: makeFakeGitHubFetch([]) });
    const denied = await buildRepositorySnapshot(anonClient, 'acme/secret-app', ['README.md']);
    assert.equal(denied.ok, false);
    if (!denied.ok) assert.equal(denied.code, 'repo_not_found');
    const okClient = createGitHubClient({ token: GITHUB_TOKEN, fetchImpl: makeFakeGitHubFetch([]) });
    const allowed = await buildRepositorySnapshot(okClient, 'acme/secret-app', ['README.md']);
    assert.equal(allowed.ok, true);
  });

  test('one active connection per Yard: a second connect is 409 with no new row or event; disconnect keeps history and reconnect creates a new connection', async () => {
    const countRows = async () =>
      (await app.pool.query('SELECT count(*)::int AS n FROM repository_connections WHERE yard_id = $1', [yardAdmin])).rows[0].n;
    const countEvents = async (verb: string) => (await yardLogbook(yardAdmin)).filter((e) => e.verb === verb).length;

    assert.equal(await countRows(), 1);
    assert.equal(await countEvents('repository.connected'), 1);
    const again = await connect(yardAdmin, owner, { repo: 'acme/shop', paths: ['README.md'] });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'already_connected');
    assert.equal(await countRows(), 1);
    assert.equal(await countEvents('repository.connected'), 1);

    for (const account of [reviewer, builder, sup]) {
      const res = await disconnect(yardAdmin, account);
      assert.equal(res.status, 403, account.name);
    }

    const first = (await getRepo(yardAdmin, owner)).body.connection;
    const off = await disconnect(yardAdmin, admin);
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.equal(off.body.connection.id, first.id);
    assert.equal(off.body.connection.status, 'disconnected');
    assert.equal(off.body.connection.disconnectedBy, admin.userId);
    assert.equal(off.body.connection.disconnectedByName, admin.name);
    assert.ok(off.body.connection.disconnectedAt);

    const event = (await yardLogbook(yardAdmin)).find((e) => e.verb === 'repository.disconnected');
    assert.ok(event, 'repository.disconnected event');
    assert.equal(event.subjectType, 'repository_connection');
    assert.equal(event.subjectId, first.id);
    assert.deepEqual(event.payload, { provider: 'github', repo: 'acme/shop', ref: SHA_SHOP });

    assert.equal((await getRepo(yardAdmin, owner)).body.connection, null);
    const ctx = await getContext(yardAdmin, owner);
    assert.equal(ctx.status, 404);
    assert.equal(ctx.body.error.code, 'repository_not_connected');
    const twice = await disconnect(yardAdmin, admin);
    assert.equal(twice.status, 404);
    assert.equal(twice.body.error.code, 'repository_not_connected');

    const back = await connect(yardAdmin, admin, { repo: 'acme/shop', paths: ['README.md'] });
    assert.equal(back.status, 201, JSON.stringify(back.body));
    assert.notEqual(back.body.connection.id, first.id);
    assert.equal(back.body.connection.status, 'connected');
    assert.equal(await countRows(), 2);
    assert.equal(await countEvents('repository.connected'), 2);
    assert.equal(await countEvents('repository.disconnected'), 1);
  });

  test('an archived Yard refuses connect and disconnect until restored', async () => {
    const archive = () => app.api('POST', `/api/v1/yards/${yardArchived}/archive`, { token: owner.token, body: {} });
    const restore = () => app.api('POST', `/api/v1/yards/${yardArchived}/restore`, { token: owner.token, body: {} });

    assert.equal((await archive()).status, 200);
    const refusedConnect = await connect(yardArchived, owner, { repo: 'acme/shop' });
    assert.equal(refusedConnect.status, 422);
    assert.equal(refusedConnect.body.error.code, 'yard_archived');

    assert.equal((await restore()).status, 200);
    const connected = await connect(yardArchived, owner, { repo: 'acme/shop' });
    assert.equal(connected.status, 201, JSON.stringify(connected.body));

    assert.equal((await archive()).status, 200);
    const refusedDisconnect = await disconnect(yardArchived, owner);
    assert.equal(refusedDisconnect.status, 422);
    assert.equal(refusedDisconnect.body.error.code, 'yard_archived');
    assert.equal((await getRepo(yardArchived, owner)).body.connection.id, connected.body.connection.id);

    assert.equal((await restore()).status, 200);
    assert.equal((await disconnect(yardArchived, owner)).status, 200);
  });

  test('an agent run reads the pinned snapshot, redacts secrets before storing or sending, and records the ref in its manifest', async () => {
    const deliverable = await createDeliverable(yard, 'Snapshot target');
    const run = await startRun(yard, { mode: 'audit-deliverable', deliverableId: deliverable.id });
    const manifest = run.contextManifest;
    assert.equal(manifest.contractVersion, 2);
    assert.deepEqual(
      manifest.sources.map((s: any) => s.kind),
      ['yard', 'deliverable', 'evidence', 'repository']
    );
    const repoSource = manifest.sources[3];
    assert.equal(repoSource.kind, 'repository');
    assert.equal(repoSource.label, 'Repository snapshot');
    assert.equal(repoSource.rows, 2);
    assert.equal(repoSource.truncated, false);
    assert.deepEqual(repoSource.refs, [{ id: 'acme/shop', version: SHA_SHOP }]);

    const repoCtx = run.input.context.repository;
    assert.equal(repoCtx.repo, 'acme/shop');
    assert.equal(repoCtx.ref, SHA_SHOP);
    assert.equal(repoCtx.commit.sha, SHA_SHOP);
    assert.equal(repoCtx.commit.shortSha, SHA_SHOP.slice(0, 7));
    assert.deepEqual(repoCtx.missing, []);
    assert.deepEqual(repoCtx.omitted, []);
    assert.equal(repoCtx.files.length, 2);
    assert.equal(repoCtx.files[0].path, 'README.md');
    assert.equal(repoCtx.files[0].content, README_TEXT);
    assert.equal(repoCtx.files[0].truncated, false);
    assert.equal(repoCtx.files[1].path, 'docs/guide.md');
    assert.ok(repoCtx.files[1].content.includes(`Contact [REDACTED:email] for access.`));
    assert.ok(repoCtx.files[1].content.includes('Authorization: [REDACTED:bearer_token]'));
    assert.ok(!repoCtx.files[1].content.includes(RAW_SHOP_EMAIL));
    assert.ok(!repoCtx.files[1].content.includes(RAW_SHOP_BEARER));

    const redactions = Object.fromEntries(manifest.redactions.map((r: any) => [r.kind, r.count]));
    assert.equal(redactions.email, 1);
    assert.equal(redactions.bearer_token, 1);

    // Nothing raw was stored in the run or sent to the provider; the snapshot itself stays untouched.
    const runJson = JSON.stringify({ input: run.input, manifest });
    assert.ok(!runJson.includes(RAW_SHOP_EMAIL));
    assert.ok(!runJson.includes(RAW_SHOP_BEARER));
    assert.ok(!runJson.includes(GITHUB_TOKEN));
    const sent = provider.calls[provider.calls.length - 1]!;
    assert.equal(sent.mode, 'audit-deliverable');
    assert.deepEqual(sent.context.repository, repoCtx);
    const sentJson = JSON.stringify(sent);
    assert.ok(!sentJson.includes(RAW_SHOP_EMAIL));
    assert.ok(!sentJson.includes(RAW_SHOP_BEARER));
    const snapshotRow = await app.pool.query(
      'SELECT snapshot FROM repository_connections WHERE yard_id = $1 AND disconnected_at IS NULL',
      [yard]
    );
    assert.equal(snapshotRow.rows[0].snapshot.files[1].content, GUIDE_TEXT);

    // A deliverable draft does not declare the repository source at all.
    const draft = await startRun(yard, { mode: 'draft-deliverable', prompt: 'Draft the next deliverable.' });
    assert.deepEqual(
      draft.contextManifest.sources.map((s: any) => s.kind),
      ['yard', 'deliverables']
    );
    assert.deepEqual(Object.keys(draft.input.context).sort(), ['deliverables', 'yard']);
  });

  test('after disconnect, agent runs read repository null and record zero rows', async () => {
    const off = await disconnect(yard, owner);
    assert.equal(off.status, 200, JSON.stringify(off.body));
    const deliverable = await createDeliverable(yard, 'Disconnected target');
    const run = await startRun(yard, { mode: 'audit-deliverable', deliverableId: deliverable.id });
    const repoSource = run.contextManifest.sources.find((s: any) => s.kind === 'repository');
    assert.equal(repoSource.rows, 0);
    assert.deepEqual(repoSource.refs, []);
    assert.equal(repoSource.truncated, false);
    assert.equal(run.input.context.repository, null);
  });
});
