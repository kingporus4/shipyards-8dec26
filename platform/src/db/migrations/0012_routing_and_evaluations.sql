-- 0012_routing_and_evaluations.sql — M3.5 Routing and evaluation (OD-45, OD-46)
--
-- OD-45 (builder default): the platform keeps an approved-provider catalog and a
-- per-task-class route order; runs keep recording the provider and model that
-- actually answered. Routing itself is configuration (AI_ROUTING), not a table.
--
-- OD-46 (builder default): one evaluation row per finished agent run (succeeded,
-- failed or cancelled), owned by the organization and the Yard. Evaluation is
-- the platform's own record of the outcome (evaluator `rules-v1`): run outcome,
-- error code, audit verdict and gaps when an audit produced one, whether an
-- audit verdict regressed against the previous audit of the same deliverable,
-- and the review outcome when the run produced an approval.

CREATE TABLE agent_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  run_id uuid NOT NULL UNIQUE REFERENCES agent_runs(id) ON DELETE CASCADE,
  deliverable_id uuid REFERENCES deliverables(id) ON DELETE SET NULL,
  agent_slug text NOT NULL,
  agent_version text,
  mode text NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  evaluator text NOT NULL,
  outcome text NOT NULL,
  error_code text,
  verdict text,
  gaps integer,
  previous_verdict text,
  regression boolean NOT NULL DEFAULT false,
  regression_reason text,
  approval_id uuid REFERENCES approvals(id) ON DELETE SET NULL,
  review_outcome text,
  tokens_in integer,
  tokens_out integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_evaluations_outcome_check CHECK (outcome IN ('succeeded', 'failed', 'cancelled')),
  CONSTRAINT agent_evaluations_verdict_check CHECK (verdict IS NULL OR verdict IN ('pass', 'needs-work')),
  CONSTRAINT agent_evaluations_previous_verdict_check CHECK (previous_verdict IS NULL OR previous_verdict IN ('pass', 'needs-work')),
  CONSTRAINT agent_evaluations_review_outcome_check CHECK (review_outcome IS NULL OR review_outcome IN ('pending', 'applied', 'rejected'))
);

CREATE INDEX agent_evaluations_org_created_idx ON agent_evaluations (org_id, created_at DESC);
CREATE INDEX agent_evaluations_yard_created_idx ON agent_evaluations (yard_id, created_at DESC);
CREATE INDEX agent_evaluations_deliverable_idx ON agent_evaluations (deliverable_id, created_at DESC) WHERE verdict IS NOT NULL;
CREATE INDEX agent_evaluations_regression_idx ON agent_evaluations (org_id) WHERE regression;
