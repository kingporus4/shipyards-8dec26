import type {
  AiAuditSummary,
  ApprovalKind,
  Deliverable,
  DeliverableStatus,
  Evidence,
  GitHubSummary,
  LogbookEvent,
  MomentumTone,
  OrgRole,
  YardStatus,
} from './types.ts';

export type Tone = 'neutral' | 'ok' | 'warn' | 'danger';

export const STATUS_LABEL: Record<DeliverableStatus, string> = {
  scoped: 'Scoped',
  executing: 'Executing',
  checks_passing: 'Checks passing',
  verified: 'Verified',
};

export const STATUS_TONE: Record<DeliverableStatus, Tone> = {
  scoped: 'neutral',
  executing: 'warn',
  checks_passing: 'ok',
  verified: 'ok',
};

export const STATUS_HINT: Record<DeliverableStatus, string> = {
  scoped: 'Contract is set; work has not started.',
  executing: 'Build is in progress.',
  checks_passing: 'Checks are green — waiting for sign-off.',
  verified: 'Signed off with evidence on record.',
};

export const YARD_STATUS_LABEL: Record<YardStatus, string> = {
  in_dry_dock: 'In dry dock',
  launched: 'Launched',
  refitting: 'Refitting',
};

export const ROLE_DESCRIPTION: Record<OrgRole, string> = {
  owner: 'Full control, including ownership and members.',
  admin: 'Manages members and settings; can decide approvals.',
  supervisor: 'Decides approvals; can build and move work.',
  builder: 'Creates yards, deliverables, runs agents and records evidence.',
  reviewer: 'Reads everything; changes nothing.',
};

export const MODE_LABEL: Record<string, string> = {
  'draft-deliverable': 'Deliverable draft',
  'audit-deliverable': 'Deliverable audit',
};

export const APPROVAL_KIND_LABEL: Record<ApprovalKind, string> = {
  deliverable_draft: 'Deliverable draft',
  status_transition: 'Status transition',
};

export const APPROVAL_STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  approved: 'Approved',
  applied: 'Applied',
  rejected: 'Rejected',
};

export function momentumTone(tone: MomentumTone): Tone {
  if (tone === 'emerald') return 'ok';
  if (tone === 'amber') return 'warn';
  return 'neutral';
}

export function errorTitle(err: { status: number; code: string }): string {
  if (err.status === 0) return 'Can’t reach the platform';
  if (err.code === 'ai_not_configured') return 'AI gateway not configured';
  if (err.status === 401) return 'Session expired';
  if (err.status === 403) return 'Not permitted';
  if (err.status === 404) return 'Not found';
  if (err.status === 409) return 'Conflict — something changed';
  if (err.status === 422) return 'Action not allowed yet';
  if (err.status === 429) return 'Rate limit reached';
  if (err.status === 503) return 'Service unavailable';
  return 'Something went wrong';
}

export function errorMeta(err: { code: string; requestId?: string | null }): string {
  return `${err.code}${err.requestId ? ` · ref ${err.requestId.slice(0, 8)}` : ''}`;
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

const EVIDENCE_KIND_LABEL: Record<string, string> = {
  github_repo: 'GitHub repo',
  ai_audit: 'AI audit',
  manual_signoff: 'Manual sign-off',
};

export function evidenceKindLabel(kind: string): string {
  return EVIDENCE_KIND_LABEL[kind] ?? kind;
}

export function asGitHubSummary(summary: Record<string, unknown>): GitHubSummary {
  return summary as unknown as GitHubSummary;
}

export function asAiAudit(summary: Record<string, unknown>): AiAuditSummary {
  const gaps = Array.isArray(summary.gaps) ? (summary.gaps as unknown[]).map(String) : [];
  const verdict = summary.verdict === 'pass' ? 'pass' : 'needs-work';
  return {
    verdict,
    summary: typeof summary.summary === 'string' ? summary.summary : '',
    gaps,
    model: typeof summary.model === 'string' ? summary.model : undefined,
    provider: typeof summary.provider === 'string' ? summary.provider : undefined,
  };
}

/** True when this evidence row satisfies the Verification Gate for its deliverable. */
export function isPassingEvidence(e: Evidence): boolean {
  if (e.kind === 'manual_signoff') return true;
  if (e.kind === 'ai_audit') return e.summary.verdict === 'pass';
  return false;
}

export interface GateState {
  satisfied: boolean;
  evidence: Evidence | null;
  hasFailingAudit: boolean;
}

/** The Verification Gate, mirrored from the platform's rule so the UI can explain it before a 422. */
export function gateStateFor(deliverable: Deliverable, evidence: Evidence[]): GateState {
  const linked = evidence
    .filter((e) => e.deliverableId === deliverable.id)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
  const passing = linked.find(isPassingEvidence) ?? null;
  return {
    satisfied: passing !== null,
    evidence: passing,
    hasFailingAudit: linked.some((e) => e.kind === 'ai_audit' && e.summary.verdict !== 'pass'),
  };
}

// ---------------------------------------------------------------------------
// Logbook events → human sentences
// ---------------------------------------------------------------------------

export interface EventDescription {
  title: string;
  detail: string;
  tone: Tone;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v);
}

