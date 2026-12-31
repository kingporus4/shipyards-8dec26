import { ClipboardList, Lock, Plus, Sparkles, UserRound } from 'lucide-react';
import { STATUS_LABEL, missingContractFields } from '../../lib/describe.ts';
import { formatDate } from '../../lib/format.ts';
import type { Agent, Deliverable, DeliverablesPage, Evidence, Member } from '../../lib/types.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Chip, StatusBadge } from '../../components/ui/Badge.tsx';
import { ProgressBar } from '../../components/ui/ProgressBar.tsx';
import { InlineNotice, EmptyState } from '../../components/ui/States.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { cn } from '../../components/ui/cn.ts';
import { DeliverableDetail } from './DeliverableDetail.tsx';

interface DeliverablesTabProps {
  yardId: string;
  deliverables: Deliverable[];
  archivedDeliverables: Deliverable[];
  archivedTotal: number;
  page: DeliverablesPage;
  loadingMore: boolean;
  onLoadMore(): void;
  yardArchived: boolean;
  evidence: Evidence[];
  canBuild: boolean;
  agents: Agent[];
  aiAvailable: boolean;
  members: Member[];
  selectedId: string | null;
  onSelect(id: string): void;
  onLocalChange(updated: Deliverable): void;
  onChanged(): void;
  onOpenNew(): void;
  onOpenDraft(): void;
}

