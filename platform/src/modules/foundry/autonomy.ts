import { AGENT_MODES, type AgentMode } from './provider.ts';

/** The two autonomy levels a task class can have (OD-42). */
export type AutonomyLevel = 'autonomous' | 'approval_required';

export type ApprovalKind = 'deliverable_draft' | 'status_transition' | 'document_draft';

export interface AutonomyTaskClass {
  /** The task class id — it is also the agent mode that performs the work. */
  mode: AgentMode;
  label: string;
  autonomy: AutonomyLevel;
  /** The approval kind a gated task class always produces; null for autonomous classes. */
  approvalKind: ApprovalKind | null;
  /** What a succeeded run leaves behind. */
  produces: string;
  rationale: string;
}

/**
 * The autonomy table (OD-42): what an agent may do on its own and what always
 * waits for a human. The run executor reads it — a task class marked
 * `approval_required` cannot succeed without creating its approval.
 */
const AUTONOMY: Record<AgentMode, AutonomyTaskClass> = {
  'draft-deliverable': {
    mode: 'draft-deliverable',
    label: 'Draft a Deliverable',
    autonomy: 'approval_required',
    approvalKind: 'deliverable_draft',
    produces: 'approval:deliverable_draft',
    rationale: 'A new Deliverable changes the plan of the Yard — the draft waits for a human decision.',
  },
  'audit-deliverable': {
    mode: 'audit-deliverable',
    label: 'Audit a Deliverable',
    autonomy: 'autonomous',
    approvalKind: null,
    produces: 'evidence:ai_audit',
    rationale:
      'An audit only records ai_audit evidence; it changes no Deliverable, and verifying still needs a human with passing evidence.',
  },
  'transition-deliverable': {
    mode: 'transition-deliverable',
    label: 'Propose a status transition',
    autonomy: 'approval_required',
    approvalKind: 'status_transition',
    produces: 'approval:status_transition',
    rationale: 'Moving a Deliverable along its lifecycle changes state — the proposal waits for a human decision.',
  },
  'qa-test-plan': {
    mode: 'qa-test-plan',
    label: 'Write a QA test plan',
    autonomy: 'autonomous',
    approvalKind: null,
    produces: 'evidence:ai_test_plan',
    rationale:
      'A test plan only records advisory ai_test_plan evidence; it changes no Deliverable and never satisfies the verification gate.',
  },
  'security-risk-review': {
    mode: 'security-risk-review',
    label: 'Review security risk',
    autonomy: 'autonomous',
    approvalKind: null,
    produces: 'evidence:ai_risk_review',
    rationale:
      'A risk review only records advisory ai_risk_review evidence; it changes no Deliverable and never satisfies the verification gate.',
  },
  'documentation-draft': {
    mode: 'documentation-draft',
    label: 'Draft a document',
    autonomy: 'approval_required',
    approvalKind: 'document_draft',
    produces: 'approval:document_draft',
    rationale: 'A new Document lands in the Yard workspace — the draft waits for a human decision.',
  },
};

export const AUTONOMY_TABLE: readonly AutonomyTaskClass[] = AGENT_MODES.map((mode) => AUTONOMY[mode]);

export function autonomyFor(mode: AgentMode): AutonomyTaskClass {
  return AUTONOMY[mode];
}