function statusLabel(v: unknown): string {
  return STATUS_LABEL[v as DeliverableStatus] ?? str(v);
}

export function describeEvent(e: LogbookEvent): EventDescription {
  const p = e.payload ?? {};
  switch (e.verb) {
    case 'yard.created':
      return { title: 'Yard opened', detail: [str(p.name), str(p.slug)].filter(Boolean).join(' · '), tone: 'neutral' };
    case 'deliverable.created': {
      const stages = typeof p.stageCount === 'number' ? `${p.stageCount} ${p.stageCount === 1 ? 'stage' : 'stages'}` : '';
      return {
        title: 'Deliverable created',
        detail: [str(p.title) ? `“${str(p.title)}”` : '', statusLabel(p.status), stages].filter(Boolean).join(' · '),
        tone: 'neutral',
      };
    }
    case 'deliverable.updated': {
      const fields = Array.isArray(p.fields) ? (p.fields as unknown[]).join(', ') : '';
      return {
        title: 'Deliverable updated',
        detail: [fields ? `Changed ${fields}` : '', p.version ? `v${str(p.version)}` : ''].filter(Boolean).join(' · '),
        tone: 'neutral',
      };
    }
    case 'deliverable.status_changed':
      return {
        title: `Deliverable moved to ${statusLabel(p.to)}`,
        detail: `${statusLabel(p.from)} → ${statusLabel(p.to)}${p.version ? ` · v${str(p.version)}` : ''}`,
        tone: p.to === 'verified' ? 'ok' : 'neutral',
      };
    case 'stage.completed':
      return { title: 'Stage completed', detail: str(p.title), tone: 'ok' };
    case 'stage.reopened':
      return { title: 'Stage reopened', detail: str(p.title), tone: 'neutral' };
    case 'agent_run.created':
    case 'agent_run.succeeded': {
      const ok = e.verb === 'agent_run.succeeded';
      return {
        title: ok ? 'Agent run finished' : 'Agent run started',
        detail: [MODE_LABEL[str(p.mode)] ?? str(p.mode), str(p.agentSlug), [str(p.provider), str(p.model)].filter(Boolean).join('/')]
          .filter(Boolean)
          .join(' · '),
        tone: ok ? 'ok' : 'neutral',
      };
    }
    case 'agent_run.failed':
      return {
        title: 'Agent run failed',
        detail: [MODE_LABEL[str(p.mode)] ?? str(p.mode), str(p.error)].filter(Boolean).join(' · '),
        tone: 'danger',
      };
    case 'approval.requested':
      return { title: 'Approval requested', detail: str(p.summary), tone: 'warn' };
    case 'approval.approved':
      return { title: 'Approval granted', detail: 'Draft applied to the yard', tone: 'ok' };
    case 'approval.rejected':
      return { title: 'Approval rejected', detail: str(p.note) ? `Note: ${str(p.note)}` : 'No note left', tone: 'warn' };
    case 'evidence.recorded':
      return {
        title: 'Audit evidence recorded',
        detail: [str(p.verdict) === 'pass' ? 'Verdict: pass' : 'Verdict: needs work'].join(''),
        tone: str(p.verdict) === 'pass' ? 'ok' : 'warn',
      };
    case 'evidence.github_checked':
      return {
        title: 'GitHub repository checked',
        detail: [str(p.repo), str(p.status)].filter(Boolean).join(' · '),
        tone: p.ok === true ? 'ok' : 'warn',
      };
    case 'organization.created':
      return { title: 'Organization created', detail: str(p.name), tone: 'neutral' };
    case 'organization.member_added':
      return { title: 'Member added', detail: str(p.role), tone: 'neutral' };
    case 'organization.member_role_changed':
      return { title: 'Member role changed', detail: `${str(p.from)} → ${str(p.to)}`, tone: 'neutral' };
    default:
      return { title: e.verb, detail: e.subjectType, tone: 'neutral' };
  }
}
