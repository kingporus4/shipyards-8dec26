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

  test('OD-27: manual sign-off requires owner/admin, mandatory note, records actor + Logbook event, refuses verified', async () => {
    const owner = await app.register('signoff-owner');
    const admin = await app.register('signoff-admin');
    const supervisor = await app.register('signoff-supervisor');
    const builder = await app.register('signoff-builder');
    const reviewer = await app.register('signoff-reviewer');
    const outsider = await app.register('signoff-outsider');
    const org = await app.createOrg(owner.token);
    await app.addMember(owner.token, org.id, admin.email, 'admin');
    await app.addMember(owner.token, org.id, supervisor.email, 'supervisor');
    await app.addMember(owner.token, org.id, builder.email, 'builder');
    await app.addMember(owner.token, org.id, reviewer.email, 'reviewer');
    const yard = await app.createYard(owner.token, org.id, 'Signoff Yard');

    const delivRes = await app.api('POST', `/api/v1/yards/${yard.id}/deliverables`, {
      token: builder.token,
      body: {
        title: 'Release checklist',
        contract: {
          domainConstraint: 'Release scope only',
          architecturalBoundary: 'Deployment pipeline',
          definitionOfDone: 'Signed off and verified',
        },
        stages: [{ title: 'Dry run' }],
      },
    });
    assert.equal(delivRes.status, 201);
    const d = delivRes.body.deliverable;
    const signoffPath = `/api/v1/yards/${yard.id}/evidence/manual-signoff`;

    // Lower roles and outsiders are refused with 403 forbidden.
    for (const [label, token] of [
      ['supervisor', supervisor.token],
      ['builder', builder.token],
      ['reviewer', reviewer.token],
      ['outsider', outsider.token],
    ] as const) {
      const denied = await app.api('POST', signoffPath, {
        token,
        body: { deliverableId: d.id, note: `${label} attempting signoff` },
      });
      assert.equal(denied.status, 403, label);
      assert.equal(denied.body.error.code, 'forbidden', label);
    }

    // Missing or too-short note → 400 validation_failed (never 500).
    const shortNote = await app.api('POST', signoffPath, {
      token: admin.token,
      body: { deliverableId: d.id, note: 'ok' },
    });
    assert.equal(shortNote.status, 400);
    assert.equal(shortNote.body.error.code, 'validation_failed');

    const missingDeliverable = await app.api('POST', signoffPath, {
      token: admin.token,
      body: { note: 'Missing deliverable id' },
    });
    assert.equal(missingDeliverable.status, 400);
    assert.equal(missingDeliverable.body.error.code, 'validation_failed');

    // Unknown deliverable → 404 not_found.
    const unknown = await app.api('POST', signoffPath, {
      token: admin.token,
      body: { deliverableId: '00000000-0000-4000-8000-000000000000', note: 'Ghost deliverable' },
    });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.code, 'not_found');

    // Admin allowed → 201 with actor, role, note, and Logbook event.
    const ok = await app.api('POST', signoffPath, {
      token: admin.token,
      body: { deliverableId: d.id, note: 'Verified deployment checklist manually.' },
    });
    assert.equal(ok.status, 201);
    const ev = ok.body.evidence;
    assert.equal(ev.kind, 'manual_signoff');
    assert.equal(ev.source, 'manual');
    assert.equal(ev.deliverableId, d.id);
    assert.equal(ev.summary.note, 'Verified deployment checklist manually.');
    assert.equal(ev.summary.signedOffByUserId, admin.userId);
    assert.equal(ev.summary.signedOffByRole, 'admin');
    assert.ok(typeof ev.summary.signedOffByName === 'string' && ev.summary.signedOffByName.length > 0);

    const logbook = await app.api('GET', `/api/v1/yards/${yard.id}/logbook`, { token: owner.token });
    const event = logbook.body.events.find((e: any) => e.verb === 'evidence.manual_signoff');
    assert.ok(event, 'expected evidence.manual_signoff event in logbook');
    assert.equal(event.payload.deliverableId, d.id);
    assert.equal(event.payload.signedOffByRole, 'admin');
    assert.equal(event.actorUserId, admin.userId);

    // Complete stage, advance, verify with manual sign-off evidence.
    await app.api('POST', `/api/v1/stages/${d.stages[0].id}/complete`, { token: builder.token, body: { completed: true } });
    await app.api('POST', `/api/v1/deliverables/${d.id}/status`, { token: builder.token, body: { to: 'executing' } });
    await app.api('POST', `/api/v1/deliverables/${d.id}/status`, { token: builder.token, body: { to: 'checks_passing' } });
    const verified = await app.api('POST', `/api/v1/deliverables/${d.id}/status`, {
      token: builder.token,
      body: { to: 'verified' },
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.body.deliverable.status, 'verified');

    // Manual sign-off on an already verified deliverable is refused (422 deliverable_frozen).
    const afterFreeze = await app.api('POST', signoffPath, {
      token: owner.token,
      body: { deliverableId: d.id, note: 'Too late sign-off attempt' },
    });
    assert.equal(afterFreeze.status, 422);
    assert.equal(afterFreeze.body.error.code, 'deliverable_frozen');
  });
});
