import { RefreshCw } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../state/auth.tsx';
import { useResource } from '../../state/resource.ts';
import { useRevision } from '../../state/revision.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { PageHeader } from '../../components/ui/PageHeader.tsx';
import { ApprovalsTab } from '../yard/ApprovalsTab.tsx';
import { ContextContractPanel } from './ContextContractPanel.tsx';

export function ApprovalsPage() {
  const { activeOrg, session } = useAuth();
  const { bump } = useRevision();
  const orgId = activeOrg?.id ?? '';
  const orgName = activeOrg?.name ?? 'Workspace';
  const role = activeOrg?.role ?? 'reviewer';

  const approvalsRes = useResource(orgId ? `approvals:${orgId}:all` : null, () => api.listApprovals(orgId));
  const membersRes = useResource(orgId ? `members:${orgId}` : null, () => api.listMembers(orgId));
  const yardsRes = useResource(orgId ? `yards:${orgId}` : null, () => api.listYards(orgId));
  const autonomyRes = useResource('autonomy', () => api.listAutonomy());
  const contextRes = useResource('context-contracts', () => api.getContextContracts());

  const approvals = approvalsRes.data?.approvals ?? [];
  const pending = approvals.filter((a) => a.status === 'pending').length;
  const yardLabels: Record<string, string> = {};
  for (const y of yardsRes.data?.yards ?? []) yardLabels[y.id] = y.name;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={orgName}
        title="Approvals"
        description="Every agent proposal across the organization — a drafted deliverable or a proposed status move — waits here until a supervisor, admin or owner decides. Nothing an agent proposes lands without a human."
        actions={
          <>
            {approvalsRes.data && pending > 0 && <Chip tone="warn">{pending} pending</Chip>}
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw />}
              loading={approvalsRes.loading && Boolean(approvalsRes.data)}
              onClick={approvalsRes.reload}
            >
              Refresh
            </Button>
          </>
        }
      />

      {autonomyRes.data && autonomyRes.data.taskClasses.length > 0 && (
        <section
          aria-label="Agent autonomy"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[10px] border border-line bg-surface px-4 py-3"
        >
          <span className="mono-label text-fg-subtle">Agent autonomy</span>
          {autonomyRes.data.taskClasses.map((t) => (
            <span key={t.mode} className="inline-flex items-center gap-1.5 text-[12px] text-fg-muted">
              <Chip tone={t.autonomy === 'autonomous' ? 'ok' : 'warn'}>
                {t.autonomy === 'autonomous' ? 'Autonomous' : 'Needs approval'}
              </Chip>
              {t.label}
            </span>
          ))}
        </section>
      )}

      {contextRes.data && <ContextContractPanel data={contextRes.data} />}

      <ApprovalsTab
        approvals={approvals}
        loading={approvalsRes.loading && !approvalsRes.data}
        error={approvalsRes.error}
        onRetry={approvalsRes.reload}
        role={role}
        currentUserId={session?.user.id ?? ''}
        members={membersRes.data?.members ?? []}
        yardLabels={yardLabels}
        onChanged={() => {
          approvalsRes.reload();
          bump();
        }}
      />
    </div>
  );
}
