import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ContextContractPanel } from '../src/features/approvals/ContextContractPanel.tsx';
import { api } from '../src/lib/api.ts';
import { describeContextManifest } from '../src/lib/describe.ts';
import type { ContextContractsResponse, ContextManifest } from '../src/lib/types.ts';

const origFetch = globalThis.fetch;
const origDocument = (globalThis as { document?: unknown }).document;

afterEach(() => {
  globalThis.fetch = origFetch;
  if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else Object.defineProperty(globalThis, 'document', { configurable: true, value: origDocument });
});

const contracts: ContextContractsResponse = {
  contractVersion: 1,
  contracts: [
    {
      mode: 'draft-deliverable',
      label: 'Draft a Deliverable',
      sources: [
        {
          kind: 'yard',
          label: 'Yard brief',
          fields: ['name', 'productBrief'],
          scope: 'This Yard only',
          limit: 1,
          versionedBy: 'yards.version',
        },
        {
          kind: 'deliverables',
          label: 'Active deliverables',
          fields: ['title', 'status'],
          scope: 'This Yard, active (not archived), ordered by position',
          limit: 50,
          versionedBy: 'deliverables.version per row',
        },
      ],
      maxBytes: 131072,
    },
    {
      mode: 'audit-deliverable',
      label: 'Audit a Deliverable',
      sources: [
        { kind: 'yard', label: 'Yard brief', fields: ['name', 'productBrief'], scope: 'This Yard only', limit: 1, versionedBy: 'yards.version' },
        {
          kind: 'deliverable',
          label: 'Subject deliverable',
          fields: ['title', 'status', 'contract.definitionOfDone', 'stages[].title', 'stages[].completed'],
          scope: 'This Yard, the deliverable the run is about',
          limit: 1,
          versionedBy: 'deliverables.version',
        },
        {
          kind: 'evidence',
          label: 'Deliverable evidence verdicts',
          fields: ['kind', 'source', 'verdict', 'observedAt'],
          scope: 'This Yard, linked to the subject deliverable, most recent first',
          limit: 10,
          versionedBy: 'evidence.observedAt (rows are append-only)',
        },
      ],
      maxBytes: 131072,
    },
    {
      mode: 'transition-deliverable',
      label: 'Propose a status transition',
      sources: [
        { kind: 'yard', label: 'Yard brief', fields: ['name', 'productBrief'], scope: 'This Yard only', limit: 1, versionedBy: 'yards.version' },
        {
          kind: 'deliverable',
          label: 'Subject deliverable',
          fields: ['title', 'status', 'contract.definitionOfDone', 'stages[].title', 'stages[].completed', 'nextStatus'],
          scope: 'This Yard, the deliverable the run is about',
          limit: 1,
          versionedBy: 'deliverables.version',
        },
        {
          kind: 'evidence',
          label: 'Deliverable evidence verdicts',
          fields: ['kind', 'source', 'verdict', 'observedAt'],
          scope: 'This Yard, linked to the subject deliverable, most recent first',
          limit: 10,
          versionedBy: 'evidence.observedAt (rows are append-only)',
        },
      ],
      maxBytes: 131072,
    },
  ],
  isolated: [
    'Threads and thread comments',
    'Documents and document versions',
    'Decisions and their rationale',
    'Member records (names, emails, roles, user ids)',
    'Other Yards in the same organization',
    'Other organizations',
  ],
  redactionRules: [
    { kind: 'private_key', label: 'PEM private key blocks' },
    { kind: 'bearer_token', label: 'Bearer tokens' },
    { kind: 'secret_assignment', label: 'Password, secret and key assignments' },
    { kind: 'api_token', label: 'Provider API keys and tokens' },
    { kind: 'email', label: 'Email addresses' },
  ],
  provider: {
    name: 'stub',
    model: 'stub-1',
    sent: "The run's system instruction, its prompt and the declared context JSON — nothing else.",
    neverSent: 'Member records, user or organization ids, credentials, other Yards, other organizations, archived items.',
    retention: 'Provider-side retention is governed by the Gemini API terms for the configured project and tier.',
    redaction: 'Every string passes the redaction rules before the run row is written and before the provider is called.',
  },
};

