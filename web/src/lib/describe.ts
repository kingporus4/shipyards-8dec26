import type {
  AgentRunStatus,
  AiAuditSummary,
  AiRiskReviewSummary,
  AiTestPlanSummary,
  ApprovalKind,
  ContextManifest,
  DecisionStatus,
  Deliverable,
  DeliverableContract,
  DeliverableStatus,
  DocumentDraftProposal,
  DocumentKind,
  Evidence,
  GitHubSummary,
  LogbookEvent,
  ManualSignoffSummary,
  Member,
  MomentumTone,
  NotificationItem,
  NotificationType,
  OrgRole,
  ReviewState,
  ReviewStatus,
  RunErrorCode,
  Stage,
  ThreadStatus,
  YardStatus,
} from './types.ts';
import { formatTokens, truncate } from './format.ts';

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
  checks_passing: 'warn',
  verified: 'ok',
};

export const STATUS_HINT: Record<DeliverableStatus, string> = {
  scoped: 'Contract is set; work has not started.',
  executing: 'Build is in progress.',
  checks_passing: 'Checks are recorded — waiting for evidence and sign-off.',
  verified: 'Signed off with evidence on record.',
};

export const YARD_STATUS_LABEL: Record<YardStatus, string> = {
  in_dry_dock: 'In dry dock',
  launched: 'Launched',
  refitting: 'Refitting',
};

export const YARD_STATUS_HINT: Record<YardStatus, string> = {
  in_dry_dock: 'Being scoped and built. Nothing is live yet.',
  launched: 'Live for its users. Regression work happens in refitting.',
  refitting: 'Under maintenance. Stays live; return to launched when done.',
};

export const YARD_STATUS_TONE: Record<YardStatus, Tone> = {
  in_dry_dock: 'neutral',
  launched: 'ok',
  refitting: 'warn',
};

/** Label for the one status move a yard may make next (OD-29). */
export const YARD_STATUS_ACTION: Record<YardStatus, string> = {
  in_dry_dock: 'Mark launched',
  launched: 'Move to refitting',
  refitting: 'Return to launched',
};

export const REVIEW_STATE_LABEL: Record<ReviewState, string> = {
  not_in_review: 'Not in review',
  awaiting_evidence: 'Awaiting evidence',
  evidence_on_record: 'Evidence on record',
  closed: 'Closed',
};

export const REVIEW_STATE_TONE: Record<ReviewState, Tone> = {
  not_in_review: 'neutral',
  awaiting_evidence: 'warn',
  evidence_on_record: 'ok',
  closed: 'ok',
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
  'transition-deliverable': 'Status transition',
  'qa-test-plan': 'QA test plan',
  'security-risk-review': 'Security risk review',
  'documentation-draft': 'Documentation draft',
};

export const RUN_STATUS_LABEL: Record<AgentRunStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  succeeded: 'Succeeded',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export const EVALUATION_OUTCOME_LABEL: Record<string, string> = {
  succeeded: 'Succeeded',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export const REVIEW_OUTCOME_LABEL: Record<string, string> = {
  pending: 'review pending',
  applied: 'review applied',
  rejected: 'review rejected',
};

export const RUN_ERROR_CODE_LABEL: Record<RunErrorCode, string> = {
  provider_error: 'Provider error',
  invalid_output: 'Invalid model output',
  timeout: 'Timed out',
  cancelled: 'Cancelled',
  worker_lost: 'Worker lost',
  worker_shutdown: 'Worker stopped',
  yard_archived: 'Yard archived',
};

export function runErrorLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  return RUN_ERROR_CODE_LABEL[code as RunErrorCode] ?? code;
}

/** Queued and running are the only non-final states; everything else is terminal (OD-41). */
export function isTerminalRun(run: { status: AgentRunStatus }): boolean {
  return run.status === 'succeeded' || run.status === 'failed' || run.status === 'cancelled';
}

export const APPROVAL_KIND_LABEL: Record<ApprovalKind, string> = {
  deliverable_draft: 'Deliverable draft',
  status_transition: 'Status transition',
  document_draft: 'Document draft',
};

export const APPROVAL_STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  approved: 'Approved',
  applied: 'Approved & applied',
  rejected: 'Rejected',
};

export const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = {
  requirements: 'Requirements',
  architecture: 'Architecture',
  api: 'API',
  runbook: 'Runbook',
  handover: 'Handover',
  note: 'Note',
};

export const THREAD_STATUS_LABEL: Record<ThreadStatus, string> = {
  open: 'Open',
  resolved: 'Resolved',
};

export const THREAD_STATUS_TONE: Record<ThreadStatus, Tone> = {
  open: 'warn',
  resolved: 'ok',
};

