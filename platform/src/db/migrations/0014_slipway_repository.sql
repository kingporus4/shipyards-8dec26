-- 0014_slipway_repository.sql — M4.1 Repository connection and read context (OD-49, OD-50, OD-56, OD-58)
--
-- OD-49 (builder default): GitHub is the first (and only) source-control provider;
-- OD-50: a Yard connects a repository by slug through an admin+ action, using the
-- server's optional GITHUB_TOKEN for private repositories (no per-user OAuth, no App);
-- OD-58: a private repository is connectable only when the server token can see it,
-- and is read with that token only;
-- OD-56: the connection carries a snapshot of the declared read paths pinned to one
-- commit SHA (`snapshot_ref`); agent runs read that snapshot and record the SHA in
-- `agent_runs.context_manifest`. One active connection per Yard; disconnect keeps
-- the row for history.

CREATE TABLE repository_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'github',
  repo text NOT NULL,
  html_url text NOT NULL,
  default_branch text NOT NULL,
  is_private boolean NOT NULL DEFAULT false,
  paths text[] NOT NULL DEFAULT '{}',
  snapshot_ref text NOT NULL,
  snapshot jsonb NOT NULL,
  snapshot_at timestamptz NOT NULL,
  connected_by uuid REFERENCES users(id) ON DELETE SET NULL,
  connected_at timestamptz NOT NULL DEFAULT now(),
  disconnected_by uuid REFERENCES users(id) ON DELETE SET NULL,
  disconnected_at timestamptz,
  CONSTRAINT repository_connections_provider_check CHECK (provider IN ('github')),
  CONSTRAINT repository_connections_repo_check CHECK (repo ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$')
);

CREATE UNIQUE INDEX repository_connections_active_yard_idx
  ON repository_connections (yard_id) WHERE disconnected_at IS NULL;
CREATE INDEX repository_connections_yard_idx ON repository_connections (yard_id, connected_at DESC);

-- Repository reads are their own granted tool scope (read:repository) for every agent
-- whose task class declares the repository source. Existing registry rows and the
-- installs already pinned to Yards are widened; draft-only agents are untouched.
UPDATE agents SET tools = array_append(tools, 'read:repository')
 WHERE default_mode IN ('audit-deliverable', 'transition-deliverable', 'qa-test-plan', 'security-risk-review', 'documentation-draft')
   AND NOT ('read:repository' = ANY(tools));
UPDATE agent_installs SET tools = array_append(tools, 'read:repository')
 WHERE agent_slug IN (SELECT slug FROM agents WHERE 'read:repository' = ANY(tools))
   AND NOT ('read:repository' = ANY(tools));
