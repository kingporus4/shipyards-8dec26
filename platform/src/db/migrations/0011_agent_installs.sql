-- 0011_agent_installs.sql — M3.4 Agent identities, installs, versions (OD-20, OD-43)
-- Agents stay explicit run attributes (OD-20): no agent accounts, no agent credentials.
-- An agent is installed per Yard (OD-43) with a pinned version and granted tool scopes;
-- each run records the installed version it ran under. Built-in agents are provisioned
-- with the Yard; catalog agents must be approved before they can be installed.

ALTER TABLE agents
  ADD COLUMN version text NOT NULL DEFAULT '1.0.0',
  ADD COLUMN tools text[] NOT NULL DEFAULT '{}',
  ADD COLUMN source text NOT NULL DEFAULT 'builtin',
  ADD COLUMN review_status text NOT NULL DEFAULT 'approved';

ALTER TABLE agents
  ADD CONSTRAINT agents_source_check CHECK (source IN ('builtin', 'catalog')),
  ADD CONSTRAINT agents_review_status_check CHECK (review_status IN ('approved', 'pending', 'rejected'));

-- Tool scopes follow the context contract of each agent's task class:
-- draft-deliverable reads the Yard brief + active deliverables; audit and transition
-- additionally read the subject deliverable and its evidence verdicts.
UPDATE agents SET tools = ARRAY['read:yard', 'read:deliverables']
 WHERE slug IN ('spec-writer', 'solution-architect');
UPDATE agents SET tools = ARRAY['read:yard', 'read:deliverable', 'read:evidence']
 WHERE slug IN ('deliverable-auditor', 'transition-planner');
UPDATE agents SET version = '1.1.0' WHERE slug = 'transition-planner';

INSERT INTO agents (slug, name, kind, capabilities, default_mode, version, tools, source, review_status) VALUES
  ('evidence-auditor', 'Evidence Auditor', 'reviewer',
   ARRAY['deliverable-audit', 'evidence-audit'], 'audit-deliverable', '1.0.0',
   ARRAY['read:yard', 'read:deliverable', 'read:evidence'], 'catalog', 'approved'),
  ('release-notes-drafter', 'Release Notes Drafter', 'founder',
   ARRAY['release-notes', 'deliverable-drafting'], 'draft-deliverable', '0.9.0',
   ARRAY['read:yard', 'read:deliverables'], 'catalog', 'pending')
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE agent_installs (
  yard_id uuid NOT NULL REFERENCES yards(id) ON DELETE CASCADE,
  agent_slug text NOT NULL REFERENCES agents(slug),
  version text NOT NULL,
  tools text[] NOT NULL DEFAULT '{}',
  installed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  installed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (yard_id, agent_slug)
);

CREATE INDEX agent_installs_slug_idx ON agent_installs (agent_slug);

-- Built-in agents are provisioned with every Yard; backfill Yards that exist before this
-- migration (new Yards get their installs in createYard, recorded by `yard.created`).
INSERT INTO agent_installs (yard_id, agent_slug, version, tools, installed_by, installed_at)
SELECT y.id, a.slug, a.version, a.tools, y.created_by, y.created_at
FROM yards y
CROSS JOIN agents a
WHERE a.source = 'builtin' AND a.review_status = 'approved' AND a.enabled
ON CONFLICT (yard_id, agent_slug) DO NOTHING;

ALTER TABLE agent_runs ADD COLUMN agent_version text;
