import type pg from 'pg';
import { withTransaction, type Queryable } from '../../db/pool.ts';
import { AppError, errors } from '../../http/errors.ts';
import { recordEvent } from '../logbook/service.ts';
import { CONTEXT_CONTRACTS, type ContextSourceKind } from './context.ts';
import type { AgentMode } from './provider.ts';

// ---------------------------------------------------------------------------
// Agent installs (M3.4, OD-43): per-Yard installs, pinned versions, tool grants
// ---------------------------------------------------------------------------

export type AgentSource = 'builtin' | 'catalog';
export type AgentReviewStatus = 'approved' | 'pending' | 'rejected';

/** The tool scopes an agent can be granted; each one maps to a declared context source. */
export const AGENT_TOOLS: ReadonlyArray<{ tool: string; label: string }> = [
  { tool: 'read:yard', label: 'Read the Yard brief' },
  { tool: 'read:deliverables', label: 'Read active deliverables' },
  { tool: 'read:deliverable', label: 'Read the subject deliverable' },
  { tool: 'read:evidence', label: 'Read deliverable evidence verdicts' },
  { tool: 'read:repository', label: 'Read the connected repository snapshot' },
];

const TOOL_FOR_SOURCE: Record<ContextSourceKind, string> = {
  yard: 'read:yard',
  deliverables: 'read:deliverables',
  deliverable: 'read:deliverable',
  evidence: 'read:evidence',
  repository: 'read:repository',
};

const TOOL_ORDER = AGENT_TOOLS.map((t) => t.tool);

/** The tools a run of `mode` needs — derived from that task class's context contract. */
export function requiredTools(mode: AgentMode): string[] {
  const kinds = CONTEXT_CONTRACTS[mode].sources.map((s) => s.kind);
  return TOOL_ORDER.filter((tool) => kinds.some((k) => TOOL_FOR_SOURCE[k] === tool));
}

const orderTools = (tools: readonly string[]): string[] => TOOL_ORDER.filter((t) => tools.includes(t));

const sameTools = (a: readonly string[], b: readonly string[]): boolean => {
  const as = orderTools(a);
  const bs = orderTools(b);
  return as.length === bs.length && as.every((t, i) => t === bs[i]);
};

export interface AgentInstall {
  agentSlug: string;
  name: string;
  kind: 'founder' | 'builder' | 'reviewer';
  defaultMode: AgentMode;
  /** The version pinned to this Yard's install. */
  version: string;
  /** The agent's current version in the registry (differs from `version` when an update is available). */
  currentVersion: string;
  outdated: boolean;
  tools: string[];
  installedBy: string | null;
  installedAt: string;
}

interface InstallRow {
  agent_slug: string;
  version: string;
  tools: string[];
  installed_by: string | null;
  installed_at: Date;
  name: string;
  kind: AgentInstall['kind'];
  default_mode: AgentMode;
  current_version: string;
}

const INSTALL_SELECT = `
  SELECT i.agent_slug, i.version, i.tools, i.installed_by, i.installed_at,
         a.name, a.kind, a.default_mode, a.version AS current_version
  FROM agent_installs i
  JOIN agents a ON a.slug = i.agent_slug`;

const mapInstall = (r: InstallRow): AgentInstall => ({
  agentSlug: r.agent_slug,
  name: r.name,
  kind: r.kind,
  defaultMode: r.default_mode,
  version: r.version,
  currentVersion: r.current_version,
  outdated: r.current_version !== r.version,
  tools: r.tools,
  installedBy: r.installed_by,
  installedAt: r.installed_at.toISOString(),
});

/** Agents installed in a Yard, ordered by kind then slug. Bounded by the registry size. */
export async function listInstalls(db: Queryable, yardId: string): Promise<AgentInstall[]> {
  const res = await db.query<InstallRow>(`${INSTALL_SELECT} WHERE i.yard_id = $1 ORDER BY a.kind, i.agent_slug`, [yardId]);
  return res.rows.map(mapInstall);
}

export interface InstallAgentInput {
  yardId: string;
  orgId: string;
  actorUserId: string;
  agentSlug: string;
  /** Subset of the agent's declared tools to grant; omitted means all declared tools. */
  tools?: string[];
}

export interface InstallAgentResult {
  install: AgentInstall;
  /** True when an existing install was moved to the agent's current version or its tools changed. */
  updated: boolean;
}

interface AgentInstallRow {
  slug: string;
  name: string;
  kind: AgentInstall['kind'];
  default_mode: AgentMode;
  version: string;
  tools: string[];
  source: AgentSource;
  review_status: AgentReviewStatus;
}

/**
 * Installs an approved agent in a Yard, or updates an existing install to the
 * registry's current version / requested tool grant. A pending or rejected
 * catalog agent cannot be installed. Writes `agent.installed` / `agent.updated`
 * in the same transaction.
 */
