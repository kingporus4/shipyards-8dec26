-- 0013_next_agent_roles.sql — M3.6 Next agent roles (OD-5)
--
-- OD-5 (builder default): three specialist roles ship next, each bounded by the
-- data the platform actually has (Yard brief, Deliverable contract and stages,
-- evidence) and installed by default in every Yard:
--   qa-engineer            → mode qa-test-plan          (autonomous)  → ai_test_plan evidence
--   security-reviewer      → mode security-risk-review  (autonomous)  → ai_risk_review evidence
--   documentation-engineer → mode documentation-draft   (approval)    → document_draft approval
-- The two review kinds are advisory evidence: Keel's verification gate still
-- accepts only `ai_audit` (verdict pass) or `manual_signoff`.
-- A `document_draft` approval creates a Document (through Wardroom) when applied;
-- `approvals.document_id` records which Document it created.

ALTER TABLE agent_runs DROP CONSTRAINT agent_runs_mode_check;
ALTER TABLE agent_runs
  ADD CONSTRAINT agent_runs_mode_check
  CHECK (mode IN (
    'draft-deliverable', 'audit-deliverable', 'transition-deliverable',
    'qa-test-plan', 'security-risk-review', 'documentation-draft'
  ));

ALTER TABLE approvals DROP CONSTRAINT approvals_kind_check;
ALTER TABLE approvals
  ADD CONSTRAINT approvals_kind_check
  CHECK (kind IN ('deliverable_draft', 'status_transition', 'document_draft'));
ALTER TABLE approvals ADD COLUMN document_id uuid REFERENCES documents(id) ON DELETE SET NULL;

ALTER TABLE evidence DROP CONSTRAINT evidence_kind_check;
ALTER TABLE evidence
  ADD CONSTRAINT evidence_kind_check
  CHECK (kind IN ('github_repo', 'ai_audit', 'manual_signoff', 'ai_test_plan', 'ai_risk_review'));

INSERT INTO agents (slug, name, kind, capabilities, default_mode, version, tools, source, review_status) VALUES
  ('qa-engineer', 'QA Engineer', 'builder',
   ARRAY['test-plan', 'qa-review'], 'qa-test-plan', '1.0.0',
   ARRAY['read:yard', 'read:deliverable', 'read:evidence'], 'builtin', 'approved'),
  ('security-reviewer', 'Security Reviewer', 'reviewer',
   ARRAY['security-review', 'risk-triage'], 'security-risk-review', '1.0.0',
   ARRAY['read:yard', 'read:deliverable', 'read:evidence'], 'builtin', 'approved'),
  ('documentation-engineer', 'Documentation Engineer', 'builder',
   ARRAY['documentation-draft', 'runbook'], 'documentation-draft', '1.0.0',
   ARRAY['read:yard', 'read:deliverable', 'read:evidence'], 'builtin', 'approved')
ON CONFLICT (slug) DO NOTHING;

-- Backfill the three new roles into Yards that exist before this migration (new Yards
-- get every built-in in createYard, recorded by `yard.created`). Only the new slugs:
-- re-running the built-in rule would reinstall agents a Yard deliberately uninstalled.
INSERT INTO agent_installs (yard_id, agent_slug, version, tools, installed_by, installed_at)
SELECT y.id, a.slug, a.version, a.tools, y.created_by, y.created_at
FROM yards y
CROSS JOIN agents a
WHERE a.slug IN ('qa-engineer', 'security-reviewer', 'documentation-engineer')
  AND a.source = 'builtin' AND a.review_status = 'approved' AND a.enabled
ON CONFLICT (yard_id, agent_slug) DO NOTHING;
