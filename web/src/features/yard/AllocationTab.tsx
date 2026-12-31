import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Coins, Gauge, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { errorMeta, errorTitle, type Tone } from '../../lib/describe.ts';
import { formatDate, formatDateTime, formatTokens, percent, relativeTime } from '../../lib/format.ts';
import {
  roleAtLeast,
  type Agent,
  type Allocation,
  type AllocationPeriod,
  type AllocationRequest,
  type AllocationScope,
  type AllocationUsage,
  type CreateAllocationRequestInput,
  type Member,
  type OrgRole,
  type SetAllocationInput,
} from '../../lib/types.ts';
import { useResource } from '../../state/resource.ts';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { Field, Input, Select, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { ProgressBar } from '../../components/ui/ProgressBar.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { ErrorState, InlineNotice, Skeleton } from '../../components/ui/States.tsx';
import { useReloadOnRevision } from './useReloadOnRevision.ts';

/** Mirrors the platform's `ALLOCATION_LIMIT_MAX` (`OD-36`). */
const LIMIT_MAX = 1_000_000_000;
/** Mirrors the platform's `ALLOCATION_REASON_MAX`. */
const REASON_MAX = 1000;
/** Mirrors the platform's `ALLOCATION_REQUEST_LIST_MAX` — the page asks for the maximum. */
const REQUEST_LIMIT = 100;

export interface AllocationTabProps {
  yardId: string;
  role: OrgRole;
  yardArchived: boolean;
  currentUserId: string;
  members: Member[];
  agents: Agent[];
  onChanged(): void;
}

function scopeLabel(scope: AllocationScope): string {
  return scope === 'yard' ? 'Yard' : scope === 'member' ? 'Member' : 'Agent';
}

function targetLabel(scope: AllocationScope, userName: string | null, agentSlug: string | null, agentName: string | null): string {
  if (scope === 'member') return userName ?? 'A member';
  if (scope === 'agent') return agentName ?? agentSlug ?? 'An agent';
  return 'Whole yard';
}

function allocationTarget(a: Allocation): string {
  return targetLabel(a.scope, a.userName, a.agentSlug, a.agentName);
}

function requestTarget(r: AllocationRequest): string {
  return targetLabel(r.scope, r.userName, r.agentSlug, r.agentName);
}

function periodLabel(period: AllocationPeriod): string {
  return new Date(period.start).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function parseTokens(raw: string, min: number): number | null {
  const clean = raw.trim();
  if (!/^\d{1,10}$/.test(clean)) return null;
  const n = Number(clean);
  if (!Number.isSafeInteger(n) || n < min || n > LIMIT_MAX) return null;
  return n;
}

function sameTarget(a: Allocation, scope: AllocationScope, target: string): boolean {
  if (a.scope !== scope) return false;
  if (scope === 'yard') return true;
  if (scope === 'member') return a.userId === target;
  return a.agentSlug === target;
}

export function AllocationTab({
  yardId,
  role,
  yardArchived,
  currentUserId,
  members,
  agents,
  onChanged,
}: AllocationTabProps) {
  const toast = useToast();
  const stateRes = useResource(`allocation:${yardId}`, () => api.getAllocationState(yardId));
  const requestsRes = useResource(`allocation-requests:${yardId}`, () =>
    api.listAllocationRequests(yardId, { limit: REQUEST_LIMIT })
  );
  const { reload: reloadState } = stateRes;
  const { reload: reloadRequests } = requestsRes;
  useReloadOnRevision(reloadState);
  useReloadOnRevision(reloadRequests);

  function refresh() {
    reloadState();
    reloadRequests();
    onChanged();
  }

  async function saveBudget(input: SetAllocationInput): Promise<boolean> {
    try {
      const { allocation, created } = await api.setAllocation(yardId, input);
      toast.success(
        created ? 'Allocation set' : 'Allocation updated',
        `${formatTokens(allocation.limitTokens)} tokens/month for ${allocationTarget(allocation)}.`
      );
      refresh();
      return true;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      return false;
    }
  }

  async function removeBudget(allocation: Allocation): Promise<boolean> {
    try {
      await api.removeAllocation(yardId, allocation.id);
      toast.success('Allocation removed', `${allocationTarget(allocation)} no longer has a monthly token limit.`);
      refresh();
      return true;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      return false;
    }
  }

  async function requestCapacity(input: CreateAllocationRequestInput): Promise<boolean> {
    try {
      const { request } = await api.createAllocationRequest(yardId, input);
      toast.success(
        'Capacity requested',
        `${formatTokens(request.requestedTokens)} tokens/month for ${requestTarget(request)} — a supervisor has been notified.`
      );
      refresh();
      return true;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      return false;
    }
  }

  async function decideRequest(
    request: AllocationRequest,
    decision: 'approved' | 'rejected',
    note: string
  ): Promise<boolean> {
    try {
      const cleanNote = note.trim();
      const res = await api.decideAllocationRequest(request.id, {
        decision,
        ...(cleanNote ? { note: cleanNote } : {}),
      });
      if (decision === 'approved') {
        toast.success(
          'Capacity approved',
          res.allocation
            ? `${allocationTarget(res.allocation)} now has ${formatTokens(res.allocation.limitTokens)} tokens/month.`
            : 'The budget was updated.'
        );
      } else {
        toast.info('Capacity declined', cleanNote ? 'Your note was recorded in the logbook.' : 'No budget was changed.');
      }
      refresh();
      return true;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      if (e.status === 409) reloadRequests();
      return false;
    }
  }

  const state = stateRes.data;
  return (
    <AllocationView
      role={role}
      yardArchived={yardArchived}
      currentUserId={currentUserId}
      members={members}
      agents={agents}
      period={state?.period ?? null}
      usage={state?.usage ?? null}
      allocations={state?.allocations ?? []}
      requests={requestsRes.data?.requests ?? []}
      loading={(stateRes.loading && !stateRes.data) || (requestsRes.loading && !requestsRes.data)}
      error={stateRes.error ?? requestsRes.error}
      onRetry={() => {
        reloadState();
        reloadRequests();
      }}
      onSaveBudget={saveBudget}
      onRemoveBudget={removeBudget}
      onRequestCapacity={requestCapacity}
      onDecideRequest={decideRequest}
    />
  );
}

// ---------------------------------------------------------------------------
// Presentational view (SSR-testable)
// ---------------------------------------------------------------------------

export interface AllocationViewProps {
  role: OrgRole;
  yardArchived: boolean;
  currentUserId: string;
  members: Member[];
  agents: Agent[];
  period: AllocationPeriod | null;
  usage: AllocationUsage | null;
  allocations: Allocation[];
  requests: AllocationRequest[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  onSaveBudget(input: SetAllocationInput): Promise<boolean>;
  onRemoveBudget(allocation: Allocation): Promise<boolean>;
  onRequestCapacity(input: CreateAllocationRequestInput): Promise<boolean>;
  onDecideRequest(request: AllocationRequest, decision: 'approved' | 'rejected', note: string): Promise<boolean>;
}

export function AllocationView({
  role,
  yardArchived,
  currentUserId,
  members,
  agents,
  period,
  usage,
  allocations,
  requests,
  loading,
  error,
  onRetry,
  onSaveBudget,
  onRemoveBudget,
  onRequestCapacity,
  onDecideRequest,
}: AllocationViewProps) {
  const [setOpen, setSetOpen] = useState(false);
  const [editing, setEditing] = useState<Allocation | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestSeed, setRequestSeed] = useState<{ scope: AllocationScope; target: string }>({
    scope: 'member',
    target: '',
  });
  const [removingId, setRemovingId] = useState<string | null>(null);

  const canSupervise = roleAtLeast(role, 'supervisor');
  const canBuild = roleAtLeast(role, 'builder');
  const canSet = canSupervise && !yardArchived;
  const canRequest = canBuild && !yardArchived;
  const setLock = yardArchived
    ? 'Restore the yard to make changes'
    : !canSupervise
      ? 'Requires the supervisor role or above'
      : undefined;
  const requestLock = yardArchived
    ? 'Restore the yard to make changes'
    : !canBuild
      ? 'Requires the builder role or above'
      : undefined;

  function openSet(allocation: Allocation | null) {
    if (!canSet) return;
    setEditing(allocation);
    setSetOpen(true);
  }

  function openRequest(scope: AllocationScope, target: string) {
    if (!canRequest) return;
    setRequestSeed({ scope, target });
    setRequestOpen(true);
  }

  async function handleRemove(a: Allocation) {
    if (removingId) return;
    setRemovingId(a.id);
    await onRemoveBudget(a);
    setRemovingId(null);
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-hidden="true">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-[190px] w-full rounded-[10px]" />
        <Skeleton className="h-[150px] w-full rounded-[10px]" />
      </div>
    );
  }

  if (error && !usage && allocations.length === 0) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  const pending = requests.filter((r) => r.status === 'pending');
  const decided = requests.filter((r) => r.status !== 'pending');

  return (
    <div className="space-y-6">
      <div>
        <SectionHeading
          className="mb-3 flex-wrap"
          action={
            <div className="flex flex-wrap items-center justify-end gap-1">
              <span className="tabular mr-1.5 font-mono text-[11px] text-fg-subtle">
                {`${allocations.length} ${allocations.length === 1 ? 'budget' : 'budgets'}`}
              </span>
              <Button
                variant="secondary"
                size="sm"
                icon={<Coins />}
                disabled={!canRequest}
                title={requestLock}
                onClick={() => openRequest(canSupervise ? 'yard' : 'member', canSupervise ? '' : currentUserId)}
              >
                Request capacity
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Plus />}
                disabled={!canSet}
                title={setLock}
                onClick={() => openSet(null)}
              >
                Set allocation
              </Button>
            </div>
          }
        >
          Allocation
        </SectionHeading>
        <InlineNotice tone="neutral" icon={<Gauge />}>
          <span className="font-medium text-fg">Resource governance, not a score.</span> Usage counts tokens (in + out)
          from succeeded agent runs in this calendar month (UTC)
          {period ? ` — ${periodLabel(period)}` : ''}. It is a resource signal, never a measure of work quality. A new run
          is refused when the applicable limit is used up; runs already in flight are never killed.
        </InlineNotice>
      </div>

      {yardArchived && (
        <InlineNotice tone="warn" icon={<AlertTriangle />}>
          This yard is archived and read-only. Restore the yard to change allocations or decide capacity requests.
        </InlineNotice>
      )}

      {error && <ErrorState error={error} onRetry={onRetry} />}

      <section aria-label="Usage this month" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
        <SectionHeading
          className="mb-1"
          action={
            period ? (
              <span className="font-mono text-[11px] text-fg-subtle">{periodLabel(period)} · resets on the 1st (UTC)</span>
            ) : undefined
          }
        >
          Usage this month
        </SectionHeading>
        <p className="mb-4 text-[12px] text-fg-subtle">
          Succeeded agent runs only. Breakdowns are listed by name, never by usage — who used more tokens is not who did
          more work.
        </p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <UsageStat label="Tokens" value={formatTokens(usage?.tokens ?? 0)} />
          <UsageStat label="Runs" value={formatTokens(usage?.runs ?? 0)} />
          <UsageStat label="Input" value={formatTokens(usage?.tokensIn ?? 0)} />
          <UsageStat label="Output" value={formatTokens(usage?.tokensOut ?? 0)} />
        </dl>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <p className="mono-label mb-2 text-fg-subtle">By member</p>
            {usage && usage.byMember.length > 0 ? (
              <ul className="space-y-1.5">
                {usage.byMember.map((m) => (
                  <li
                    key={m.userId}
                    className="flex items-baseline justify-between gap-3 rounded-[6px] border border-line bg-ink/30 px-3 py-2 text-[12.5px]"
                  >
                    <span className="min-w-0 truncate text-fg">{m.name}</span>
                    <span className="tabular shrink-0 font-mono text-[11.5px] text-fg-muted">
                      {`${formatTokens(m.tokens)} tokens · ${m.runs} ${m.runs === 1 ? 'run' : 'runs'}`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12.5px] text-fg-subtle">No succeeded runs this month.</p>
            )}
          </div>
          <div>
            <p className="mono-label mb-2 text-fg-subtle">By agent</p>
            {usage && usage.byAgent.length > 0 ? (
              <ul className="space-y-1.5">
                {usage.byAgent.map((a) => (
                  <li
                    key={a.agentSlug}
                    className="flex items-baseline justify-between gap-3 rounded-[6px] border border-line bg-ink/30 px-3 py-2 text-[12.5px]"
                  >
                    <span className="min-w-0 truncate text-fg">{a.agentName}</span>
                    <span className="tabular shrink-0 font-mono text-[11.5px] text-fg-muted">
                      {`${formatTokens(a.tokens)} tokens · ${a.runs} ${a.runs === 1 ? 'run' : 'runs'}`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12.5px] text-fg-subtle">No agent runs this month.</p>
            )}
          </div>
        </div>
      </section>

      <section aria-label="Budgets" className="space-y-3">
        <SectionHeading>Budgets</SectionHeading>
        {allocations.length === 0 ? (
          <p className="rounded-[10px] border border-dashed border-line-strong/80 bg-white/[0.015] px-4 py-6 text-center text-[12.5px] text-fg-muted">
            No limits are set. Agent runs are admitted without a token cap until a supervisor sets one.
          </p>
        ) : (
          <>
            <div className="grid gap-3 lg:grid-cols-2">
              {allocations.map((a) => {
                const exhausted = a.usedTokens >= a.limitTokens;
                return (
                  <BudgetCard
                    key={a.id}
                    allocation={a}
                    canSet={canSet}
                    canRequest={canRequest}
                    requestLock={requestLock}
                    removing={removingId === a.id}
                    onEdit={() => openSet(a)}
                    onRemove={() => handleRemove(a)}
                    onRequestMore={() =>
                      openRequest(a.scope, a.scope === 'member' ? (a.userId ?? '') : a.scope === 'agent' ? (a.agentSlug ?? '') : '')
                    }
                    exhausted={exhausted}
                  />
                );
              })}
            </div>
            <p className="text-[11.5px] leading-relaxed text-fg-subtle">
              Checked in order: whole yard, then member, then agent. The first limit that is used up stops a new run with{' '}
              <span className="font-mono text-fg-muted">allocation_exceeded</span>. A limit of 0 admits no new runs.
            </p>
          </>
        )}
      </section>

      <section aria-label="Capacity requests" className="space-y-3">
        <SectionHeading
          action={
            <span className="tabular font-mono text-[11px] text-fg-subtle">
              {`${requests.length} ${requests.length === 1 ? 'request' : 'requests'}`}
            </span>
          }
        >
          Capacity requests
        </SectionHeading>
        {requests.length === 0 ? (
          <p className="text-[12.5px] text-fg-subtle">
            No capacity requests yet. Anyone on the yard can ask for more tokens; a supervisor decides, and the decision lands
            in the logbook either way.
          </p>
        ) : (
          <>
            {pending.length > 0 && (
              <div className="space-y-3">
                {pending.map((r) => (
                  <RequestCard
                    key={r.id}
                    request={r}
                    role={role}
                    currentUserId={currentUserId}
                    onDecide={onDecideRequest}
                  />
                ))}
              </div>
            )}
            {decided.length > 0 && (
              <div className="space-y-3">
                {pending.length > 0 && <p className="mono-label pt-1 text-fg-subtle">Decided</p>}
                {decided.map((r) => (
                  <RequestCard
                    key={r.id}
                    request={r}
                    role={role}
                    currentUserId={currentUserId}
                    onDecide={onDecideRequest}
                  />
                ))}
              </div>
            )}
            {requests.length >= REQUEST_LIMIT && (
              <p className="text-[11.5px] text-fg-subtle">{`Showing the most recent ${REQUEST_LIMIT} requests.`}</p>
            )}
          </>
        )}
      </section>

      <SetBudgetDialog
        open={setOpen}
        editing={editing}
        allocations={allocations}
        members={members}
        agents={agents}
        onClose={() => setSetOpen(false)}
        onSave={async (input) => {
          const ok = await onSaveBudget(input);
          if (ok) setSetOpen(false);
          return ok;
        }}
      />
      <RequestCapacityDialog
        open={requestOpen}
        initialScope={requestSeed.scope}
        initialTarget={requestSeed.target}
        allocations={allocations}
        members={members}
        agents={agents}
        onClose={() => setRequestOpen(false)}
        onRequest={async (input) => {
          const ok = await onRequestCapacity(input);
          if (ok) setRequestOpen(false);
          return ok;
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Usage, budgets, requests
// ---------------------------------------------------------------------------

function UsageStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse justify-end rounded-[6px] border border-line bg-ink/30 px-3 py-2.5">
      <dt className="mono-label text-fg-subtle">{label}</dt>
      <dd className="tabular text-[19px] font-semibold leading-tight text-fg">{value}</dd>
    </div>
  );
}

function BudgetCard({
  allocation: a,
  exhausted,
  canSet,
  canRequest,
  requestLock,
  removing,
  onEdit,
  onRemove,
  onRequestMore,
}: {
  allocation: Allocation;
  exhausted: boolean;
  canSet: boolean;
  canRequest: boolean;
  requestLock: string | undefined;
  removing: boolean;
  onEdit(): void;
  onRemove(): void;
  onRequestMore(): void;
}) {
  const pct = percent(a.usedTokens, a.limitTokens);
  const tone: Tone = exhausted ? 'danger' : pct >= 80 ? 'warn' : 'ok';
  return (
    <article className="rounded-[10px] border border-line bg-surface p-4 surface-sheen">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="neutral">{scopeLabel(a.scope)}</Chip>
        {exhausted && <Chip tone="danger">Used up</Chip>}
        <span className="tabular ml-auto font-mono text-[11px] text-fg-subtle">
          {a.limitTokens === 0 ? 'no new runs' : `${formatTokens(a.remainingTokens)} left`}
        </span>
      </div>
      <h4 className="mt-2.5 break-words text-[14.5px] font-semibold tracking-[-0.01em] text-fg">{allocationTarget(a)}</h4>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        <span className="tabular text-[20px] font-semibold leading-none text-fg">{formatTokens(a.usedTokens)}</span>
        <span className="text-[12.5px] text-fg-muted">{`of ${formatTokens(a.limitTokens)} tokens used this month`}</span>
      </div>
      <ProgressBar className="mt-2.5" value={pct} tone={tone} shimmer={exhausted} />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11.5px] text-fg-subtle">
          {`Set by ${a.setByName} · ${formatDate(a.updatedAt)}${a.usedTokens > a.limitTokens ? ' · over limit — no new runs until it is raised' : ''}`}
        </p>
        <div className="flex flex-wrap items-center gap-1">
          {exhausted && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Coins />}
              onClick={onRequestMore}
              disabled={!canRequest}
              title={canRequest ? undefined : requestLock}
            >
              Request more
            </Button>
          )}
          {canSet && (
            <>
              <Button variant="ghost" size="sm" icon={<Pencil />} onClick={onEdit} disabled={removing}>
                Edit
              </Button>
              <Button variant="ghost" size="sm" icon={<Trash2 />} loading={removing} onClick={onRemove} disabled={removing}>
                Remove
              </Button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

const REQUEST_STATUS: Record<AllocationRequest['status'], { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'warn' },
  approved: { label: 'Approved', tone: 'ok' },
  rejected: { label: 'Declined', tone: 'neutral' },
};

function RequestCard({
  request: r,
  role,
  currentUserId,
  onDecide,
}: {
  request: AllocationRequest;
  role: OrgRole;
  currentUserId: string;
  onDecide(request: AllocationRequest, decision: 'approved' | 'rejected', note: string): Promise<boolean>;
}) {
  const ids = useFieldIds('allocation-note');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'approved' | 'rejected' | null>(null);

  const pending = r.status === 'pending';
  const canDecideRole = roleAtLeast(role, 'supervisor');
  const isSelf = r.requestedBy === currentUserId;
  const selfBlocked = isSelf && role !== 'owner' && role !== 'admin';
  const canDecide = pending && canDecideRole && !selfBlocked;

  async function decide(decision: 'approved' | 'rejected') {
    if (!canDecide || busy) return;
    setBusy(decision);
    const ok = await onDecide(r, decision, note);
    if (ok) setNote('');
    setBusy(null);
  }

  const status = REQUEST_STATUS[r.status];
  return (
    <article className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={status.tone}>{status.label}</Chip>
        <Chip tone="neutral">{scopeLabel(r.scope)}</Chip>
        <time
          className="ml-auto shrink-0 text-[11.5px] text-fg-subtle"
          dateTime={r.createdAt}
          title={formatDateTime(r.createdAt)}
        >
          {relativeTime(r.createdAt)}
        </time>
      </div>
      <h4 className="mt-3 break-words text-[14.5px] font-semibold tracking-[-0.01em] text-fg">{requestTarget(r)}</h4>
      <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">
        Asked for <span className="tabular font-medium text-fg">{formatTokens(r.requestedTokens)}</span> tokens/month ·
        current limit:{' '}
        <span className="tabular font-medium text-fg">
          {r.currentLimitTokens === null ? 'none set' : `${formatTokens(r.currentLimitTokens)} tokens/month`}
        </span>
      </p>
      <p className="mt-1 text-[12px] text-fg-subtle">
        Requested by <span className="font-medium text-fg">{r.requestedByName}</span>
        {`${r.decidedAt ? ` · request ${formatDateTime(r.createdAt)}` : ''}`}
      </p>
      <p className="mt-3 whitespace-pre-wrap break-words rounded-[8px] border border-line bg-ink/40 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-fg">
        {r.reason}
      </p>

      {pending ? (
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          {canDecide ? (
            <>
              <Field label="Note" htmlFor={ids.id} optional hint="why — recorded in the logbook">
                <Textarea
                  id={ids.id}
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional context for the requester"
                  maxLength={2000}
                  disabled={busy !== null}
                />
              </Field>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <span className="mr-auto hidden text-[11.5px] text-fg-subtle sm:inline">
                  Approving sets the new limit right away; declining leaves the budget as it is.
                </span>
                <Button
                  variant="danger"
                  icon={<X />}
                  loading={busy === 'rejected'}
                  disabled={busy !== null}
                  onClick={() => decide('rejected')}
                >
                  Decline
                </Button>
                <Button
                  variant="ok"
                  icon={<Check />}
                  loading={busy === 'approved'}
                  disabled={busy !== null}
                  onClick={() => decide('approved')}
                >
                  Approve budget
                </Button>
              </div>
            </>
          ) : (
            <p className="text-[12.5px] text-fg-subtle">
              {!canDecideRole
                ? 'Only supervisors, admins and owners can decide capacity requests.'
                : selfBlocked
                  ? 'You asked for this capacity — an owner, admin or another supervisor has to decide it.'
                  : 'This request can no longer be decided.'}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-4 border-t border-line pt-3 text-[12px] text-fg-subtle">
          {r.decidedByName
            ? r.status === 'approved'
              ? `Approved by ${r.decidedByName}`
              : `Declined by ${r.decidedByName}`
            : status.label}
          {r.decidedAt ? ` · ${formatDateTime(r.decidedAt)}` : ''}
          {r.decisionNote ? ` — “${r.decisionNote}”` : ''}
        </p>
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------------

function SetBudgetDialog({
  open,
  editing,
  allocations,
  members,
  agents,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: Allocation | null;
  allocations: Allocation[];
  members: Member[];
  agents: Agent[];
  onClose(): void;
  onSave(input: SetAllocationInput): Promise<boolean>;
}) {
  const scopeField = useFieldIds('allocation-scope');
  const targetField = useFieldIds('allocation-target');
  const limitField = useFieldIds('allocation-limit');
  const [scope, setScope] = useState<AllocationScope>('yard');
  const [target, setTarget] = useState('');
  const [limit, setLimit] = useState('');
  const [limitError, setLimitError] = useState<string | null>(null);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const enabledAgents = agents.filter((a) => a.enabled);
  const fixed = editing !== null;

  useEffect(() => {
    if (!open) {
      setSubmitting(false);
      return;
    }
    if (editing) {
      setScope(editing.scope);
      setTarget(editing.scope === 'member' ? (editing.userId ?? '') : editing.scope === 'agent' ? (editing.agentSlug ?? '') : '');
      setLimit(String(editing.limitTokens));
    } else {
      setScope('yard');
      setTarget('');
      const existing = allocations.find((a) => a.scope === 'yard');
      setLimit(existing ? String(existing.limitTokens) : '');
    }
    setLimitError(null);
    setTargetError(null);
    setSubmitting(false);
    // Re-seed only when the dialog opens or switches between create/edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  function defaultTarget(next: AllocationScope): string {
    if (next === 'member') return members[0]?.userId ?? '';
    if (next === 'agent') return enabledAgents[0]?.slug ?? '';
    return '';
  }

  function prefill(nextScope: AllocationScope, nextTarget: string) {
    if (fixed) return;
    const existing = allocations.find((a) => sameTarget(a, nextScope, nextTarget));
    setLimit(existing ? String(existing.limitTokens) : '');
  }

  function changeScope(next: AllocationScope) {
    if (fixed) return;
    const nextTarget = defaultTarget(next);
    setScope(next);
    setTarget(nextTarget);
    setTargetError(null);
    prefill(next, nextTarget);
  }

  function changeTarget(next: string) {
    setTarget(next);
    setTargetError(null);
    prefill(scope, next);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const tokens = parseTokens(limit, 0);
    if (tokens === null) {
      setLimitError(`Enter a whole number of tokens from 0 to ${formatTokens(LIMIT_MAX)}.`);
      return;
    }
    if (scope === 'member' && !target) {
      setTargetError('Choose a member.');
      return;
    }
    if (scope === 'agent' && !target) {
      setTargetError('Choose an agent.');
      return;
    }
    let input: SetAllocationInput;
    if (scope === 'yard') input = { scope: 'yard', limitTokens: tokens };
    else if (scope === 'member') input = { scope: 'member', userId: target, limitTokens: tokens };
    else input = { scope: 'agent', agentSlug: target, limitTokens: tokens };
    setSubmitting(true);
    const ok = await onSave(input);
    if (!ok) setSubmitting(false);
  }

  const existing = !fixed ? allocations.find((a) => sameTarget(a, scope, target)) : undefined;

  return (
    <Dialog
      open={open}
      onClose={() => !submitting && onClose()}
      title={editing ? 'Edit allocation' : 'Set allocation'}
      description="A monthly token limit for the whole yard, one member, or one agent. New agent runs are refused once the applicable limit is used up."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="set-allocation-form" loading={submitting}>
            {submitting ? 'Saving…' : editing ? 'Save allocation' : 'Set allocation'}
          </Button>
        </>
      }
    >
      <form id="set-allocation-form" onSubmit={onSubmit} noValidate className="space-y-4">
        <Field
          label="Scope"
          htmlFor={scopeField.id}
          hint={fixed ? 'scope and target are fixed once a budget exists' : 'where the limit applies'}
        >
          <Select
            id={scopeField.id}
            value={scope}
            onChange={(e) => changeScope(e.target.value as AllocationScope)}
            disabled={submitting || fixed}
          >
            <option value="yard">Whole yard</option>
            <option value="member">One member</option>
            <option value="agent">One agent</option>
          </Select>
        </Field>
        {scope === 'member' && (
          <Field label="Member" htmlFor={targetField.id} error={targetError ?? undefined}>
            <Select
              id={targetField.id}
              value={target}
              onChange={(e) => changeTarget(e.target.value)}
              disabled={submitting || fixed}
              aria-invalid={targetError ? true : undefined}
            >
              {members.length === 0 && <option value="">No members</option>}
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name} · {m.role}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {scope === 'agent' && (
          <Field label="Agent" htmlFor={targetField.id} error={targetError ?? undefined}>
            <Select
              id={targetField.id}
              value={target}
              onChange={(e) => changeTarget(e.target.value)}
              disabled={submitting || fixed}
              aria-invalid={targetError ? true : undefined}
            >
              {enabledAgents.length === 0 && <option value="">No agents available</option>}
              {enabledAgents.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field
          label="Monthly limit"
          htmlFor={limitField.id}
          hint={`tokens per calendar month (UTC) · 0 admits no new runs · max ${formatTokens(LIMIT_MAX)}`}
          hintPlacement="below"
          error={limitError ?? undefined}
        >
          <Input
            id={limitField.id}
            inputMode="numeric"
            value={limit}
            onChange={(e) => {
              setLimit(e.target.value);
              if (limitError) setLimitError(null);
            }}
            placeholder="e.g. 500000"
            disabled={submitting}
            aria-invalid={limitError ? true : undefined}
          />
        </Field>
        {existing && (
          <p className="text-[12px] leading-relaxed text-fg-subtle">
            This target already has a budget of{' '}
            <span className="tabular font-medium text-fg">{formatTokens(existing.limitTokens)}</span> tokens/month — saving
            updates it.
          </p>
        )}
        <p className="text-[12px] leading-relaxed text-fg-subtle">
          When several limits apply, the first one used up decides: whole yard, then member, then agent. Usage is counted from
          succeeded runs only; runs already in flight finish and can push usage past the limit.
        </p>
      </form>
    </Dialog>
  );
}

function RequestCapacityDialog({
  open,
  initialScope,
  initialTarget,
  allocations,
  members,
  agents,
  onClose,
  onRequest,
}: {
  open: boolean;
  initialScope: AllocationScope;
  initialTarget: string;
  allocations: Allocation[];
  members: Member[];
  agents: Agent[];
  onClose(): void;
  onRequest(input: CreateAllocationRequestInput): Promise<boolean>;
}) {
  const scopeField = useFieldIds('request-scope');
  const targetField = useFieldIds('request-target');
  const tokensField = useFieldIds('request-tokens');
  const reasonField = useFieldIds('request-reason');
  const [scope, setScope] = useState<AllocationScope>(initialScope);
  const [target, setTarget] = useState(initialTarget);
  const [tokens, setTokens] = useState('');
  const [reason, setReason] = useState('');
  const [tokensError, setTokensError] = useState<string | null>(null);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const enabledAgents = agents.filter((a) => a.enabled);

  useEffect(() => {
    if (!open) {
      setSubmitting(false);
      return;
    }
    setScope(initialScope);
    setTarget(initialTarget);
    setTokens('');
    setReason('');
    setTokensError(null);
    setTargetError(null);
    setReasonError(null);
    setSubmitting(false);
    // Re-seed only when the dialog opens with a new seed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialScope, initialTarget]);

  function changeScope(next: AllocationScope) {
    setScope(next);
    setTargetError(null);
    if (next === 'yard') setTarget('');
    else if (next === 'member') setTarget(members[0]?.userId ?? '');
    else setTarget(enabledAgents[0]?.slug ?? '');
  }

  const current = allocations.find((a) => sameTarget(a, scope, target));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    let bad = false;
    const n = parseTokens(tokens, 1);
    if (n === null) {
      setTokensError(`Enter a whole number of tokens from 1 to ${formatTokens(LIMIT_MAX)}.`);
      bad = true;
    }
    if (scope === 'member' && !target) {
      setTargetError('Choose a member.');
      bad = true;
    }
    if (scope === 'agent' && !target) {
      setTargetError('Choose an agent.');
      bad = true;
    }
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setReasonError('Say briefly why you need more capacity.');
      bad = true;
    } else if (cleanReason.length > REASON_MAX) {
      setReasonError(`Keep the reason to ${REASON_MAX} characters or fewer.`);
      bad = true;
    }
    if (bad || n === null) return;

    let input: CreateAllocationRequestInput;
    if (scope === 'yard') input = { scope: 'yard', requestedTokens: n, reason: cleanReason };
    else if (scope === 'member') input = { scope: 'member', userId: target, requestedTokens: n, reason: cleanReason };
    else input = { scope: 'agent', agentSlug: target, requestedTokens: n, reason: cleanReason };
    setSubmitting(true);
    const ok = await onRequest(input);
    if (!ok) setSubmitting(false);
  }

  return (
    <Dialog
      open={open}
      onClose={() => !submitting && onClose()}
      title="Request more capacity"
      description="Ask a supervisor for a higher monthly token limit. They get a notification; approval sets the new limit right away."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="request-allocation-form" loading={submitting}>
            {submitting ? 'Sending…' : 'Send request'}
          </Button>
        </>
      }
    >
      <form id="request-allocation-form" onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label="Scope" htmlFor={scopeField.id} hint="which limit needs raising">
          <Select
            id={scopeField.id}
            value={scope}
            onChange={(e) => changeScope(e.target.value as AllocationScope)}
            disabled={submitting}
          >
            <option value="yard">Whole yard</option>
            <option value="member">One member</option>
            <option value="agent">One agent</option>
          </Select>
        </Field>
        {scope === 'member' && (
          <Field label="Member" htmlFor={targetField.id} error={targetError ?? undefined}>
            <Select
              id={targetField.id}
              value={target}
              onChange={(e) => {
                setTarget(e.target.value);
                setTargetError(null);
              }}
              disabled={submitting}
              aria-invalid={targetError ? true : undefined}
            >
              {members.length === 0 && <option value="">No members</option>}
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name} · {m.role}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {scope === 'agent' && (
          <Field label="Agent" htmlFor={targetField.id} error={targetError ?? undefined}>
            <Select
              id={targetField.id}
              value={target}
              onChange={(e) => {
                setTarget(e.target.value);
                setTargetError(null);
              }}
              disabled={submitting}
              aria-invalid={targetError ? true : undefined}
            >
              {enabledAgents.length === 0 && <option value="">No agents available</option>}
              {enabledAgents.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <p className="text-[12px] text-fg-subtle">
          Current limit:{' '}
          <span className="tabular font-medium text-fg">
            {current ? `${formatTokens(current.limitTokens)} tokens/month` : 'none set'}
          </span>
        </p>
        <Field
          label="Requested monthly limit"
          htmlFor={tokensField.id}
          hint={`tokens per calendar month (UTC) · max ${formatTokens(LIMIT_MAX)}`}
          hintPlacement="below"
          error={tokensError ?? undefined}
        >
          <Input
            id={tokensField.id}
            inputMode="numeric"
            value={tokens}
            onChange={(e) => {
              setTokens(e.target.value);
              if (tokensError) setTokensError(null);
            }}
            placeholder="e.g. 1000000"
            disabled={submitting}
            aria-invalid={tokensError ? true : undefined}
          />
        </Field>
        <Field
          label="Reason"
          htmlFor={reasonField.id}
          hint={`${reason.length}/${REASON_MAX}`}
          error={reasonError ?? undefined}
        >
          <Textarea
            id={reasonField.id}
            rows={3}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (reasonError) setReasonError(null);
            }}
            placeholder="What work needs the extra capacity?"
            maxLength={REASON_MAX}
            disabled={submitting}
            aria-invalid={reasonError ? true : undefined}
          />
        </Field>
      </form>
    </Dialog>
  );
}
