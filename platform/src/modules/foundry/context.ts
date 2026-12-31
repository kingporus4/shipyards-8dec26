import type { Queryable } from '../../db/pool.ts';
import { errors } from '../../http/errors.ts';
import { nextStatus, type DeliverableStatus } from '../keel/lifecycle.ts';
import { MAX_PATHS, type RepositorySnapshot } from '../slipway/service.ts';
import type { AgentMode } from './provider.ts';

/**
 * The context contract (M3.3, OD-44): what each task class may send to the
 * model provider, how big it may get, what stays isolated (OD-10), and which
 * kinds of text are redacted before anything is stored or sent. A run records
 * the manifest this module builds next to the exact prompt + context it sent.
 */

export const CONTEXT_CONTRACT_VERSION = 2;
/** Hard ceiling on the serialized context of one run, in UTF-8 bytes. */
export const MAX_CONTEXT_BYTES = 131_072;
export const MAX_DELIVERABLES_IN_CONTEXT = 50;
export const MAX_EVIDENCE_IN_CONTEXT = 10;

export type ContextSourceKind = 'yard' | 'deliverables' | 'deliverable' | 'evidence' | 'repository';

export interface ContextSourceDecl {
  kind: ContextSourceKind;
  label: string;
  fields: string[];
  scope: string;
  limit: number;
  versionedBy: string;
}

export interface ContextContract {
  mode: AgentMode;
  label: string;
  sources: ContextSourceDecl[];
  maxBytes: number;
}

export interface ContextSourceRecord {
  kind: ContextSourceKind;
  label: string;
  rows: number;
  bytes: number;
  truncated: boolean;
  /** The rows the source was read from, with the version each was read at. */
  refs: Array<{ id: string; version: number | string }>;
}

export interface ContextManifest {
  contractVersion: number;
  mode: AgentMode;
  sources: ContextSourceRecord[];
  contextBytes: number;
  maxContextBytes: number;
  promptBytes: number;
  /** Only the rules that fired, with the number of replacements each made. */
  redactions: Array<{ kind: RedactionKind; count: number }>;
}

// ---------------------------------------------------------------------------
// Data classes that must never leave the platform (OD-10)
// ---------------------------------------------------------------------------

/** Data classes no run may send to a provider. Only declared contract sources are ever read. */
export const ISOLATED_DATA: readonly string[] = [
  'Threads and thread comments',
  'Documents and document versions',
  'Decisions and their rationale',
  'Reviews and review comments',
  'Member records (names, emails, roles, user ids)',
  'Other Yards in the same organization',
  'Other organizations',
  'Archived deliverables and archived Yards',
  'Logbook events, notifications, handovers and allocation records',
  'Credentials, API keys and tokens (also redacted from declared context text)',
];

/** What the platform sends to the model provider, and what it never sends (OD-44). */
export const PROVIDER_DATA_TERMS = {
  sent: "The run's system instruction, its prompt and the declared context JSON — nothing else.",
  neverSent:
    'Member records, user or organization ids, credentials, other Yards, other organizations, archived items, or any isolated data class.',
  retention:
    'The provider is whichever approved provider the task class route selects (Google Gemini through @google/genai, or an OpenAI-compatible Chat Completions endpoint); provider-side retention and training are governed by that provider\'s API terms for the configured account and tier (the Gemini API terms for Google) — confirm the applicable terms before relying on them. The platform keeps its own copy of the run input, manifest and evaluation.',
  redaction:
    'Every string in the prompt and the declared context passes the redaction rules below before the run row is written and before the provider is called. Original rows in the platform are never rewritten.',
} as const;

// ---------------------------------------------------------------------------
// Redaction rules
// ---------------------------------------------------------------------------

export type RedactionKind = 'private_key' | 'bearer_token' | 'secret_assignment' | 'api_token' | 'email';

interface RedactionRule {
  kind: RedactionKind;
  label: string;
  pattern: RegExp;
  replace(match: string, ...groups: string[]): string;
}

