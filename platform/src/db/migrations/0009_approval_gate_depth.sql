-- 0009_approval_gate_depth.sql — M3.2 Approval gate depth (OD-42, OD-47)
-- A third task class proposes a Deliverable's next lifecycle status (always
-- gated by a status_transition approval), and an approval can be assigned to
-- one eligible decider. An approval in the pool has assigned_to/by/at null.

ALTER TABLE agent_runs DROP CONSTRAINT agent_runs_mode_check;
ALTER TABLE agent_runs
  ADD CONSTRAINT agent_runs_mode_check
  CHECK (mode IN ('draft-deliverable', 'audit-deliverable', 'transition-deliverable'));

INSERT INTO agents (slug, name, kind, capabilities, default_mode) VALUES
  ('transition-planner', 'Transition Planner', 'builder',
   ARRAY['status-transition', 'lifecycle-proposal'], 'transition-deliverable')
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE approvals
  ADD COLUMN assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN assigned_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN assigned_at timestamptz;

CREATE INDEX approvals_assigned_idx ON approvals (assigned_to) WHERE assigned_to IS NOT NULL;
