import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { normalizeGitHubApiPayload, parseGitHubRepoSlug } from '../src/modules/evidence/github.ts';
import { setupTestApp, type TestApp } from './helpers.ts';

describe('Evidence — GitHub repository checks', () => {
  let app: TestApp;
  let ownerToken: string;
  let reviewerToken: string;
  let yardId: string;

  before(async () => {
    app = await setupTestApp();
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const yard = await app.createYard(owner.token, org.id);
    ownerToken = owner.token;
    yardId = yard.id;

    const reviewer = await app.register('reviewer');
    assert.equal((await app.addMember(owner.token, org.id, reviewer.email, 'reviewer')).status, 201);
    reviewerToken = reviewer.token;
  });

  after(async () => {
    await app.close();
  });

  test('parseGitHubRepoSlug accepts URLs and slugs, rejects traversal and junk', () => {
    assert.equal(parseGitHubRepoSlug('vercel/next.js'), 'vercel/next.js');
    assert.equal(parseGitHubRepoSlug('https://github.com/vercel/next.js'), 'vercel/next.js');
    assert.equal(parseGitHubRepoSlug('http://www.github.com/vercel/next.js.git'), 'vercel/next.js');
    assert.equal(parseGitHubRepoSlug('github.com/vercel/next.js/tree/canary'), 'vercel/next.js');
    assert.equal(parseGitHubRepoSlug('  vercel/next.js?tab=readme#top  '), 'vercel/next.js');
    assert.equal(parseGitHubRepoSlug('https://github.com/vercel/next.js/'), 'vercel/next.js');

    assert.equal(parseGitHubRepoSlug(''), null);
    assert.equal(parseGitHubRepoSlug('justone'), null);
    assert.equal(parseGitHubRepoSlug('../next.js'), null);
    assert.equal(parseGitHubRepoSlug('vercel/..'), null);
    assert.equal(parseGitHubRepoSlug('../../etc/passwd'), null);
    assert.equal(parseGitHubRepoSlug('https://evil.example.com/vercel/next.js'), null);
    assert.equal(parseGitHubRepoSlug('vercel/next.js/../../secrets'), null);
  });

  test('normalizeGitHubApiPayload maps repo + commit, tolerates missing commit', () => {
    const live = normalizeGitHubApiPayload({
      repo: 'vercel/next.js',
      repoJson: {
        full_name: 'vercel/next.js',
        html_url: 'https://github.com/vercel/next.js',
        default_branch: 'canary',
        stargazers_count: 130000,
        open_issues_count: 2500,
        private: false,
        pushed_at: '2026-12-26T09:00:00Z',
      },
      latestCommitJson: {
        sha: 'abcdef1234567890abcdef1234567890abcdef12',
        html_url: 'https://github.com/vercel/next.js/commit/abcdef1',
        commit: {
          message: 'Fix router cache invalidation\n\nLong body',
          author: { name: 'Jane Dev', date: '2026-12-20T10:00:00Z' },
        },
        author: { login: 'janedev' },
      },
      checkedAt: '2026-12-26T10:00:00.000Z',
    });
    assert.equal(live.ok, true);
    assert.equal(live.status, 'live');
    assert.equal(live.defaultBranch, 'canary');
    assert.equal(live.stars, 130000);
    assert.equal(live.openIssues, 2500);
    assert.equal(live.isPrivate, false);
    assert.equal(live.latestCommit?.shortSha, 'abcdef1');
    assert.equal(live.latestCommit?.message, 'Fix router cache invalidation');
    assert.equal(live.latestCommit?.author, 'janedev');
    assert.equal(live.message, 'Live on canary · abcdef1');
    assert.equal(live.checkedAt, '2026-12-26T10:00:00.000Z');

    const noCommit = normalizeGitHubApiPayload({ repo: 'acme/empty', repoJson: {} });
    assert.equal(noCommit.ok, true);
    assert.equal(noCommit.defaultBranch, 'main');
    assert.equal(noCommit.latestCommit, null);
    assert.equal(noCommit.message, 'Live on main');
    assert.equal(noCommit.htmlUrl, 'https://github.com/acme/empty');
  });

  test('invalid repos are rejected with 400 invalid_repo and never recorded', async () => {
    for (const repo of ['not a repo', '../../etc/passwd', 'https://evil.example.com/a/b']) {
      const res = await app.api('POST', `/api/v1/yards/${yardId}/evidence/github-check`, {
        token: ownerToken,
        body: { repo },
      });
      assert.equal(res.status, 400, `repo=${repo}`);
      assert.equal(res.body.error.code, 'invalid_repo');
    }
  });

  test('live repo check records Evidence + Logbook event', async () => {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/evidence/github-check`, {
      token: ownerToken,
      body: { repo: 'https://github.com/vercel/next.js' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.status.ok, true);
    assert.equal(res.body.status.status, 'live');
    assert.equal(res.body.status.repo, 'vercel/next.js');
    assert.equal(res.body.status.defaultBranch, 'canary');
    assert.equal(res.body.status.stars, 130000);
    assert.equal(res.body.status.openIssues, 2500);
    assert.equal(res.body.status.latestCommit.shortSha, 'abcdef1');
    assert.equal(res.body.status.latestCommit.message, 'Fix router cache invalidation');
    assert.equal(res.body.status.latestCommit.author, 'janedev');

    const ev = res.body.evidence;
    assert.equal(ev.kind, 'github_repo');
    assert.equal(ev.source, 'github');
    assert.equal(ev.externalRef, 'vercel/next.js');
    assert.equal(ev.url, 'https://github.com/vercel/next.js');
    assert.equal(ev.yardId, yardId);
    assert.equal(ev.deliverableId, null);
    assert.equal(ev.summary.ok, true);
    assert.equal(ev.summary.status, 'live');
    assert.equal(ev.summary.latestCommit.shortSha, 'abcdef1');
  });

  test('404 repo is still recorded as evidence with status not_found', async () => {
    const res = await app.api('POST', `/api/v1/yards/${yardId}/evidence/github-check`, {
      token: ownerToken,
      body: { repo: 'acme/private-thing' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.status.ok, false);
    assert.equal(res.body.status.status, 'not_found');
    assert.equal(res.body.status.latestCommit, null);
    assert.equal(res.body.evidence.kind, 'github_repo');
    assert.equal(res.body.evidence.externalRef, 'acme/private-thing');
    assert.equal(res.body.evidence.summary.ok, false);
    assert.equal(res.body.evidence.summary.status, 'not_found');
  });

  test('GET evidence lists newest first; logbook has github_checked events; reviewer cannot trigger checks', async () => {
    const list = await app.api('GET', `/api/v1/yards/${yardId}/evidence`, { token: ownerToken });
    assert.equal(list.status, 200);
    assert.equal(list.body.evidence.length, 2);
    assert.equal(list.body.evidence[0].summary.status, 'not_found');
    assert.equal(list.body.evidence[1].summary.status, 'live');

    const logbook = await app.api('GET', `/api/v1/yards/${yardId}/logbook`, { token: ownerToken });
    const checks = logbook.body.events.filter((e: any) => e.verb === 'evidence.github_checked');
    assert.equal(checks.length, 2);
    assert.deepEqual(
      checks.map((e: any) => [e.payload.repo, e.payload.ok]).reverse(),
      [
        ['vercel/next.js', true],
        ['acme/private-thing', false],
      ]
    );

    const readByReviewer = await app.api('GET', `/api/v1/yards/${yardId}/evidence`, { token: reviewerToken });
    assert.equal(readByReviewer.status, 200);

    const triggerByReviewer = await app.api('POST', `/api/v1/yards/${yardId}/evidence/github-check`, {
      token: reviewerToken,
      body: { repo: 'vercel/next.js' },
    });
    assert.equal(triggerByReviewer.status, 403);
    assert.equal(triggerByReviewer.body.error.code, 'forbidden');
  });
});
