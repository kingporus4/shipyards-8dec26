import { Anchor, Archive, ArrowRight, Plus } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { momentumTone } from '../../lib/describe.ts';
import { roleAtLeast, type YardWithMomentum } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useResource } from '../../state/resource.ts';
import { useRevision } from '../../state/revision.tsx';
import { Link } from '../../state/router.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { PageHeader } from '../../components/ui/PageHeader.tsx';
import { ProgressBar } from '../../components/ui/ProgressBar.tsx';
import { Chip, ReadinessChip } from '../../components/ui/Badge.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/States.tsx';
import { useShell } from '../shell/AppShell.tsx';

export function OverviewPage() {
  const { activeOrg } = useAuth();
  const { revision } = useRevision();
  const { openNewYard } = useShell();
  const orgId = activeOrg?.id ?? null;
  const orgName = activeOrg?.name ?? 'Workspace';
  const canBuild = roleAtLeast(activeOrg?.role, 'builder');

  const res = useResource(orgId ? `yards:${orgId}:${revision}` : null, () =>
    api.listYards(orgId!, { includeArchived: true })
  );
  const yards = res.data?.yards ?? null;
  const active = yards ? yards.filter((y) => y.archivedAt === null) : null;
  const archived = yards ? yards.filter((y) => y.archivedAt !== null) : null;

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow={orgName}
        title="Yards"
        description="Each yard is one product under construction — its deliverables, agent drafts, approvals and evidence in one place."
        actions={
          canBuild ? (
            <Button variant="primary" icon={<Plus />} onClick={openNewYard}>
              New yard
            </Button>
          ) : undefined
        }
      />

      {res.error && !yards ? <ErrorState error={res.error} onRetry={res.reload} /> : null}

      {!yards && res.loading ? (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-[10px] border border-line bg-surface p-5">
              <div className="flex items-start justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <Skeleton className="mt-4 h-3 w-full" />
              <Skeleton className="mt-1.5 h-3 w-4/5" />
              <Skeleton className="mt-6 h-3 w-full" />
              <Skeleton className="mt-1.5 h-1.5 w-full rounded-full" />
              <Skeleton className="mt-5 h-9 w-full" />
            </div>
          ))}
        </div>
      ) : null}

      {yards && yards.length === 0 ? (
        <EmptyState
          icon={<Anchor />}
          title="No yards yet"
          description={
            canBuild
              ? 'Open a yard for your first product. Then add a deliverable — yourself, or let an agent draft one for you to approve.'
              : 'Nothing has been opened in this organization yet. An owner, admin or builder can create the first yard.'
          }
          action={
            canBuild ? (
              <Button variant="primary" icon={<Plus />} onClick={openNewYard}>
                Open your first yard
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {yards && yards.length > 0 && active && active.length === 0 ? (
        <p className="rounded-[8px] border border-dashed border-line px-4 py-3 text-[12.5px] text-fg-subtle">
          Every yard in this organization is archived. Open one below and restore it to make changes.
        </p>
      ) : null}

      {active && active.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {active.map((y, i) => (
            <YardCard key={y.id} yard={y} index={i} />
          ))}
        </div>
      ) : null}

      {archived && archived.length > 0 ? (
        <section aria-label="Archived yards" className="border-t border-line pt-6">
          <SectionHeading
            className="mb-3"
            action={<span className="text-[11.5px] text-fg-subtle">Read-only · restorable inside each yard</span>}
          >
            Archived · {archived.length}
          </SectionHeading>
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {archived.map((y, i) => (
              <YardCard key={y.id} yard={y} index={i} archived />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function YardCard({ yard, index, archived = false }: { yard: YardWithMomentum; index: number; archived?: boolean }) {
  const m = yard.momentum;
  const tone = momentumTone(m.readinessTone);
  return (
    <Link
      to={`/app/yards/${yard.id}`}
      style={{ animationDelay: `${Math.min(index, 5) * 35}ms` }}
      className="group flex animate-fade-up flex-col rounded-[10px] border border-line bg-surface p-5 transition-[border-color,background-color,transform] duration-150 hover:-translate-y-px hover:border-line-strong hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus surface-sheen"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-fg">{yard.name}</h2>
          <p className="mt-0.5 truncate font-mono text-[11px] text-fg-subtle">/{yard.slug}</p>
        </div>
        {archived ? (
          <Chip tone="warn" icon={<Archive />}>
            Archived
          </Chip>
        ) : (
          <ReadinessChip label={m.readinessLabel} tone={m.readinessTone} />
        )}
      </div>

      <p className="mt-3 line-clamp-2 min-h-[2.7em] text-[12.5px] leading-relaxed text-fg-muted">
        {yard.productBrief || 'No product brief yet.'}
      </p>

      <div className="mt-5 space-y-2">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-fg-muted">
            {m.stepsDone} of {m.stepsTotal} steps complete
          </span>
          <span className="tabular font-mono text-[11.5px] font-medium text-fg">{m.completionPct}%</span>
        </div>
        <ProgressBar value={m.completionPct} tone={tone} shimmer={m.totalDeliverables > 0 && m.completionPct === 100} />
      </div>

      <div className="mt-4 grid grid-cols-4 gap-2 border-t border-line pt-3.5">
        <Stat label="Verified" value={m.verifiedCount} activeClass="text-ok" />
        <Stat label="Checks" value={m.checksPassingCount} activeClass="text-warn" />
        <Stat label="In build" value={m.inBuildCount} activeClass="text-warn" />
        <Stat label="Scoped" value={m.scopedCount} activeClass="text-fg-muted" />
      </div>

      <div className="mt-4 flex items-center justify-between text-[11.5px] text-fg-subtle">
        <span>
          {archived && yard.archivedAt ? `Archived ${formatDate(yard.archivedAt)}` : `Created ${formatDate(yard.createdAt)}`}
        </span>
        <span className="inline-flex items-center gap-1 text-fg-muted transition-colors group-hover:text-fg">
          Open yard
          <ArrowRight className="size-3 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

function Stat({ label, value, activeClass }: { label: string; value: number; activeClass: string }) {
  return (
    <div>
      <p className={`tabular text-[15px] font-semibold leading-tight ${value > 0 ? activeClass : 'text-fg-subtle'}`}>{value}</p>
      <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-fg-subtle">{label}</p>
    </div>
  );
}