describe('context and data — contracts panel, manifest summary, api client', () => {
  it('renders the task-class contracts, their fields and limits, isolated data, redaction rules and provider terms', () => {
    const html = renderToStaticMarkup(createElement(ContextContractPanel, { data: contracts }));
    assert.ok(html.includes('Context &amp; data'));
    assert.ok(html.includes('3 task-class contracts'));
    assert.ok(html.includes('5 redaction rules'));
    assert.ok(html.includes('6 isolated data classes'));
    assert.ok(html.includes('provider stub/stub-1'));
    assert.ok(html.includes('Deliverable draft'));
    assert.ok(html.includes('Deliverable audit'));
    assert.ok(html.includes('Status transition'));
    assert.ok(html.includes('name, productBrief'));
    assert.ok(html.includes('title, status'));
    assert.ok(html.includes('nextStatus'));
    assert.ok(html.includes('evidence.observedAt (rows are append-only)'));
    assert.ok(html.includes('max 131072 bytes of context'));
    assert.ok(html.includes('Stays isolated'));
    assert.ok(html.includes('Threads and thread comments'));
    assert.ok(html.includes('inline-flex max-w-full'), 'isolated data pills wrap on narrow screens');
    assert.ok(html.includes('Redacted before anything is stored or sent'));
    assert.ok(html.includes('Email addresses'));
    assert.ok(html.includes('Provider data terms'));
    assert.ok(html.includes('declared context JSON'));
    assert.ok(html.includes('Gemini API terms'));
  });

  it('describeContextManifest summarises sources with versions, size and redactions', () => {
    const audit: ContextManifest = {
      contractVersion: 1,
      mode: 'audit-deliverable',
      sources: [
        { kind: 'yard', label: 'Yard brief', rows: 1, bytes: 120, truncated: false, refs: [{ id: 'yard-1', version: 2 }] },
        {
          kind: 'deliverable',
          label: 'Subject deliverable',
          rows: 1,
          bytes: 200,
          truncated: false,
          refs: [{ id: 'del-1', version: 4 }],
        },
        {
          kind: 'evidence',
          label: 'Deliverable evidence verdicts',
          rows: 2,
          bytes: 150,
          truncated: false,
          refs: [
            { id: 'ev-1', version: '2026-12-30T09:00:00.000Z' },
            { id: 'ev-2', version: '2026-12-30T08:00:00.000Z' },
          ],
        },
      ],
      contextBytes: 470,
      maxContextBytes: 131072,
      promptBytes: 60,
      redactions: [
        { kind: 'email', count: 1 },
        { kind: 'secret_assignment', count: 2 },
      ],
    };
    assert.equal(
      describeContextManifest(audit),
      'Yard v2 · Deliverable v4 · Evidence ×2 · 470 B · Email addresses ×1, Secret assignments ×2'
    );

    const draft: ContextManifest = {
      contractVersion: 1,
      mode: 'draft-deliverable',
      sources: [
        { kind: 'yard', label: 'Yard brief', rows: 1, bytes: 40, truncated: false, refs: [{ id: 'yard-1', version: 1 }] },
        {
          kind: 'deliverables',
          label: 'Active deliverables',
          rows: 50,
          bytes: 600,
          truncated: true,
          refs: [{ id: 'del-1', version: 3 }],
        },
      ],
      contextBytes: 640,
      maxContextBytes: 131072,
      promptBytes: 30,
      redactions: [],
    };
    assert.equal(describeContextManifest(draft), 'Yard v1 · Deliverables ×50 (truncated) · 640 B · no redactions');
  });

  it('getContextContracts GETs /api/v1/context-contracts', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify(contracts), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const res = await api.getContextContracts();
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.url, '/api/v1/context-contracts');
    assert.equal(calls[0]!.init?.method, 'GET');
    assert.equal(res.contracts.length, 3);
    assert.equal(res.provider.name, 'stub');
  });
});