export async function installAgent(pool: pg.Pool, input: InstallAgentInput): Promise<InstallAgentResult> {
  return withTransaction(pool, async (client) => {
    const agentRes = await client.query<AgentInstallRow>(
      'SELECT * FROM agents WHERE slug = $1 AND enabled FOR SHARE',
      [input.agentSlug]
    );
    const agent = agentRes.rows[0];
    if (!agent) throw errors.unprocessable('agent_unavailable', `Agent "${input.agentSlug}" is not available.`);
    if (agent.review_status !== 'approved') {
      throw new AppError(
        409,
        'agent_not_approved',
        `Agent "${agent.slug}" has not been approved for install (review status: ${agent.review_status}).`,
        { agentSlug: agent.slug, reviewStatus: agent.review_status }
      );
    }

    let granted = orderTools(agent.tools);
    if (input.tools !== undefined) {
      const requested = [...new Set(input.tools)];
      const undeclared = requested.filter((t) => !agent.tools.includes(t));
      if (undeclared.length > 0) {
        throw errors.unprocessable(
          'tool_not_declared',
          `Agent "${agent.slug}" does not declare: ${undeclared.join(', ')}.`,
          { agentSlug: agent.slug, undeclared, declared: orderTools(agent.tools) }
        );
      }
      granted = orderTools(requested);
    }

    const existingRes = await client.query<{ version: string; tools: string[] }>(
      'SELECT version, tools FROM agent_installs WHERE yard_id = $1 AND agent_slug = $2 FOR UPDATE',
      [input.yardId, input.agentSlug]
    );
    const existing = existingRes.rows[0];
    if (existing) {
      if (existing.version === agent.version && sameTools(existing.tools, granted)) {
        throw new AppError(409, 'already_installed', `Agent "${agent.slug}" is already installed in this Yard.`, {
          agentSlug: agent.slug,
          version: existing.version,
          tools: orderTools(existing.tools),
        });
      }
      await client.query(
        `UPDATE agent_installs SET version = $3, tools = $4, installed_by = $5, installed_at = now()
         WHERE yard_id = $1 AND agent_slug = $2`,
        [input.yardId, input.agentSlug, agent.version, granted, input.actorUserId]
      );
      await recordEvent(client, {
        orgId: input.orgId,
        yardId: input.yardId,
        actorUserId: input.actorUserId,
        verb: 'agent.updated',
        subjectType: 'agent_install',
        payload: {
          agentSlug: agent.slug,
          version: agent.version,
          tools: granted,
          previousVersion: existing.version,
          previousTools: orderTools(existing.tools),
        },
      });
    } else {
      await client.query(
        `INSERT INTO agent_installs (yard_id, agent_slug, version, tools, installed_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [input.yardId, input.agentSlug, agent.version, granted, input.actorUserId]
      );
      await recordEvent(client, {
        orgId: input.orgId,
        yardId: input.yardId,
        actorUserId: input.actorUserId,
        verb: 'agent.installed',
        subjectType: 'agent_install',
        payload: { agentSlug: agent.slug, version: agent.version, tools: granted },
      });
    }

    const res = await client.query<InstallRow>(`${INSTALL_SELECT} WHERE i.yard_id = $1 AND i.agent_slug = $2`, [
      input.yardId,
      input.agentSlug,
    ]);
    return { install: mapInstall(res.rows[0]!), updated: Boolean(existing) };
  });
}

export interface UninstallAgentResult {
  removed: { agentSlug: string; version: string };
}

/**
 * Removes an agent's install from a Yard. Runs already queued keep the version
 * they recorded; new runs for that agent are refused `agent_not_installed`.
 * Writes `agent.uninstalled` in the same transaction.
 */
export async function uninstallAgent(
  pool: pg.Pool,
  input: { yardId: string; orgId: string; actorUserId: string; agentSlug: string }
): Promise<UninstallAgentResult> {
  return withTransaction(pool, async (client) => {
    const res = await client.query<{ version: string }>(
      'SELECT version FROM agent_installs WHERE yard_id = $1 AND agent_slug = $2 FOR UPDATE',
      [input.yardId, input.agentSlug]
    );
    const row = res.rows[0];
    if (!row) throw errors.notFound('Agent install');
    await client.query('DELETE FROM agent_installs WHERE yard_id = $1 AND agent_slug = $2', [
      input.yardId,
      input.agentSlug,
    ]);
    await recordEvent(client, {
      orgId: input.orgId,
      yardId: input.yardId,
      actorUserId: input.actorUserId,
      verb: 'agent.uninstalled',
      subjectType: 'agent_install',
      payload: { agentSlug: input.agentSlug, version: row.version },
    });
    return { removed: { agentSlug: input.agentSlug, version: row.version } };
  });
}