export const DECISION_STATUS_LABEL: Record<DecisionStatus, string> = {
  active: 'Active',
  superseded: 'Superseded',
};

export const DECISION_STATUS_TONE: Record<DecisionStatus, Tone> = {
  active: 'ok',
  superseded: 'neutral',
};

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  requested: 'Requested',
  approved: 'Approved',
  changes_requested: 'Changes requested',
};

export const REVIEW_STATUS_TONE: Record<ReviewStatus, Tone> = {
  requested: 'warn',
  approved: 'ok',
  changes_requested: 'danger',
};

export function memberName(members: Member[], userId: string | null | undefined): string {
  if (!userId) return 'A member';
  return members.find((m) => m.userId === userId)?.name ?? 'A member';
}

export function momentumTone(tone: MomentumTone): Tone {
  if (tone === 'emerald') return 'ok';
  if (tone === 'amber') return 'warn';
  return 'neutral';
}

export function errorTitle(err: { status: number; code: string }): string {
  if (err.status === 0) return 'Can’t reach the platform';
  if (err.code === 'thread_resolved') return 'Thread is resolved';
  if (err.code === 'run_finished') return 'Run already finished';
  if (err.code === 'allocation_exceeded') return 'Allocation used up';
  if (err.code === 'allocation_target_invalid') return 'Allocation target not valid';
  if (err.code === 'allocation_request_pending') return 'Capacity request already pending';
  if (err.code === 'review_decided') return 'Review is decided';
  if (err.code === 'decision_already_superseded') return 'Decision already superseded';
  if (err.code === 'invalid_reference') return 'Reference not in this yard';
  if (err.code === 'already_decided') return 'Review already decided';
  if (err.code === 'assignee_not_eligible') return 'Assignee not eligible';
  if (err.code === 'invalid_proposal') return 'Proposal not valid';
  if (err.code === 'ai_not_configured') return 'AI gateway not configured';
  if (err.code === 'contract_incomplete') return 'Contract incomplete';
  if (err.code === 'stages_incomplete') return 'Stages incomplete';
  if (err.code === 'deliverable_frozen') return 'Deliverable frozen';
  if (err.code === 'yard_archived') return 'Yard archived';
  if (err.code === 'deliverable_archived') return 'Deliverable archived';
  if (err.code === 'owner_not_member') return 'Owner must be a member';
  if (err.code === 'dependency_cycle') return 'Dependency cycle';
  if (err.code === 'dependency_invalid') return 'Dependency not allowed';
  if (err.code === 'stage_limit_reached') return 'Stage limit reached';
  if (err.code === 'stage_order_invalid') return 'Stage order invalid';
  if (err.code === 'yard_deliverable_limit') return 'Yard is at its deliverable limit';
  if (err.code === 'invalid_transition') return 'Transition not allowed';
  if (err.code === 'invalid_status') return 'Unknown status';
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
  ai_test_plan: 'QA test plan',
  ai_risk_review: 'Security risk review',
};

export function evidenceKindLabel(kind: string): string {
  return EVIDENCE_KIND_LABEL[kind] ?? kind;
}

/** Display label for a GitHub snapshot status — never call a point-in-time snapshot "live". */
export function githubStatusLabel(status: string): string {
  if (status === 'live') return 'checked';
  return status.replace('_', ' ');
}

/** Normalise GitHub check summary text so snapshots read "Checked on …" rather than "Live on …". */
export function formatGitHubMessage(message: string): string {
  return message.replace(/^Live on /i, 'Checked on ');
}

export function asGitHubSummary(summary: Record<string, unknown>): GitHubSummary {
  return summary as unknown as GitHubSummary;
}

export const CONTRACT_FIELD_LABELS: Record<keyof DeliverableContract, string> = {
  domainConstraint: 'Domain constraint',
  architecturalBoundary: 'Architectural boundary',
  definitionOfDone: 'Definition of done',
};

const CONTRACT_FIELDS: ReadonlyArray<keyof DeliverableContract> = [
  'domainConstraint',
  'architecturalBoundary',
  'definitionOfDone',
];

export function missingContractFields(
  contract: Partial<DeliverableContract> | undefined | null
): Array<keyof DeliverableContract> {
  return CONTRACT_FIELDS.filter((field) => (contract?.[field] ?? '').trim().length === 0);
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
    requestedByUserId: typeof summary.requestedByUserId === 'string' ? summary.requestedByUserId : undefined,
    requestedByName: typeof summary.requestedByName === 'string' ? summary.requestedByName : undefined,
  };
}

