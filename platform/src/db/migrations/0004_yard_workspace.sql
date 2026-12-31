-- M2.3 — Yard workspace: threads, documents, decisions, reviews (OD-32, OD-33, OD-34, OD-35).
-- Every object belongs to exactly one Yard (INV-YARD-1). Comments and document versions are
-- append-only at the database level (INV-YARD-7): they are never edited or deleted.

CREATE FUNCTION append_only_guard() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

-- ----- Threads (OD-32) -------------------------------------------------------

CREATE TABLE threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL UNIQUE,
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  deliverable_id uuid REFERENCES deliverables(id) ON DELETE SET NULL,
  title text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users(id)
);

CREATE INDEX threads_yard_idx ON threads (yard_id, seq DESC);
CREATE INDEX threads_deliverable_idx ON threads (deliverable_id) WHERE deliverable_id IS NOT NULL;

CREATE TABLE thread_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL UNIQUE,
  thread_id uuid NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES users(id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX thread_comments_thread_idx ON thread_comments (thread_id, seq);

CREATE TRIGGER thread_comments_no_mutate BEFORE UPDATE OR DELETE ON thread_comments
  FOR EACH ROW EXECUTE FUNCTION append_only_guard();

-- ----- Documents (OD-33) -----------------------------------------------------

CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL UNIQUE,
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('requirements', 'architecture', 'api', 'runbook', 'handover', 'note')),
  body text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  updated_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX documents_yard_idx ON documents (yard_id, updated_at DESC, seq DESC);

CREATE TABLE document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version integer NOT NULL,
  title text NOT NULL,
  kind text NOT NULL,
  body text NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, version)
);

CREATE TRIGGER document_versions_no_mutate BEFORE UPDATE OR DELETE ON document_versions
  FOR EACH ROW EXECUTE FUNCTION append_only_guard();

-- ----- Decisions (OD-34) -----------------------------------------------------

CREATE TABLE decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL UNIQUE,
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  deliverable_id uuid REFERENCES deliverables(id) ON DELETE SET NULL,
  thread_id uuid REFERENCES threads(id) ON DELETE SET NULL,
  title text NOT NULL,
  rationale text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'superseded')),
  supersedes_id uuid REFERENCES decisions(id) ON DELETE SET NULL,
  superseded_by_id uuid REFERENCES decisions(id) ON DELETE SET NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX decisions_yard_idx ON decisions (yard_id, seq DESC);
CREATE INDEX decisions_deliverable_idx ON decisions (deliverable_id) WHERE deliverable_id IS NOT NULL;
CREATE INDEX decisions_thread_idx ON decisions (thread_id) WHERE thread_id IS NOT NULL;
CREATE UNIQUE INDEX decisions_supersedes_uq ON decisions (supersedes_id) WHERE supersedes_id IS NOT NULL;

-- ----- Reviews (OD-35) -------------------------------------------------------

CREATE TABLE reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL UNIQUE,
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  deliverable_id uuid REFERENCES deliverables(id) ON DELETE SET NULL,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'approved', 'changes_requested')),
  requested_by uuid NOT NULL REFERENCES users(id),
  decided_by uuid REFERENCES users(id),
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reviews_yard_idx ON reviews (yard_id, seq DESC);
CREATE INDEX reviews_deliverable_idx ON reviews (deliverable_id) WHERE deliverable_id IS NOT NULL;

CREATE TABLE review_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL UNIQUE,
  review_id uuid NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES users(id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX review_comments_review_idx ON review_comments (review_id, seq);

CREATE TRIGGER review_comments_no_mutate BEFORE UPDATE OR DELETE ON review_comments
  FOR EACH ROW EXECUTE FUNCTION append_only_guard();
