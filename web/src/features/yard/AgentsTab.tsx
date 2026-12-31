import { useState } from 'react';
import { Bot, Download, Trash2 } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { AGENT_TOOL_LABEL, MODE_LABEL, errorMeta, errorTitle } from '../../lib/describe.ts';
import type { Agent, AgentInstall, Member } from '../../lib/types.ts';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { ErrorState, Skeleton } from '../../components/ui/States.tsx';

interface AgentsTabProps {
  yardId: string;
  agents: Agent[];
  installs: AgentInstall[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  members: Member[];
  canAdmin: boolean;
  yardArchived: boolean;
  onChanged(): void;
}

function ToolScopes({ tools }: { tools: string[] }) {
  if (tools.length === 0) {
    return <span className="text-[11.5px] text-warn">No tools granted — runs are refused until a scope is restored.</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {tools.map((t) => (
        <Chip key={t} tone="neutral">
          {AGENT_TOOL_LABEL[t] ?? t}
        </Chip>
      ))}
    </div>
  );
}

/**
 * "Agents" (M3.4, OD-43): which agents are installed in this Yard, at which
 * version and with which tool scopes, plus the catalog of agents that are not
 * installed here yet. Only approved agents can be installed; install and
 * uninstall require the admin role.
 */
export function AgentsTab({
  yardId,
  agents,
  installs,
  loading,
  error,
  onRetry,
  members,
  canAdmin,
  yardArchived,
  onChanged,
}: AgentsTabProps) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const installedSlugs = new Set(installs.map((i) => i.agentSlug));
  const notInstalled = agents.filter((a) => !installedSlugs.has(a.slug));
  const memberName = (id: string | null) => (id ? (members.find((m) => m.userId === id)?.name ?? null) : null);
  const canManage = canAdmin && !yardArchived;

  async function install(agentSlug: string) {
    if (busy) return;
    setBusy(`install:${agentSlug}`);
    try {
      const res = await api.installAgent(yardId, { agentSlug });
      toast.success(
        res.updated ? `Updated ${res.install.name}` : `Installed ${res.install.name}`,
        `v${res.install.version} in this Yard.`
      );
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
    } finally {
      setBusy(null);
    }
  }

  async function uninstall(agentSlug: string) {
    if (busy) return;
    setBusy(`uninstall:${agentSlug}`);
    try {
      await api.uninstallAgent(yardId, agentSlug);
      toast.success('Agent uninstalled', `Runs with ${agentSlug} are refused in this Yard until it is installed again.`);
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-2" aria-label="Loading agents">
        <Skeleton className="h-[86px] w-full rounded-[10px]" />
        <Skeleton className="h-[86px] w-full rounded-[10px]" />
        <Skeleton className="h-[86px] w-full rounded-[10px]" />
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={onRetry} />;

  return (
    <div className="space-y-6" aria-label="Agents">
      <section aria-label="Installed agents" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-[13px] font-semibold text-fg">Installed in this Yard</h2>
          <p className="text-[11.5px] text-fg-subtle">
            {installs.length} installed · {agents.length} in the registry
            {!canAdmin && ' · installing and uninstalling require the admin role'}
          </p>
        </div>
        {installs.length === 0 ? (
          <p className="rounded-[10px] border border-line bg-surface px-4 py-5 text-[12.5px] text-fg-muted">
            No agents are installed in this Yard. Agent runs are refused until an agent is installed.
          </p>
        ) : (
          <ul className="space-y-2">
            {installs.map((i) => (
              <li key={i.agentSlug} className="rounded-[10px] border border-line bg-surface px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Bot className="size-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
                      <span className="text-[13px] font-medium text-fg">{i.name}</span>
                      <span className="font-mono text-[11px] text-fg-subtle">{i.agentSlug}</span>
                      <Chip tone="neutral">v{i.version}</Chip>
                      <Chip tone="neutral">{i.kind}</Chip>
                      <Chip tone="neutral">{MODE_LABEL[i.defaultMode] ?? i.defaultMode}</Chip>
                      {i.outdated && <Chip tone="warn">update available · v{i.currentVersion}</Chip>}
                    </div>
                    <div className="mt-2">
                      <ToolScopes tools={i.tools} />
                    </div>
                    <p className="mt-1.5 text-[11px] text-fg-subtle">
                      Installed {memberName(i.installedBy) ? `by ${memberName(i.installedBy)} ` : ''}
                      {new Date(i.installedAt).toLocaleString()}
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {i.outdated && (
                        <Button
                          variant="secondary"
                          icon={<Download />}
                          loading={busy === `install:${i.agentSlug}`}
                          disabled={busy !== null}
                          onClick={() => install(i.agentSlug)}
                        >
                          Update to v{i.currentVersion}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        icon={<Trash2 />}
                        loading={busy === `uninstall:${i.agentSlug}`}
                        disabled={busy !== null}
                        onClick={() => uninstall(i.agentSlug)}
                      >
                        Uninstall
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Agent catalog" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-[13px] font-semibold text-fg">Not installed in this Yard</h2>
          <p className="text-[11.5px] text-fg-subtle">Only agents approved in the registry are installable.</p>
        </div>
        {notInstalled.length === 0 ? (
          <p className="rounded-[10px] border border-line bg-surface px-4 py-5 text-[12.5px] text-fg-muted">
            Every agent in the registry is installed in this Yard.
          </p>
        ) : (
          <ul className="space-y-2">
            {notInstalled.map((a) => {
              const approved = a.reviewStatus === 'approved';
              return (
                <li key={a.slug} className="rounded-[10px] border border-line bg-surface px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-medium text-fg">{a.name}</span>
                        <span className="font-mono text-[11px] text-fg-subtle">{a.slug}</span>
                        <Chip tone="neutral">v{a.version}</Chip>
                        <Chip tone={a.source === 'catalog' ? 'warn' : 'neutral'}>{a.source}</Chip>
                        <Chip tone={approved ? 'ok' : 'warn'}>
                          {approved ? 'approved' : a.reviewStatus === 'pending' ? 'awaiting review' : 'not approved'}
                        </Chip>
                        <Chip tone="neutral">{MODE_LABEL[a.defaultMode] ?? a.defaultMode}</Chip>
                      </div>
                      <div className="mt-2">
                        <ToolScopes tools={a.tools} />
                      </div>
                      {!approved && (
                        <p className="mt-1.5 text-[11px] text-fg-subtle">
                          A catalog agent becomes installable only after the registry marks it approved.
                        </p>
                      )}
                    </div>
                    {canManage && approved && (
                      <Button
                        variant="secondary"
                        icon={<Download />}
                        loading={busy === `install:${a.slug}`}
                        disabled={busy !== null}
                        onClick={() => install(a.slug)}
                      >
                        Install
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {yardArchived && (
        <p className="text-[11.5px] text-fg-subtle">This Yard is archived — installs are read-only until it is restored.</p>
      )}
    </div>
  );
}
