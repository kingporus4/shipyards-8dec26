-- M2.6 — Allocation (OD-36; AG-3; INV-YARD-5).
-- Resource governance, not a score: a Yard's supervisors set monthly token
-- allocations per Yard, per member and per agent; Foundry refuses a new agent
-- run when the applicable allocation is used up; anyone may ask for more and a
-- supervisor decides. Usage is derived from succeeded agent_runs rows — the
-- only persisted usage record — and never copied into a second table.

CREATE TABLE allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL UNIQUE,
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('yard', 'member', 'agent')),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  agent_slug text REFERENCES agents(slug),
  limit_tokens integer NOT NULL CHECK (limit_tokens >= 0),
  set_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (scope = 'yard' AND user_id IS NULL AND agent_slug IS NULL)
    OR (scope = 'member' AND user_id IS NOT NULL AND agent_slug IS NULL)
    OR (scope = 'agent' AND user_id IS NULL AND agent_slug IS NOT NULL)
  )
);

CREATE UNIQUE INDEX allocations_yard_uq ON allocations (yard_id) WHERE scope = 'yard';
CREATE UNIQUE INDEX allocations_member_uq ON allocations (yard_id, user_id) WHERE scope = 'member';
CREATE UNIQUE INDEX allocations_agent_uq ON allocations (yard_id, agent_slug) WHERE scope = 'agent';
CREATE INDEX allocations_yard_idx ON allocations (yard_id, scope);

CREATE TABLE allocation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL UNIQUE,
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('yard', 'member', 'agent')),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  agent_slug text REFERENCES agents(slug),
  requested_tokens integer NOT NULL CHECK (requested_tokens >= 1),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_by uuid NOT NULL REFERENCES users(id),
  decided_by uuid REFERENCES users(id),
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (scope = 'yard' AND user_id IS NULL AND agent_slug IS NULL)
    OR (scope = 'member' AND user_id IS NOT NULL AND agent_slug IS NULL)
    OR (scope = 'agent' AND user_id IS NULL AND agent_slug IS NOT NULL)
  )
);

-- One pending request per scope target at a time.
CREATE UNIQUE INDEX allocation_requests_pending_uq
  ON allocation_requests (yard_id, scope, coalesce(user_id::text, ''), coalesce(agent_slug, ''))
  WHERE status = 'pending';
CREATE INDEX allocation_requests_yard_idx ON allocation_requests (yard_id, seq DESC);
CREATE INDEX allocation_requests_status_idx ON allocation_requests (yard_id, status, seq DESC);

-- Usage guard index: monthly token sums per Yard for the Foundry admission check.
CREATE INDEX agent_runs_usage_idx ON agent_runs (yard_id, created_at)
  INCLUDE (tokens_in, tokens_out, requested_by, agent_slug) WHERE status = 'succeeded';

-- Notifications gain the allocation kinds (OD-38): a capacity request asks a
-- supervisor to decide; the decision reports back to the requester.
ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'review.requested',
  'review.approved',
  'review.changes_requested',
  'review.comment_added',
  'thread.comment_added',
  'thread.resolved',
  'allocation.requested',
  'allocation.approved',
  'allocation.rejected'
));
ALTER TABLE notifications DROP CONSTRAINT notifications_subject_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_subject_type_check
  CHECK (subject_type IN ('review', 'thread', 'allocation_request'));
