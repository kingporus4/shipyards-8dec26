-- M2.1b — Yard lifecycle & editing scope, archive, per-Deliverable ownership and dependencies
-- (OD-29, OD-30, OD-31, OD-7, OD-8).

-- OD-30: Yards and Deliverables are archived, never hard-deleted. `archived_at` is orthogonal to
-- `deliverables.status`: it removes an object from momentum, lists and the gate without rewriting history.
ALTER TABLE yards ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE deliverables ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- OD-7: a per-Deliverable owner is a responsibility label pointing at a member of the Yard's organization.
ALTER TABLE deliverables
  ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES users(id) ON DELETE SET NULL;

-- OD-31: active deliverables are paged by (yard_id, position); archived ones are listed by yard.
CREATE INDEX IF NOT EXISTS deliverables_yard_active_idx
  ON deliverables (yard_id, position, created_at) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS deliverables_yard_archived_idx
  ON deliverables (yard_id, archived_at DESC) WHERE archived_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS deliverables_owner_idx
  ON deliverables (owner_user_id) WHERE owner_user_id IS NOT NULL;

-- OD-8: "deliverable_id depends on depends_on_id" — same yard, no self-edge, no cycles (enforced in Keel).
CREATE TABLE IF NOT EXISTS deliverable_dependencies (
  deliverable_id uuid NOT NULL REFERENCES deliverables(id) ON DELETE CASCADE,
  depends_on_id uuid NOT NULL REFERENCES deliverables(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deliverable_id, depends_on_id),
  CONSTRAINT deliverable_dependencies_no_self CHECK (deliverable_id <> depends_on_id)
);
CREATE INDEX IF NOT EXISTS deliverable_dependencies_blocker_idx
  ON deliverable_dependencies (depends_on_id);