export function asManualSignoff(summary: Record<string, unknown>): ManualSignoffSummary {
  const note =
    typeof summary.note === 'string'
      ? summary.note
      : typeof summary.summary === 'string'
        ? summary.summary
        : '';
  return {
    note,
    signedOffByUserId: typeof summary.signedOffByUserId === 'string' ? summary.signedOffByUserId : undefined,
    signedOffByName: typeof summary.signedOffByName === 'string' ? summary.signedOffByName : undefined,
    signedOffByRole: typeof summary.signedOffByRole === 'string' ? summary.signedOffByRole : undefined,
  };
}

export function asAiTestPlan(summary: Record<string, unknown>): AiTestPlanSummary {
  const rawCases = Array.isArray(summary.cases) ? summary.cases : [];
  const cases = rawCases
    .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object')
    .map((c) => ({
      title: typeof c.title === 'string' ? c.title : '',
      steps: Array.isArray(c.steps) ? c.steps.map(String) : [],
      expected: typeof c.expected === 'string' ? c.expected : '',
    }));
  return {
    summary: typeof summary.summary === 'string' ? summary.summary : '',
    cases,
    model: typeof summary.model === 'string' ? summary.model : undefined,
    provider: typeof summary.provider === 'string' ? summary.provider : undefined,
    requestedByUserId: typeof summary.requestedByUserId === 'string' ? summary.requestedByUserId : undefined,
    requestedByName: typeof summary.requestedByName === 'string' ? summary.requestedByName : undefined,
  };
}

const RISK_LEVELS: readonly string[] = ['low', 'medium', 'high', 'critical'];

export function asAiRiskReview(summary: Record<string, unknown>): AiRiskReviewSummary {
  const risk = typeof summary.risk === 'string' && RISK_LEVELS.includes(summary.risk) ? summary.risk : 'medium';
  const rawFindings = Array.isArray(summary.findings) ? summary.findings : [];
  const findings = rawFindings
    .filter((f): f is Record<string, unknown> => Boolean(f) && typeof f === 'object')
    .map((f) => ({
      title: typeof f.title === 'string' ? f.title : '',
      severity:
        typeof f.severity === 'string' && RISK_LEVELS.includes(f.severity)
          ? (f.severity as AiRiskReviewSummary['risk'])
          : 'medium',
      detail: typeof f.detail === 'string' ? f.detail : '',
      recommendation: typeof f.recommendation === 'string' ? f.recommendation : '',
    }));
  return {
    risk: risk as AiRiskReviewSummary['risk'],
    summary: typeof summary.summary === 'string' ? summary.summary : '',
    findings,
    model: typeof summary.model === 'string' ? summary.model : undefined,
    provider: typeof summary.provider === 'string' ? summary.provider : undefined,
    requestedByUserId: typeof summary.requestedByUserId === 'string' ? summary.requestedByUserId : undefined,
    requestedByName: typeof summary.requestedByName === 'string' ? summary.requestedByName : undefined,
  };
}

const DOCUMENT_KIND_KEYS: readonly DocumentKind[] = ['requirements', 'architecture', 'api', 'runbook', 'handover', 'note'];

/** Defensive read of a `document_draft` proposal: unknown shapes fall back to the summary. */
export function asDocumentDraftProposal(proposal: Record<string, unknown>): DocumentDraftProposal | null {
  if (typeof proposal.title !== 'string' || !proposal.title.trim()) return null;
  if (typeof proposal.body !== 'string' || !proposal.body.trim()) return null;
  const kind = DOCUMENT_KIND_KEYS.includes(proposal.kind as DocumentKind) ? (proposal.kind as DocumentKind) : 'note';
  return {
    title: proposal.title,
    kind,
    body: proposal.body,
    deliverableTitle: typeof proposal.deliverableTitle === 'string' ? proposal.deliverableTitle : '',
  };
}

/**
 * True when this evidence row satisfies the Verification Gate for its deliverable.
 * Only a passing AI audit or a manual sign-off does; QA test plans and security risk
 * reviews are advisory and never satisfy the gate.
 */
export function isPassingEvidence(e: Evidence): boolean {
  if (e.kind === 'manual_signoff') return true;
  if (e.kind === 'ai_audit') return e.summary.verdict === 'pass';
  return false;
}

export interface GateState {
  satisfied: boolean;
  evidenceSatisfied: boolean;
  stagesComplete: boolean;
  incompleteStages: Stage[];
  evidence: Evidence | null;
  hasFailingAudit: boolean;
}

