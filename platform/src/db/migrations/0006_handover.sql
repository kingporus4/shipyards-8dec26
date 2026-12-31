-- M2.5 — Handover (OD-39; INV-YARD-4).
-- A handover is an immutable snapshot of a Yard's record at the moment it is
-- generated: structured sections built deterministically from persisted rows
-- (never an AI narrative, never parallel state — INV-YARD-2), plus an optional
-- free-text note from the person handing over. It is never edited or deleted;
-- a newer handover is a new snapshot (append-only, like comment and version rows).

CREATE TABLE handovers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL UNIQUE,
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  note text NOT NULL DEFAULT '',
  snapshot jsonb NOT NULL,
  generated_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX handovers_yard_idx ON handovers (yard_id, seq DESC);

CREATE TRIGGER handovers_no_mutate BEFORE UPDATE OR DELETE ON handovers
  FOR EACH ROW EXECUTE FUNCTION append_only_guard();
