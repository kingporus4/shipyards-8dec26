-- ShipYards Platform · Migration 0001 · Core spine
-- Helm (identity/access) → Keel (Yard core) → Foundry (agents/approvals) → Evidence → Logbook

-- =====================================================================
-- Helm
-- =====================================================================

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'supervisor', 'builder', 'reviewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);

CREATE INDEX memberships_user_idx ON memberships (user_id);

-- =====================================================================
-- Keel
-- =====================================================================

CREATE TABLE yards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  slug text NOT NULL,
  name text NOT NULL,
  product_brief text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'in_dry_dock'
    CHECK (status IN ('in_dry_dock', 'launched', 'refitting')),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, slug)
);

CREATE INDEX yards_org_idx ON yards (org_id, created_at DESC);

CREATE TABLE deliverables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  title text NOT NULL,
  contract_domain_constraint text NOT NULL DEFAULT '',
  contract_architectural_boundary text NOT NULL DEFAULT '',
  contract_definition_of_done text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'scoped'
    CHECK (status IN ('scoped', 'executing', 'checks_passing', 'verified')),
  position integer NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 1,
  source_run_id uuid,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX deliverables_yard_idx ON deliverables (yard_id, position, created_at);

CREATE TABLE stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deliverable_id uuid NOT NULL REFERENCES deliverables(id) ON DELETE CASCADE,
  title text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  UNIQUE (deliverable_id, position)
);

-- =====================================================================
-- Foundry
-- =====================================================================

CREATE TABLE agents (
  slug text PRIMARY KEY,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('founder', 'builder', 'reviewer')),
  capabilities text[] NOT NULL DEFAULT '{}',
  default_mode text NOT NULL,
  enabled boolean NOT NULL DEFAULT true
);

INSERT INTO agents (slug, name, kind, capabilities, default_mode) VALUES
  ('spec-writer', 'Spec Writer', 'founder',
   ARRAY['deliverable-drafting', 'acceptance-criteria'], 'draft-deliverable'),
  ('solution-architect', 'Solution Architect', 'builder',
   ARRAY['deliverable-drafting', 'architectural-boundaries'], 'draft-deliverable'),
  ('deliverable-auditor', 'Deliverable Auditor', 'reviewer',
   ARRAY['deliverable-audit', 'evidence-check'], 'audit-deliverable')
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  deliverable_id uuid REFERENCES deliverables(id) ON DELETE SET NULL,
  agent_slug text NOT NULL REFERENCES agents(slug),
  mode text NOT NULL CHECK (mode IN ('draft-deliverable', 'audit-deliverable')),
  provider text NOT NULL,
  model text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  output jsonb,
  error text,
  tokens_in integer,
  tokens_out integer,
  requested_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);

CREATE INDEX agent_runs_yard_idx ON agent_runs (yard_id, created_at DESC);

ALTER TABLE deliverables
  ADD CONSTRAINT deliverables_source_run_fk
  FOREIGN KEY (source_run_id) REFERENCES agent_runs(id) ON DELETE SET NULL;

CREATE TABLE approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  agent_run_id uuid REFERENCES agent_runs(id) ON DELETE SET NULL,
  deliverable_id uuid REFERENCES deliverables(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('deliverable_draft', 'status_transition')),
  summary text NOT NULL,
  proposal jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'applied')),
  requested_by uuid NOT NULL REFERENCES users(id),
  decided_by uuid REFERENCES users(id),
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX approvals_yard_idx ON approvals (yard_id, created_at DESC);
CREATE INDEX approvals_pending_idx ON approvals (status) WHERE status = 'pending';

-- =====================================================================
-- Evidence
-- =====================================================================

CREATE TABLE evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  deliverable_id uuid REFERENCES deliverables(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('github_repo', 'ai_audit', 'manual_signoff')),
  source text NOT NULL,
  external_ref text NOT NULL,
  url text,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  observed_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES users(id)
);

CREATE INDEX evidence_yard_idx ON evidence (yard_id, observed_at DESC);
CREATE INDEX evidence_deliverable_idx ON evidence (deliverable_id) WHERE deliverable_id IS NOT NULL;

-- =====================================================================
-- Logbook (append-only)
-- =====================================================================

CREATE TABLE events (
  id bigserial PRIMARY KEY,
  org_id uuid NOT NULL,
  yard_id uuid,
  actor_user_id uuid,
  actor_agent_slug text,
  verb text NOT NULL,
  subject_type text NOT NULL,
  subject_id uuid,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX events_yard_idx ON events (yard_id, id DESC);
CREATE INDEX events_org_idx ON events (org_id, id DESC);

CREATE FUNCTION events_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'events is append-only' USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER events_no_mutate BEFORE UPDATE OR DELETE ON events
  FOR EACH ROW EXECUTE FUNCTION events_append_only();

-- =====================================================================
-- Platform
-- =====================================================================

CREATE TABLE idempotency_keys (
  user_id uuid NOT NULL,
  key text NOT NULL,
  method text NOT NULL,
  path text NOT NULL,
  request_hash text NOT NULL,
  status_code integer NOT NULL DEFAULT 0,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
