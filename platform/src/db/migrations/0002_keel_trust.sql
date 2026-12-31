-- M2.1a: Keel trust rules support index for the verification gate lookup.
-- Existing incomplete-contract deliverables remain readable so the console can
-- flag them visibly; completeness is enforced at creation, draft approval,
-- contract updates, and transitions past `scoped`.

CREATE INDEX IF NOT EXISTS evidence_deliverable_gate_idx
  ON evidence (deliverable_id, kind)
  WHERE deliverable_id IS NOT NULL;
