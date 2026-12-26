import { ClipboardList, Plus, Sparkles } from 'lucide-react';
import { STATUS_LABEL } from '../../lib/describe.ts';
import type { Agent, Deliverable, Evidence } from '../../lib/types.ts';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/Badge.tsx';
import { ProgressBar } from '../../components/ui/ProgressBar.tsx';
import { EmptyState } from '../../components/ui/States.tsx';
import { cn } from '../../components/ui/cn.ts';
import { DeliverableDetail } from './DeliverableDetail.tsx';

interface DeliverablesTabProps {
  yardId: string;
  deliverables: Deliverable[];
  evidence: Evidence[];
  canBuild: boolean;
  agents: Agent[];
  aiAvailable: boolean;
  token: string;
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
  evidence,
  canBuild,
  agents,
  aiAvailable,
  token,
  selectedId,
  onSelect,
  onLocalChange,
  onChanged,
  onOpenNew,
  onOpenDraft,
}: DeliverablesTabProps) {
  if (deliverables.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardList />}
        title="No deliverables yet"
        description={
          canBuild
            ? 'A deliverable is one unit of shippable work with a contract and stages. Create one by hand, or let an agent draft one and approve it before it lands in the yard.'
            : 'Nothing has been scoped in this yard yet. An owner, admin, supervisor or builder can create the first deliverable.'
        }
        action={
          canBuild ? (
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

  const selected = deliverables.find((d) => d.id === selectedId) ?? deliverables[0]!;

  function select(id: string) {
    onSelect(id);
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      window.requestAnimationFrame(() => {
        document.getElementById('deliverable-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:items-start">
      <ul aria-label="Deliverables" className="space-y-2">
        {deliverables.map((d) => (
          <li key={d.id}>
            <DeliverableRow deliverable={d} selected={d.id === selected.id} onSelect={() => select(d.id)} />
          </li>
        ))}
      </ul>

      <div className="min-w-0">
        <DeliverableDetail
          key={selected.id}
          yardId={yardId}
          deliverable={selected}
          evidence={evidence}
          canBuild={canBuild}
          agents={agents}
          aiAvailable={aiAvailable}
          token={token}
          onLocalChange={onLocalChange}
          onChanged={onChanged}
        />
      </div>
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
  const tone = d.status === 'verified' || d.status === 'checks_passing' ? 'ok' : d.status === 'executing' ? 'warn' : 'neutral';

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
          #{String(d.position).padStart(2, '0')} · v{d.version}
        </span>
        <StatusBadge status={d.status} label={STATUS_LABEL[d.status]} />
      </div>
      <p className={cn('mt-1.5 line-clamp-2 text-[13px] font-medium leading-snug', selected ? 'text-fg' : 'text-fg/90')}>
        {d.title}
      </p>
      <div className="mt-2.5 flex items-center gap-2.5">
        <ProgressBar value={pct} tone={tone} className="flex-1" />
        <span className="tabular shrink-0 font-mono text-[10.5px] text-fg-subtle">
          {done}/{total} stages
        </span>
      </div>
    </button>
  );
}
