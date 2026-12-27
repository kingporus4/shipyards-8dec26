import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRelativeGitHubTimestamp,
  normalizeGitHubApiPayload,
  parseGitHubRepoSlug,
} from './githubStatusLogic';

test('parseGitHubRepoSlug extracts clean owner/repo slugs and rejects invalid inputs', () => {
  assert.equal(parseGitHubRepoSlug('vercel/next.js'), 'vercel/next.js');
  assert.equal(
    parseGitHubRepoSlug('https://github.com/facebook/react.git'),
    'facebook/react'
  );
  assert.equal(
    parseGitHubRepoSlug('github.com/mayachen/proppulse-ai/tree/main'),
    'mayachen/proppulse-ai'
  );
  assert.equal(parseGitHubRepoSlug('../etc/passwd'), null);
  assert.equal(parseGitHubRepoSlug('owner/../../secret'), null);
  assert.equal(parseGitHubRepoSlug('just-a-word'), null);
  assert.equal(parseGitHubRepoSlug(''), null);
});

test('normalizeGitHubApiPayload maps live repository and commit metadata accurately', () => {
  const result = normalizeGitHubApiPayload({
    repo: 'facebook/react',
    checkedAt: '2026-12-25T20:00:00.000Z',
    repoJson: {
      full_name: 'facebook/react',
      html_url: 'https://github.com/facebook/react',
      default_branch: 'main',
      stargazers_count: 230000,
      open_issues_count: 900,
      private: false,
      pushed_at: '2026-12-25T19:30:00.000Z',
    },
    latestCommitJson: {
      sha: '8f31c09123456789abcdef',
      html_url: 'https://github.com/facebook/react/commit/8f31c09',
      commit: {
        message: 'Fix concurrent lane scheduler\n\nDetailed notes',
        author: { name: 'React Team', date: '2026-12-25T19:30:00.000Z' },
      },
      author: { login: 'acdlite' },
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, 'live');
  assert.equal(result.defaultBranch, 'main');
  assert.equal(result.latestCommit?.shortSha, '8f31c09');
  assert.equal(result.latestCommit?.message, 'Fix concurrent lane scheduler');
  assert.equal(result.latestCommit?.author, 'acdlite');
  assert.equal(result.message, 'Live on main · 8f31c09');
});

test('formatRelativeGitHubTimestamp formats recent and older ISO dates cleanly', () => {
  const now = Date.parse('2026-12-25T20:00:00.000Z');
  assert.equal(
    formatRelativeGitHubTimestamp('2026-12-25T19:59:30.000Z', now),
    'just now'
  );
  assert.equal(
    formatRelativeGitHubTimestamp('2026-12-25T19:42:00.000Z', now),
    '18m ago'
  );
  assert.equal(
    formatRelativeGitHubTimestamp('2026-12-25T15:00:00.000Z', now),
    '5h ago'
  );
  assert.equal(
    formatRelativeGitHubTimestamp('2026-10-01T00:00:00.000Z', now),
    '2026-10-01'
  );
  assert.equal(formatRelativeGitHubTimestamp(null, now), 'Unknown time');
});