const REDACTION_RULES: readonly RedactionRule[] = [
  {
    kind: 'private_key',
    label: 'PEM private key blocks',
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replace: () => '[REDACTED:private_key]',
  },
  {
    kind: 'bearer_token',
    label: 'Bearer tokens',
    pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
    replace: () => '[REDACTED:bearer_token]',
  },
  {
    kind: 'secret_assignment',
    label: 'Password, secret and key assignments (password=…, api_key: …)',
    pattern:
      /(\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|private[_-]?key|client[_-]?secret|credentials?)\b["']?\s*[:=]\s*)(?:"(?!\[REDACTED:)[^"\n]*"|'(?!\[REDACTED:)[^'\n]*'|(?!\[REDACTED:)[^\s,;]+)/gi,
    replace: (_match, key) => `${key}[REDACTED:secret]`,
  },
  {
    kind: 'api_token',
    label: 'Provider API keys and tokens (AIza…, sk-…, ghp_…, xox?-…)',
    pattern: /\b(?:AIza[0-9A-Za-z_-]{20,}|(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[abprs]-[A-Za-z0-9-]{10,})\b/g,
    replace: () => '[REDACTED:api_token]',
  },
  {
    kind: 'email',
    label: 'Email addresses',
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    replace: () => '[REDACTED:email]',
  },
];

/** Rule kinds and labels as served to the console; the patterns stay server-side. */
export const REDACTION_RULE_DESCRIPTORS: ReadonlyArray<{ kind: RedactionKind; label: string }> = REDACTION_RULES.map(
  (r) => ({ kind: r.kind, label: r.label })
);

function redactInto(text: string, counts: Map<RedactionKind, number>): string {
  let out = text;
  for (const rule of REDACTION_RULES) {
    let hits = 0;
    rule.pattern.lastIndex = 0;
    out = out.replace(rule.pattern, (...args: unknown[]) => {
      const match = String(args[0]);
      const groups = args.slice(1, -2).map((g) => (g === undefined ? '' : String(g)));
      hits += 1;
      return rule.replace(match, ...groups);
    });
    if (hits > 0) counts.set(rule.kind, (counts.get(rule.kind) ?? 0) + hits);
  }
  return out;
}

function redactValue(value: unknown, counts: Map<RedactionKind, number>): unknown {
  if (typeof value === 'string') return redactInto(value, counts);
  if (Array.isArray(value)) return value.map((v) => redactValue(v, counts));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) out[key] = redactValue(v, counts);
    return out;
  }
  return value;
}

function redactionList(counts: Map<RedactionKind, number>): Array<{ kind: RedactionKind; count: number }> {
  return REDACTION_RULES.filter((r) => (counts.get(r.kind) ?? 0) > 0).map((r) => ({
    kind: r.kind,
    count: counts.get(r.kind)!,
  }));
}

/** Applies the redaction rules to one string (exported for tests and reuse). */
export function redactText(text: string): { text: string; redactions: Array<{ kind: RedactionKind; count: number }> } {
  const counts = new Map<RedactionKind, number>();
  const out = redactInto(text, counts);
  return { text: out, redactions: redactionList(counts) };
}

// ---------------------------------------------------------------------------
// Context contracts per task class
// ---------------------------------------------------------------------------

const YARD_SOURCE: ContextSourceDecl = {
  kind: 'yard',
  label: 'Yard brief',
  fields: ['name', 'productBrief'],
  scope: 'This Yard only',
  limit: 1,
  versionedBy: 'yards.version',
};

const DELIVERABLES_SOURCE: ContextSourceDecl = {
  kind: 'deliverables',
  label: 'Active deliverables',
  fields: ['title', 'status'],
  scope: 'This Yard, active (not archived), ordered by position',
  limit: MAX_DELIVERABLES_IN_CONTEXT,
  versionedBy: 'deliverables.version per row',
};

function deliverableSource(mode: AgentMode): ContextSourceDecl {
  return {
    kind: 'deliverable',
    label: 'Subject deliverable',
    fields: [
      'title',
      'status',
      'contract.domainConstraint',
      'contract.architecturalBoundary',
      'contract.definitionOfDone',
      'stages[].title',
      'stages[].completed',
      ...(mode === 'transition-deliverable' ? ['nextStatus'] : []),
    ],
    scope: 'This Yard, the deliverable the run is about',
    limit: 1,
    versionedBy: 'deliverables.version',
  };
}

const EVIDENCE_SOURCE: ContextSourceDecl = {
  kind: 'evidence',
  label: 'Deliverable evidence verdicts',
  fields: ['kind', 'source', 'verdict', 'observedAt'],
  scope: 'This Yard, linked to the subject deliverable, most recent first',
  limit: MAX_EVIDENCE_IN_CONTEXT,
  versionedBy: 'evidence.observedAt (rows are append-only)',
};

const REPOSITORY_SOURCE: ContextSourceDecl = {
  kind: 'repository',
  label: 'Repository snapshot',
  fields: ['repo', 'ref', 'files[].path', 'files[].content'],
  scope: 'This Yard, the repository connected to it, read from its pinned snapshot commit',
  limit: MAX_PATHS,
  versionedBy: 'repository_connections.snapshot_ref (pinned commit SHA)',
};

export const CONTEXT_CONTRACTS: Record<AgentMode, ContextContract> = {
  'draft-deliverable': {
    mode: 'draft-deliverable',
    label: 'Draft a Deliverable',
    sources: [YARD_SOURCE, DELIVERABLES_SOURCE],
    maxBytes: MAX_CONTEXT_BYTES,
  },
  'audit-deliverable': {
    mode: 'audit-deliverable',
    label: 'Audit a Deliverable',
    sources: [YARD_SOURCE, deliverableSource('audit-deliverable'), EVIDENCE_SOURCE, REPOSITORY_SOURCE],
    maxBytes: MAX_CONTEXT_BYTES,
  },
  'transition-deliverable': {
    mode: 'transition-deliverable',
    label: 'Propose a status transition',
    sources: [YARD_SOURCE, deliverableSource('transition-deliverable'), EVIDENCE_SOURCE, REPOSITORY_SOURCE],
    maxBytes: MAX_CONTEXT_BYTES,
  },
  'qa-test-plan': {
    mode: 'qa-test-plan',
    label: 'Write a QA test plan',
    sources: [YARD_SOURCE, deliverableSource('qa-test-plan'), EVIDENCE_SOURCE, REPOSITORY_SOURCE],
    maxBytes: MAX_CONTEXT_BYTES,
  },
  'security-risk-review': {
    mode: 'security-risk-review',
    label: 'Review security risk',
    sources: [YARD_SOURCE, deliverableSource('security-risk-review'), EVIDENCE_SOURCE, REPOSITORY_SOURCE],
    maxBytes: MAX_CONTEXT_BYTES,
  },
  'documentation-draft': {
    mode: 'documentation-draft',
    label: 'Draft a document',
    sources: [YARD_SOURCE, deliverableSource('documentation-draft'), EVIDENCE_SOURCE, REPOSITORY_SOURCE],
    maxBytes: MAX_CONTEXT_BYTES,
  },
};

/** The prompt a run stores when the caller gave none, per deliverable-bound task class. */
function defaultDeliverablePrompt(mode: AgentMode, title: string, status: DeliverableStatus): string {
  switch (mode) {
    case 'transition-deliverable':
      return `Propose the next status for deliverable "${title}" (currently ${status}).`;
    case 'qa-test-plan':
      return `Write a test plan for deliverable "${title}".`;
    case 'security-risk-review':
      return `Review deliverable "${title}" for security and delivery risk.`;
    case 'documentation-draft':
      return `Draft a runbook document for deliverable "${title}".`;
    default:
      return `Audit deliverable "${title}" against its Definition of Done.`;
  }
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------

export interface AssembleRunInput {
  mode: AgentMode;
  yardId: string;
  deliverableId?: string;
  prompt?: string;
}

export interface AssembledRunInput {
  prompt: string;
  context: Record<string, unknown>;
  manifest: ContextManifest;
}

interface PendingSource {
  decl: ContextSourceDecl;
  value: unknown;
  refs: Array<{ id: string; version: number | string }>;
  rows: number;
  truncated: boolean;
}

function mapDeliverableForAudit(
  row: {
    title: string;
    status: string;
    contract_domain_constraint: string;
    contract_architectural_boundary: string;
    contract_definition_of_done: string;
  },
  stages: Array<{ title: string; completed: boolean }>
) {
  return {
    title: row.title,
    status: row.status,
    contract: {
      domainConstraint: row.contract_domain_constraint,
      architecturalBoundary: row.contract_architectural_boundary,
      definitionOfDone: row.contract_definition_of_done,
    },
    stages,
  };
}

/**
 * Reads only the sources the task class declares, redacts every string, and
 * returns the exact `{prompt, context}` the run will store and send plus the
 * manifest that records where it came from.
 */
export async function assembleRunInput(db: Queryable, input: AssembleRunInput): Promise<AssembledRunInput> {
  const mode = input.mode;
  const contract = CONTEXT_CONTRACTS[mode];

  const yardRes = await db.query<{
    id: string;
    name: string;
    product_brief: string;
    version: number;
    archived_at: Date | null;
  }>('SELECT id, name, product_brief, version, archived_at FROM yards WHERE id = $1', [input.yardId]);
  const yard = yardRes.rows[0];
  if (!yard) throw errors.notFound('Yard');
  if (yard.archived_at) {
    throw errors.unprocessable('yard_archived', 'This yard is archived and read-only. Restore the yard first.', {
      yardId: input.yardId,
    });
  }

  const yardValue = { name: yard.name, productBrief: yard.product_brief };
  const sources: PendingSource[] = [
    {
      decl: YARD_SOURCE,
      value: yardValue,
      refs: [{ id: yard.id, version: yard.version }],
      rows: 1,
      truncated: false,
    },
  ];

  let prompt: string;

  if (mode === 'draft-deliverable') {
    const existing = await db.query<{ id: string; title: string; status: string; version: number }>(
      'SELECT id, title, status, version FROM deliverables WHERE yard_id = $1 AND archived_at IS NULL ORDER BY position LIMIT $2',
      [input.yardId, MAX_DELIVERABLES_IN_CONTEXT + 1]
    );
    const truncated = existing.rows.length > MAX_DELIVERABLES_IN_CONTEXT;
    const rows = existing.rows.slice(0, MAX_DELIVERABLES_IN_CONTEXT);
    sources.push({
      decl: DELIVERABLES_SOURCE,
      value: rows.map((r) => ({ title: r.title, status: r.status })),
      refs: rows.map((r) => ({ id: r.id, version: r.version })),
      rows: rows.length,
      truncated,
    });
    prompt = input.prompt?.trim() || `Draft a deliverable for the yard "${yard.name}".`;
  } else {
    if (!input.deliverableId) {
      throw errors.badRequest(`deliverableId is required for mode "${mode}".`);
    }
    const delivRes = await db.query<{
      id: string;
      title: string;
      status: DeliverableStatus;
      version: number;
      archived_at: Date | null;
      contract_domain_constraint: string;
      contract_architectural_boundary: string;
      contract_definition_of_done: string;
    }>(
      `SELECT id, title, status, version, archived_at, contract_domain_constraint, contract_architectural_boundary, contract_definition_of_done
       FROM deliverables WHERE id = $1 AND yard_id = $2`,
      [input.deliverableId, input.yardId]
    );
    const deliv = delivRes.rows[0];
    if (!deliv) throw errors.notFound('Deliverable');
    if (deliv.archived_at) {
      throw errors.unprocessable(
        'deliverable_archived',
        'Archived deliverables are read-only. Restore the deliverable first.',
        { deliverableId: input.deliverableId }
      );
    }
    if (mode === 'transition-deliverable' && deliv.status === 'verified') {
      throw errors.unprocessable(
        'deliverable_frozen',
        'Verified deliverables are frozen and cannot move to another status.',
        { deliverableId: input.deliverableId, status: deliv.status }
      );
    }
    const stagesRes = await db.query<{ title: string; completed: boolean }>(
      'SELECT title, completed FROM stages WHERE deliverable_id = $1 ORDER BY position',
      [input.deliverableId]
    );
    const audit = mapDeliverableForAudit(deliv, stagesRes.rows);
    sources.push({
      decl: deliverableSource(mode),
      value: mode === 'transition-deliverable' ? { ...audit, nextStatus: nextStatus(deliv.status) } : audit,
      refs: [{ id: deliv.id, version: deliv.version }],
      rows: 1,
      truncated: false,
    });

    const evidenceRes = await db.query<{
      id: string;
      kind: string;
      source: string;
      summary: Record<string, unknown>;
      observed_at: Date;
    }>(
      `SELECT id, kind, source, summary, observed_at FROM evidence
       WHERE yard_id = $1 AND deliverable_id = $2
       ORDER BY observed_at DESC, id DESC LIMIT $3`,
      [input.yardId, input.deliverableId, MAX_EVIDENCE_IN_CONTEXT + 1]
    );
    const evidenceTruncated = evidenceRes.rows.length > MAX_EVIDENCE_IN_CONTEXT;
    const evidenceRows = evidenceRes.rows.slice(0, MAX_EVIDENCE_IN_CONTEXT);
    sources.push({
      decl: EVIDENCE_SOURCE,
      value: evidenceRows.map((e) => ({
        kind: e.kind,
        source: e.source,
        verdict: typeof e.summary?.verdict === 'string' ? e.summary.verdict : null,
        observedAt: e.observed_at.toISOString(),
      })),
      refs: evidenceRows.map((e) => ({ id: e.id, version: e.observed_at.toISOString() })),
      rows: evidenceRows.length,
      truncated: evidenceTruncated,
    });

    const repoRes = await db.query<{ repo: string; snapshot_ref: string; snapshot: RepositorySnapshot }>(
      'SELECT repo, snapshot_ref, snapshot FROM repository_connections WHERE yard_id = $1 AND disconnected_at IS NULL',
      [input.yardId]
    );
    const repo = repoRes.rows[0];
    if (repo) {
      const snap = repo.snapshot;
      const files = snap.files ?? [];
      sources.push({
        decl: REPOSITORY_SOURCE,
        value: {
          repo: repo.repo,
          ref: repo.snapshot_ref,
          commit: snap.commit ?? null,
          files: files.map((f) => ({ path: f.path, content: f.content, truncated: f.truncated })),
          missing: snap.missing ?? [],
          omitted: snap.omitted ?? [],
        },
        refs: [{ id: repo.repo, version: repo.snapshot_ref }],
        rows: files.length,
        truncated: files.some((f) => f.truncated) || (snap.omitted?.length ?? 0) > 0,
      });
    } else {
      sources.push({ decl: REPOSITORY_SOURCE, value: null, refs: [], rows: 0, truncated: false });
    }

    prompt = input.prompt?.trim() || defaultDeliverablePrompt(mode, deliv.title, deliv.status);
  }

  // Redact every string before it is stored or sent (OD-44). The original rows stay untouched.
  const counts = new Map<RedactionKind, number>();
  const byKind: Record<string, unknown> = {};
  const records: ContextSourceRecord[] = [];
  for (const source of sources) {
    const value = redactValue(source.value, counts);
    byKind[source.decl.kind] = value;
    records.push({
      kind: source.decl.kind,
      label: source.decl.label,
      rows: source.rows,
      bytes: Buffer.byteLength(JSON.stringify(value) ?? 'null', 'utf8'),
      truncated: source.truncated,
      refs: source.refs,
    });
  }

  const context: Record<string, unknown> =
    mode === 'draft-deliverable'
      ? { yard: byKind.yard, deliverables: byKind.deliverables }
      : { yard: byKind.yard, deliverable: byKind.deliverable, evidence: byKind.evidence, repository: byKind.repository };

  const redactedPrompt = redactInto(prompt, counts);
  const contextBytes = Buffer.byteLength(JSON.stringify(context), 'utf8');
  if (contextBytes > contract.maxBytes) {
    throw errors.unprocessable(
      'context_too_large',
      `The assembled context is ${contextBytes} bytes, above the ${contract.maxBytes}-byte contract limit.`,
      { contextBytes, maxContextBytes: contract.maxBytes }
    );
  }

  const manifest: ContextManifest = {
    contractVersion: CONTEXT_CONTRACT_VERSION,
    mode,
    sources: records,
    contextBytes,
    maxContextBytes: contract.maxBytes,
    promptBytes: Buffer.byteLength(redactedPrompt, 'utf8'),
    redactions: redactionList(counts),
  };

  return { prompt: redactedPrompt, context, manifest };
}