export function DeliverablesTab({
  yardId,
  deliverables,
  archivedDeliverables,
  archivedTotal,
  page,
  loadingMore,
  onLoadMore,
  yardArchived,
  evidence,
  canBuild,
  agents,
  aiAvailable,
  members,
  selectedId,
  onSelect,
  onLocalChange,
  onChanged,
  onOpenNew,
  onOpenDraft,
}: DeliverablesTabProps) {
  if (deliverables.length === 0 && archivedDeliverables.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardList />}
        title="No deliverables yet"
        description={
          yardArchived
            ? 'This yard is archived and has no deliverables. Restore the yard to scope work.'
            : canBuild
              ? 'A deliverable is one unit of shippable work with a contract and stages. Create one by hand, or let an agent draft one and approve it before it lands in the yard.'
              : 'Nothing has been scoped in this yard yet. An owner, admin, supervisor or builder can create the first deliverable.'
        }
        action={
          canBuild && !yardArchived ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="primary" icon={<Plus />} onClick={onOpenNew}>
                New deliverable
              </Button>
              <Button variant="secondary" icon={<Sparkles />} onClick={onOpenDraft}>
                Draft with AI
              </Button>
            </div>
          ) : undefined
        }
      />
    );
  }

  const all = [...deliverables, ...archivedDeliverables];
  const selected = all.find((d) => d.id === selectedId) ?? deliverables[0] ?? archivedDeliverables[0]!;
  const blocked = deliverables.filter((d) => d.blocked);
  const shown = page.returned;

  function select(id: string) {
    onSelect(id);
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      window.requestAnimationFrame(() => {
        document.getElementById('deliverable-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  return (
    <div className="space-y-6">
      {blocked.length > 0 && (
        <InlineNotice tone="warn" icon={<Lock />}>
          <p className="font-medium text-fg">
            {blocked.length} {blocked.length === 1 ? 'deliverable is' : 'deliverables are'} blocked by unfinished dependencies
          </p>
          <ul className="mt-1.5 space-y-1">
            {blocked.map((b) => (
              <li key={b.id} className="text-[12.5px] leading-relaxed text-fg-muted">
                <span className="text-fg">{b.title}</span> — waiting on{' '}
                {b.blockedBy.map((x) => `${x.title} (${STATUS_LABEL[x.status]})`).join(', ')}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[12px] text-fg-subtle">
            Dependencies are informative: they show what is outstanding and never stop a lifecycle move.
          </p>
        </InlineNotice>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-2.5">
          {deliverables.length === 0 ? (
            <p className="rounded-[8px] border border-dashed border-line px-3.5 py-4 text-[12.5px] text-fg-subtle">
              No active deliverables. Restore one below or create a new one.
            </p>
          ) : (
            <ul aria-label="Deliverables" className="space-y-2">
              {deliverables.map((d) => (
                <li key={d.id}>
                  <DeliverableRow deliverable={d} selected={d.id === selected.id} onSelect={() => select(d.id)} />
                </li>
              ))}
            </ul>
          )}

          {page.total > 0 && (
            <div className="space-y-2">
              <p className="text-center text-[11.5px] text-fg-subtle" aria-live="polite">
                Showing {shown} of {page.total} {page.total === 1 ? 'deliverable' : 'deliverables'}
              </p>
              {page.nextAfter !== null && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  loading={loadingMore}
                  disabled={loadingMore}
                  onClick={onLoadMore}
                >
                  Show more
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="min-w-0">
          <DeliverableDetail
            key={selected.id}
            yardId={yardId}
            deliverable={selected}
            evidence={evidence}
            canBuild={canBuild}
            agents={agents}
            aiAvailable={aiAvailable}
            members={members}
            yardDeliverables={deliverables.filter((d) => d.archivedAt === null)}
            yardArchived={yardArchived}
            onLocalChange={onLocalChange}
            onChanged={onChanged}
          />
        </div>
      </div>

      {archivedTotal > 0 && (
        <section aria-label="Archived deliverables" className="border-t border-line pt-5">
          <SectionHeading
            className="mb-3"
            action={
              archivedTotal > archivedDeliverables.length ? (
                <span className="text-[11.5px] text-fg-subtle">
                  showing newest {archivedDeliverables.length} of {archivedTotal}
                </span>
              ) : undefined
            }
          >
            Archived · {archivedTotal}
          </SectionHeading>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {archivedDeliverables.map((a) => (
              <ArchivedRow key={a.id} deliverable={a} selected={a.id === selected.id} onSelect={() => select(a.id)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function DeliverableRow({
  deliverable: d,
  selected,
  onSelect,
}: {
  deliverable: Deliverable;
  selected: boolean;
  onSelect(): void;
}) {
  const total = d.stages.length;
  const done = d.stages.filter((s) => s.completed).length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  const tone = d.status === 'verified' ? 'ok' : d.status === 'executing' || d.status === 'checks_passing' ? 'warn' : 'neutral';
  const contractMissing = missingContractFields(d.contract).length > 0;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'w-full rounded-[8px] border px-3.5 py-3 text-left transition-[border-color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        selected
          ? 'border-fg/25 bg-raised shadow-[inset_2px_0_0_var(--color-fg)]'
          : 'border-line bg-surface hover:border-line-strong hover:bg-raised'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-fg-subtle">
          #{String(d.position + 1).padStart(2, '0')} · v{d.version}
        </span>
        <StatusBadge status={d.status} label={STATUS_LABEL[d.status]} />
      </div>
      <p className={cn('mt-1.5 line-clamp-2 text-[13px] font-medium leading-snug', selected ? 'text-fg' : 'text-fg/90')}>
        {d.title}
      </p>
      {(contractMissing || d.blocked || d.owner) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {contractMissing && <Chip tone="warn">Incomplete contract</Chip>}
          {d.blocked && (
            <Chip tone="warn" icon={<Lock />}>
              Blocked
            </Chip>
          )}
          {d.owner && (
            <span
              className="inline-flex min-w-0 items-center gap-1 text-[11.5px] text-fg-subtle"
              title={`Owner: ${d.owner.name} — a responsibility label, not a permission`}
            >
              <UserRound className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{d.owner.name}</span>
            </span>
          )}
        </div>
      )}
      <div className="mt-2.5 flex items-center gap-2.5">
        <ProgressBar value={pct} tone={tone} className="flex-1" />
        <span className="tabular shrink-0 font-mono text-[10.5px] text-fg-subtle">
          {done}/{total} stages
        </span>
      </div>
    </button>
  );
}

function ArchivedRow({
  deliverable: d,
  selected,
  onSelect,
}: {
  deliverable: Deliverable;
  selected: boolean;
  onSelect(): void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'w-full rounded-[8px] border px-3.5 py-3 text-left transition-[border-color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        selected
          ? 'border-fg/25 bg-raised shadow-[inset_2px_0_0_var(--color-fg)]'
          : 'border-line bg-surface hover:border-line-strong hover:bg-raised'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-fg-subtle">
          #{String(d.position + 1).padStart(2, '0')} · v{d.version}
        </span>
        <StatusBadge status={d.status} label={STATUS_LABEL[d.status]} />
      </div>
      <p className={cn('mt-1.5 line-clamp-1 text-[13px] font-medium leading-snug', selected ? 'text-fg' : 'text-fg/80')}>
        {d.title}
      </p>
      <p className="mt-1 text-[11.5px] text-fg-subtle">
        Archived {d.archivedAt ? formatDate(d.archivedAt) : '—'}
        {d.owner ? ` · ${d.owner.name}` : ''}
      </p>
    </button>
  );
}
