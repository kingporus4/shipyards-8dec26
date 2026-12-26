import { RefreshCw } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../state/auth.tsx';
import { useResource } from '../../state/resource.ts';
import { useRevision } from '../../state/revision.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { PageHeader } from '../../components/ui/PageHeader.tsx';
import { ApprovalsTab } from '../yard/ApprovalsTab.tsx';

export function ApprovalsPage() {
  const { session, activeOrg } = useAuth();
  const { bump } = useRevision();
  const token = session?.token ?? '';
  const orgId = activeOrg?.id ?? '';
  const orgName = activeOrg?.name ?? 'Workspace';
  const role = activeOrg?.role ?? 'reviewer';

  const approvalsRes = useResource(orgId ? `approvals:${orgId}:all` : null, (t) => api.listApprovals(t, orgId));
  const membersRes = useResource(orgId ? `members:${orgId}` : null, (t) => api.listMembers(t, orgId));
  const yardsRes = useResource(orgId ? `yards:${orgId}` : null, (t) => api.listYards(t, orgId));

  const approvals = approvalsRes.data?.approvals ?? [];
  const pending = approvals.filter((a) => a.status === 'pending').length;
  const yardLabels: Record<string, string> = {};
  for (const y of yardsRes.data?.yards ?? []) yardLabels[y.id] = y.name;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={orgName}
        title="Approvals"
        description="Every agent draft across the organization waits here until a supervisor, admin or owner decides. Nothing an agent proposes lands without a human."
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

      <ApprovalsTab
        approvals={approvals}
        loading={approvalsRes.loading && !approvalsRes.data}
        error={approvalsRes.error}
        onRetry={approvalsRes.reload}
        role={role}
        token={token}
        members={membersRes.data?.members ?? []}
        yardLabels={yardLabels}
        onDecided={() => {
          approvalsRes.reload();
          bump();
        }}
      />
    </div>
  );
}