/** The Verification Gate, mirrored from the platform's rules (OD-26/OD-27) so the UI explains blockers before a 422. */
export function gateStateFor(deliverable: Deliverable, evidence: Evidence[]): GateState {
  const linked = evidence
    .filter((e) => e.deliverableId === deliverable.id)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
  const passing = linked.find(isPassingEvidence) ?? null;
  const incompleteStages = deliverable.stages.filter((s) => !s.completed);
  const stagesComplete = incompleteStages.length === 0;
  const evidenceSatisfied = passing !== null;
  return {
    satisfied: stagesComplete && evidenceSatisfied,
    evidenceSatisfied,
    stagesComplete,
    incompleteStages,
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

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function allocationTarget(p: Record<string, unknown>): string {
  if (p.scope === 'member') return str(p.userName) || 'A member';
  if (p.scope === 'agent') return str(p.agentName) || str(p.agentSlug) || 'An agent';
  return 'Whole yard';
}

export function describeEvent(e: LogbookEvent): EventDescription {
  const p = e.payload ?? {};
  switch (e.verb) {
    case 'yard.created':
      return { title: 'Yard opened', detail: [str(p.name), str(p.slug)].filter(Boolean).join(' · '), tone: 'neutral' };
    case 'yard.updated': {
      const fields = Array.isArray(p.fields) ? (p.fields as unknown[]).join(', ') : '';
      return {
        title: 'Yard updated',
        detail: [fields ? `Changed ${fields}` : '', p.version ? `v${str(p.version)}` : ''].filter(Boolean).join(' · '),
        tone: 'neutral',
      };
    }
    case 'yard.status_changed': {
      const from = YARD_STATUS_LABEL[p.from as YardStatus] ?? str(p.from);
      const to = YARD_STATUS_LABEL[p.to as YardStatus] ?? str(p.to);
      return {
        title: `Yard moved to ${to.toLowerCase()}`,
        detail: `${from} → ${to}${p.version ? ` · v${str(p.version)}` : ''}`,
        tone: p.to === 'launched' ? 'ok' : 'neutral',
      };
    }
    case 'yard.archived':
      return {
        title: 'Yard archived',
        detail: [str(p.name), 'Read-only, restorable'].filter(Boolean).join(' · '),
        tone: 'warn',
      };
    case 'yard.restored':
      return { title: 'Yard restored', detail: str(p.name), tone: 'ok' };
    case 'deliverable.archived': {
      const removed = typeof p.dependenciesRemoved === 'number' ? p.dependenciesRemoved : 0;
      return {
        title: 'Deliverable archived',
        detail: [
          str(p.title) ? `“${str(p.title)}”` : '',
          removed > 0 ? `${removed} ${removed === 1 ? 'dependency' : 'dependencies'} removed` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'warn',
      };
    }
    case 'deliverable.restored':
      return { title: 'Deliverable restored', detail: str(p.title) ? `“${str(p.title)}”` : '', tone: 'ok' };
    case 'deliverable.owner_changed':
      return p.ownerUserId
        ? {
            title: 'Owner assigned',
            detail: [str(p.deliverableTitle), p.ownerName ? `to ${str(p.ownerName)}` : ''].filter(Boolean).join(' · '),
            tone: 'neutral',
          }
        : { title: 'Owner cleared', detail: str(p.deliverableTitle), tone: 'neutral' };
    case 'deliverable.dependency_added':
      return {
        title: 'Dependency added',
        detail: `${str(p.deliverableTitle)} depends on ${str(p.dependsOnTitle)}`,
        tone: 'neutral',
      };
    case 'deliverable.dependency_removed':
      return {
        title: 'Dependency removed',
        detail: `${str(p.deliverableTitle)} no longer depends on ${str(p.dependsOnTitle)}`,
        tone: 'neutral',
      };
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
    case 'stage.added':
      return {
        title: 'Stage added',
        detail: [str(p.title), str(p.deliverableTitle)].filter(Boolean).join(' · '),
        tone: 'neutral',
      };
    case 'stage.renamed':
      return {
        title: 'Stage renamed',
        detail: `${str(p.from)} → ${str(p.to)}`,
        tone: 'neutral',
      };
    case 'stage.removed':
      return {
        title: 'Stage removed',
        detail: [str(p.title), p.wasCompleted === true ? 'was completed' : ''].filter(Boolean).join(' · '),
        tone: 'neutral',
      };
    case 'stage.reordered': {
      const order = Array.isArray(p.order) ? (p.order as unknown[]).map(String) : [];
      return { title: 'Stages reordered', detail: order.join(' → '), tone: 'neutral' };
    }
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
    case 'agent_run.failed': {
      const code = runErrorLabel(str(p.errorCode) || null);
      return {
        title: code ? `Agent run failed — ${code}` : 'Agent run failed',
        detail: [MODE_LABEL[str(p.mode)] ?? str(p.mode), str(p.error)].filter(Boolean).join(' · '),
        tone: 'danger',
      };
    }
    case 'agent_run.cancelled':
      return {
        title: 'Agent run cancelled',
        detail: [
          MODE_LABEL[str(p.mode)] ?? str(p.mode),
          str(p.agentSlug),
          p.wasRunning === true ? 'stopped while running' : 'cancelled before it started',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'warn',
      };
    case 'repository.connected':
      return {
        title: 'Repository connected',
        detail: [
          str(p.repo),
          str(p.ref) ? `@ ${str(p.ref).slice(0, 7)}` : '',
          p.isPrivate === true ? 'private' : 'public',
          Array.isArray(p.paths) && (p.paths as unknown[]).length > 0 ? (p.paths as unknown[]).join(', ') : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'ok',
      };
    case 'repository.disconnected':
      return {
        title: 'Repository disconnected',
        detail: [str(p.repo), str(p.ref) ? `pinned at ${str(p.ref).slice(0, 7)}` : ''].filter(Boolean).join(' · '),
        tone: 'warn',
      };
    case 'agent.installed':
      return {
        title: 'Agent installed',
        detail: [str(p.agentSlug), p.version ? `v${str(p.version)}` : '', Array.isArray(p.tools) ? (p.tools as unknown[]).join(', ') : '']
          .filter(Boolean)
          .join(' · '),
        tone: 'neutral',
      };
    case 'agent.updated': {
      const from = str(p.previousVersion);
      const to = str(p.version);
      const newTools = Array.isArray(p.tools) ? (p.tools as unknown[]).join(', ') : '';
      return {
        title: 'Agent install updated',
        detail: [
          str(p.agentSlug),
          from && to && from !== to ? `v${from} → v${to}` : to ? `v${to}` : '',
          newTools ? `tools: ${newTools}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'neutral',
      };
    }
    case 'agent.uninstalled':
      return {
        title: 'Agent uninstalled',
        detail: [str(p.agentSlug), p.version ? `v${str(p.version)}` : ''].filter(Boolean).join(' · '),
        tone: 'warn',
      };
    case 'approval.requested':
      return { title: 'Approval requested', detail: str(p.summary), tone: 'warn' };
    case 'approval.approved':
      if (p.kind === 'status_transition') {
        return {
          title: 'Status change approved',
          detail: `Moved ${statusLabel(p.from)} → ${statusLabel(p.to)}`,
          tone: 'ok',
        };
      }
      if (p.kind === 'document_draft') {
        return {
          title: 'Document draft approved',
          detail: [str(p.title) ? `Document created: ${str(p.title)}` : 'Document created'].join(''),
          tone: 'ok',
        };
      }
      return { title: 'Approval granted', detail: 'Draft applied to the yard', tone: 'ok' };
    case 'approval.rejected':
      return { title: 'Approval rejected', detail: str(p.note) ? `Note: ${str(p.note)}` : 'No note left', tone: 'warn' };
    case 'approval.assigned':
      if (!p.assigneeId) {
        return {
          title: 'Approval returned to the pool',
          detail: 'Any eligible decider can decide it again',
          tone: 'neutral',
        };
      }
      return {
        title: 'Approval assigned',
        detail: p.previousAssigneeId ? 'Reassigned to another decider' : 'Assigned to one decider',
        tone: 'neutral',
      };
    case 'evidence.recorded': {
      if (p.kind === 'ai_test_plan') {
        const cases = typeof p.cases === 'number' ? p.cases : null;
        return {
          title: 'QA test plan recorded',
          detail: cases !== null ? `${cases} ${cases === 1 ? 'case' : 'cases'} · advisory evidence` : 'advisory evidence',
          tone: 'neutral',
        };
      }
      if (p.kind === 'ai_risk_review') {
        const findings = typeof p.findings === 'number' ? p.findings : null;
        const risk = str(p.risk);
        return {
          title: 'Security risk review recorded',
          detail: [risk ? `Risk: ${risk}` : '', findings !== null ? `${findings} ${findings === 1 ? 'finding' : 'findings'}` : '', 'advisory evidence']
            .filter(Boolean)
            .join(' · '),
          tone: risk === 'high' || risk === 'critical' ? 'warn' : 'neutral',
        };
      }
      return {
        title: 'Audit evidence recorded',
        detail: [str(p.verdict) === 'pass' ? 'Verdict: pass' : 'Verdict: needs work'].join(''),
        tone: str(p.verdict) === 'pass' ? 'ok' : 'warn',
      };
    }
    case 'evidence.manual_signoff': {
      const signer = [str(p.signedOffByName), str(p.signedOffByRole)].filter(Boolean).join(' · ');
      return {
        title: 'Manual sign-off recorded',
        detail: [str(p.deliverableTitle), signer, str(p.note)].filter(Boolean).join(' · '),
        tone: 'ok',
      };
    }
    case 'evidence.github_checked':
      return {
        title: 'GitHub repository checked',
        detail: [str(p.repo), p.status ? githubStatusLabel(str(p.status)) : ''].filter(Boolean).join(' · '),
        tone: p.ok === true ? 'ok' : 'warn',
      };
    case 'organization.created':
      return { title: 'Organization created', detail: str(p.name), tone: 'neutral' };
    case 'organization.member_added':
      return { title: 'Member added', detail: str(p.role), tone: 'neutral' };
    case 'organization.member_role_changed':
      return { title: 'Member role changed', detail: `${str(p.from)} → ${str(p.to)}`, tone: 'neutral' };
    case 'thread.created':
      return {
        title: 'Thread opened',
        detail: [
          str(p.title) ? `“${str(p.title)}”` : '',
          str(p.deliverableTitle) ? `on ${str(p.deliverableTitle)}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'neutral',
      };
    case 'thread.comment_added':
      return { title: 'Thread reply', detail: str(p.title) ? `“${str(p.title)}”` : '', tone: 'neutral' };
    case 'thread.resolved':
      return { title: 'Thread resolved', detail: str(p.title) ? `“${str(p.title)}”` : '', tone: 'ok' };
    case 'thread.reopened':
      return { title: 'Thread reopened', detail: str(p.title) ? `“${str(p.title)}”` : '', tone: 'warn' };
    case 'document.created':
      return {
        title: 'Document created',
        detail: [
          str(p.title) ? `“${str(p.title)}”` : '',
          DOCUMENT_KIND_LABEL[p.kind as DocumentKind] ?? str(p.kind),
          p.version ? `v${str(p.version)}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'neutral',
      };
    case 'document.updated': {
      const fields = Array.isArray(p.fields) ? (p.fields as unknown[]).join(', ') : '';
      return {
        title: 'Document updated',
        detail: [
          str(p.title) ? `“${str(p.title)}”` : '',
          p.version ? `v${str(p.version)}` : '',
          fields ? `Changed ${fields}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'neutral',
      };
    }
    case 'decision.recorded':
      return {
        title: 'Decision recorded',
        detail: [
          str(p.title) ? `“${str(p.title)}”` : '',
          str(p.deliverableTitle),
          str(p.sourceThreadTitle) ? `from thread “${str(p.sourceThreadTitle)}”` : '',
          str(p.supersedesTitle) ? `supersedes “${str(p.supersedesTitle)}”` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'neutral',
      };
    case 'decision.superseded':
      return {
        title: 'Decision superseded',
        detail: [
          str(p.title) ? `“${str(p.title)}”` : '',
          str(p.supersededByTitle) ? `by “${str(p.supersededByTitle)}”` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'warn',
      };
    case 'review.requested':
      return {
        title: 'Review requested',
        detail: [
          str(p.title) ? `“${str(p.title)}”` : '',
          str(p.deliverableTitle) ? `on ${str(p.deliverableTitle)}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'warn',
      };
    case 'review.comment_added':
      return { title: 'Review comment added', detail: str(p.title) ? `“${str(p.title)}”` : '', tone: 'neutral' };
    case 'review.approved':
      return {
        title: 'Review approved',
        detail: [str(p.title) ? `“${str(p.title)}”` : '', str(p.note) ? `Note: ${str(p.note)}` : '']
          .filter(Boolean)
          .join(' · '),
        tone: 'ok',
      };
    case 'review.changes_requested':
      return {
        title: 'Changes requested',
        detail: [str(p.title) ? `“${str(p.title)}”` : '', str(p.note) ? `Note: ${str(p.note)}` : '']
          .filter(Boolean)
          .join(' · '),
        tone: 'warn',
      };
    case 'handover.generated': {
      const deliverables = typeof p.deliverables === 'number' ? p.deliverables : null;
      const links = typeof p.evidenceLinks === 'number' ? p.evidenceLinks : null;
      return {
        title: 'Handover generated',
        detail: [
          p.hasNote ? 'with a note' : 'snapshot only',
          deliverables !== null ? `${deliverables} ${deliverables === 1 ? 'deliverable' : 'deliverables'}` : '',
          links !== null ? `${links} ${links === 1 ? 'evidence link' : 'evidence links'}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'ok',
      };
    }
    case 'allocation.budget_set': {
      const limit = num(p.limitTokens);
      const previous = num(p.previousLimitTokens);
      return {
        title: 'Allocation set',
        detail: [
          allocationTarget(p),
          limit !== null ? `${formatTokens(limit)} tokens/month` : '',
          previous !== null ? `was ${formatTokens(previous)}` : 'first limit',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'neutral',
      };
    }
    case 'allocation.budget_removed': {
      const previous = num(p.previousLimitTokens);
      return {
        title: 'Allocation removed',
        detail: [allocationTarget(p), previous !== null ? `was ${formatTokens(previous)} tokens/month` : '']
          .filter(Boolean)
          .join(' · '),
        tone: 'warn',
      };
    }
    case 'allocation.requested': {
      const requested = num(p.requestedTokens);
      return {
        title: 'Capacity requested',
        detail: [
          allocationTarget(p),
          requested !== null ? `${formatTokens(requested)} tokens/month` : '',
          str(p.reason) ? `“${truncate(str(p.reason), 80)}”` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'warn',
      };
    }
    case 'allocation.request_approved': {
      const limit = num(p.limitTokens);
      const previous = num(p.previousLimitTokens);
      return {
        title: 'Capacity approved',
        detail: [
          allocationTarget(p),
          limit !== null ? `now ${formatTokens(limit)} tokens/month` : '',
          previous !== null ? `was ${formatTokens(previous)}` : 'new budget',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'ok',
      };
    }
    case 'allocation.request_rejected': {
      const requested = num(p.requestedTokens);
      return {
        title: 'Capacity request declined',
        detail: [
          allocationTarget(p),
          requested !== null ? `asked for ${formatTokens(requested)} tokens/month` : '',
          str(p.note) ? `Note: ${str(p.note)}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'warn',
      };
    }
    default:
      return { title: e.verb, detail: e.subjectType, tone: 'neutral' };
  }
}

/**
 * `describeEvent` for the organization Logbook: membership events store only
 * the subject's user id, so the member's name is resolved when the org's
 * member list is available.
 */
export function describeOrgEvent(e: LogbookEvent, members: Member[]): EventDescription {
  const d = describeEvent(e);
  if (e.verb === 'organization.member_added' || e.verb === 'organization.member_role_changed') {
    const subject = e.subjectId ? members.find((m) => m.userId === e.subjectId) : undefined;
    if (subject) return { ...d, detail: subject.name + (d.detail ? ` · ${d.detail}` : '') };
  }
  return d;
}

// ---------------------------------------------------------------------------
// Notifications (M2.4 — OD-38)
// ---------------------------------------------------------------------------

export const NOTIFICATION_KIND_LABEL: Record<NotificationType, string> = {
  'review.requested': 'Review requested',
  'review.approved': 'Approved',
  'review.changes_requested': 'Changes requested',
  'review.comment_added': 'Review comment',
  'thread.comment_added': 'Thread reply',
  'thread.resolved': 'Thread resolved',
  'allocation.requested': 'Capacity request',
  'allocation.approved': 'Capacity approved',
  'allocation.rejected': 'Capacity declined',
};

export const NOTIFICATION_KIND_TONE: Record<NotificationType, Tone> = {
  'review.requested': 'warn',
  'review.approved': 'ok',
  'review.changes_requested': 'warn',
  'review.comment_added': 'neutral',
  'thread.comment_added': 'neutral',
  'thread.resolved': 'ok',
  'allocation.requested': 'warn',
  'allocation.approved': 'ok',
  'allocation.rejected': 'warn',
};

export interface NotificationDescription {
  title: string;
  detail: string;
  tone: Tone;
}

/**
 * Human copy for one inbox row. The server stores only the subject title; the
 * actor and yard names come from the row's joins, so a removed member or yard
 * degrades to neutral wording rather than leaking anything.
 */
export function describeNotification(n: NotificationItem): NotificationDescription {
  const actor = n.actorName?.trim() || 'Someone';
  const where = n.yardName?.trim() ? ` in ${n.yardName.trim()}` : '';
  const subject = n.title ? `“${n.title}”` : 'an item';
  switch (n.type) {
    case 'review.requested':
      return {
        title: `${actor} requested a review`,
        detail: `${subject}${where} is waiting for a decider.`,
        tone: 'warn',
      };
    case 'review.approved':
      return { title: `${actor} approved your review`, detail: `${subject}${where} was approved.`, tone: 'ok' };
    case 'review.changes_requested':
      return {
        title: `${actor} requested changes`,
        detail: `${subject}${where} needs another pass before it can be decided.`,
        tone: 'warn',
      };
    case 'review.comment_added':
      return {
        title: `${actor} commented on your review`,
        detail: `${subject}${where} has a new comment.`,
        tone: 'neutral',
      };
    case 'thread.comment_added':
      return {
        title: `${actor} replied to your thread`,
        detail: `${subject}${where} has a new reply.`,
        tone: 'neutral',
      };
    case 'thread.resolved':
      return { title: `${actor} resolved your thread`, detail: `${subject}${where} is resolved.`, tone: 'ok' };
    case 'allocation.requested':
      return {
        title: `${actor} requested more allocation capacity`,
        detail: `${subject}${where} is waiting for a supervisor to decide.`,
        tone: 'warn',
      };
    case 'allocation.approved':
      return {
        title: `${actor} approved your allocation request`,
        detail: `${subject}${where} is approved.`,
        tone: 'ok',
      };
    case 'allocation.rejected':
      return {
        title: `${actor} declined your allocation request`,
        detail: `${subject}${where} was not approved.`,
        tone: 'warn',
      };
    default:
      return { title: 'Notification', detail: subject, tone: 'neutral' };
  }
}

/** Where clicking a notification leads — the Yard tab that shows its subject. */
export function notificationTarget(n: Pick<NotificationItem, 'yardId' | 'subjectType'>): string | null {
  if (!n.yardId) return null;
  const tab = n.subjectType === 'review' ? 'reviews' : n.subjectType === 'thread' ? 'threads' : 'allocation';
  return `/app/yards/${n.yardId}?tab=${tab}`;
}


// ---------------------------------------------------------------------------
// Context and data (M3.3, OD-44)
// ---------------------------------------------------------------------------

export const CONTEXT_SOURCE_LABEL: Record<string, string> = {
  yard: 'Yard',
  deliverables: 'Deliverables',
  deliverable: 'Deliverable',
  evidence: 'Evidence',
  repository: 'Repository',
};

export const AGENT_TOOL_LABEL: Record<string, string> = {
  'read:yard': 'Read the Yard brief',
  'read:deliverables': 'Read active deliverables',
  'read:deliverable': 'Read the subject deliverable',
  'read:evidence': 'Read deliverable evidence verdicts',
  'read:repository': 'Read the connected repository snapshot',
};

export const REDACTION_RULE_LABEL: Record<string, string> = {
  private_key: 'Private keys',
  bearer_token: 'Bearer tokens',
  secret_assignment: 'Secret assignments',
  api_token: 'API tokens',
  email: 'Email addresses',
};

/** M3.4: the agent and the installed version a run was queued under, e.g. `deliverable-auditor v1.0.0`. */
export function describeRunAgent(run: { agentSlug: string; agentVersion: string | null }): string {
  return run.agentVersion ? `${run.agentSlug} v${run.agentVersion}` : run.agentSlug;
}

/** M3.5: one-line verdict summary of an evaluation; null when the run produced no verdict. */
export function describeEvaluationVerdict(e: {
  verdict: 'pass' | 'needs-work' | null;
  gaps: number | null;
  previousVerdict: 'pass' | 'needs-work' | null;
}): string | null {
  if (!e.verdict) return null;
  const gaps = e.verdict === 'needs-work' && e.gaps !== null ? ` · ${e.gaps} gap${e.gaps === 1 ? '' : 's'}` : '';
  const prev = e.previousVerdict ? ` · previous ${e.previousVerdict}` : '';
  return `${e.verdict}${gaps}${prev}`;
}

/** One-line summary of a run's context record: sources with versions, size and redactions. */
export function describeContextManifest(m: ContextManifest): string {
  const sources = m.sources.map((s) => {
    const label = CONTEXT_SOURCE_LABEL[s.kind] ?? s.kind;
    const single = s.kind === 'yard' || s.kind === 'deliverable';
    const version =
      single && s.refs.length === 1 && typeof s.refs[0]!.version === 'number'
        ? ` v${s.refs[0]!.version}`
        : s.kind === 'repository' && s.refs.length === 1
          ? ` @${String(s.refs[0]!.version).slice(0, 7)}`
          : '';
    const rows = s.kind === 'deliverables' || s.kind === 'evidence' || s.kind === 'repository' ? ` ×${s.rows}` : '';
    return `${label}${version}${rows}${s.truncated ? ' (truncated)' : ''}`;
  });
  const redactions =
    m.redactions.length === 0
      ? 'no redactions'
      : m.redactions.map((r) => `${REDACTION_RULE_LABEL[r.kind] ?? r.kind} ×${r.count}`).join(', ');
  return `${sources.join(' · ')} · ${m.contextBytes} B · ${redactions}`;
}
