import { useState } from 'react';
import { Check, MessageSquare, ShieldCheck, X } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { APPROVAL_KIND_LABEL, APPROVAL_STATUS_LABEL, errorTitle, type Tone } from '../../lib/describe.ts';
import { formatDateTime, relativeTime, shortId } from '../../lib/format.ts';
import { roleAtLeast, type Approval, type DeliverableDraftProposal, type Member, type OrgRole } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { Field, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/States.tsx';

interface ApprovalsTabProps {
  approvals: Approval[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  role: OrgRole;
  token: string;
  members: Member[];
  /** yardId → yard name, for org-wide views that span several yards. */
  yardLabels?: Record<string, string>;
  onDecided(): void;
}

export function ApprovalsTab({
  approvals,
  loading,
  error,
  onRetry,
  role,
  token,
  members,
  yardLabels,
  onDecided,
}: ApprovalsTabProps) {
  const pending = approvals
    .filter((a) => a.status === 'pending')
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const decided = approvals
    .filter((a) => a.status !== 'pending')
    .sort((a, b) => Date.parse(b.decidedAt ?? b.createdAt) - Date.parse(a.decidedAt ?? a.createdAt));

  if (loading && approvals.length === 0) {
    return (
      <div className="space-y-3" aria-hidden="true">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-[210px] w-full rounded-[10px]" />
      </div>
    );
  }

  if (error && approvals.length === 0) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  if (approvals.length === 0) {
    return (
      <EmptyState
        icon={<ShieldCheck />}
        title="No approvals yet"
        description="When an agent drafts a deliverable, the proposal lands here for a human to approve or reject before anything is created in the yard."
      />
    );
  }

  return (
    <div className="space-y-8">
      {pending.length > 0 ? (
        <section aria-label="Pending approvals" className="space-y-3">
          <SectionHeading>
            Waiting for a decision
            <span className="ml-2 rounded-full bg-warn/15 px-1.5 py-px text-warn">{pending.length}</span>
          </SectionHeading>
          {pending.map((a) => (
            <ApprovalCard
              key={a.id}
              approval={a}
              role={role}
              token={token}
              members={members}
              yardLabel={yardLabels?.[a.yardId]}
              onDecided={onDecided}
            />
          ))}
        </section>
      ) : (
        <p className="text-[12.5px] text-fg-muted">Nothing is waiting for a decision.</p>
      )}

      {decided.length > 0 && (
        <section aria-label="Decided approvals" className="space-y-3">
          <SectionHeading>Decided</SectionHeading>
          {decided.map((a) => (
            <ApprovalCard
              key={a.id}
              approval={a}
              role={role}
              token={token}
              members={members}
              yardLabel={yardLabels?.[a.yardId]}
              onDecided={onDecided}
            />
          ))}
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

const STATUS_TONE: Record<string, Tone> = {
  pending: 'warn',
  approved: 'ok',
  applied: 'ok',
  rejected: 'neutral',
};

interface ApprovalCardProps {
  approval: Approval;
  role: OrgRole;
  token: string;
  members: Member[];
  yardLabel?: string;
  onDecided(): void;
}

function ApprovalCard({ approval: a, role, token, members, yardLabel, onDecided }: ApprovalCardProps) {
  const { session } = useAuth();
  const toast = useToast();
  const ids = useFieldIds('approval-note');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'approved' | 'rejected' | null>(null);

  const pending = a.status === 'pending';
  const isSelf = Boolean(session && a.requestedBy === session.user.id);
  const canDecideRole = roleAtLeast(role, 'supervisor');
  const selfBlocked = isSelf && role !== 'owner' && role !== 'admin';
  const canDecide = pending && canDecideRole && !selfBlocked;

  const requester = memberName(members, a.requestedBy);
  const decider = a.decidedBy ? memberName(members, a.decidedBy) : null;
  const draft = a.kind === 'deliverable_draft' ? parseDraftProposal(a.proposal) : null;

  async function decide(decision: 'approved' | 'rejected') {
    if (!canDecide || busy) return;
    setBusy(decision);
    try {
      const cleanNote = note.trim();
      const res = await api.decideApproval(token, a.id, { decision, ...(cleanNote ? { note: cleanNote } : {}) });
      if (decision === 'approved') {
        toast.success(
          'Draft approved',
          res.deliverable ? `“${res.deliverable.title}” was created in the yard.` : 'The proposal was applied.'
        );
      } else {
        toast.info('Draft rejected', cleanNote ? 'Your note was recorded in the logbook.' : 'No changes were made.');
      }
      setNote('');
      onDecided();
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 409) {
        toast.error(errorTitle(e), e.message);
        onDecided();
      } else {
        toast.error(errorTitle(e), e.message);
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={pending ? 'warn' : 'neutral'}>{APPROVAL_KIND_LABEL[a.kind] ?? a.kind}</Chip>
        {!pending && <Chip tone={STATUS_TONE[a.status] ?? 'neutral'}>{APPROVAL_STATUS_LABEL[a.status] ?? a.status}</Chip>}
        {yardLabel && <Chip>{yardLabel}</Chip>}
        <time
          className="ml-auto shrink-0 text-[11.5px] text-fg-subtle"
          dateTime={a.createdAt}
          title={formatDateTime(a.createdAt)}
        >
          {relativeTime(a.createdAt)}
        </time>
      </div>

      <h3 className="mt-3 text-[15px] font-semibold leading-snug tracking-[-0.01em] text-fg">
        {draft ? draft.title : a.summary}
      </h3>
      <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">
        Requested by {requester}
        {a.agentRunId ? <span className="font-mono text-[11px] text-fg-subtle"> · run {shortId(a.agentRunId)}</span> : null}
      </p>

      {draft ? (
        <div className="mt-4 rounded-[8px] border border-line bg-ink/40 p-3.5">
          <p className="mono-label mb-2 text-fg-subtle">Proposed contract</p>
          <dl className="grid gap-3 sm:grid-cols-3">
            <ProposalField label="Domain constraint" value={draft.contract.domainConstraint} />
            <ProposalField label="Architectural boundary" value={draft.contract.architecturalBoundary} />
            <ProposalField label="Definition of done" value={draft.contract.definitionOfDone} />
          </dl>
          {draft.stages.length > 0 && (
            <>
              <p className="mono-label mb-1.5 mt-3.5 text-fg-subtle">Proposed stages</p>
              <ol className="space-y-1">
                {draft.stages.map((s, i) => (
                  <li key={i} className="flex items-baseline gap-2.5 text-[12.5px] text-fg-muted">
                    <span className="w-4 shrink-0 text-right font-mono text-[10.5px] text-fg-subtle">{i + 1}</span>
                    <span className="text-fg/90">{s.title}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      ) : (
        <p className="mt-3 text-[12.5px] leading-relaxed text-fg-muted">{a.summary}</p>
      )}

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
                  placeholder={role === 'owner' || role === 'admin' ? undefined : 'Optional context for the requester'}
                  maxLength={1000}
                  disabled={busy !== null}
                />
              </Field>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <span className="mr-auto hidden items-center gap-1.5 text-[11.5px] text-fg-subtle sm:inline-flex">
                  <MessageSquare className="size-3.5" aria-hidden="true" />
                  Approving creates the deliverable; rejecting leaves the yard unchanged.
                </span>
                <Button
                  variant="danger"
                  icon={<X />}
                  loading={busy === 'rejected'}
                  disabled={busy !== null}
                  onClick={() => decide('rejected')}
                >
                  Reject
                </Button>
                <Button
                  variant="ok"
                  icon={<Check />}
                  loading={busy === 'approved'}
                  disabled={busy !== null}
                  onClick={() => decide('approved')}
                >
                  Approve & create deliverable
                </Button>
              </div>
            </>
          ) : (
            <p className="text-[12.5px] text-fg-subtle">
              {!canDecideRole
                ? 'Only supervisors, admins and owners can decide approvals.'
                : selfBlocked
                  ? 'You requested this draft — an owner, admin or another supervisor has to decide it.'
                  : 'This approval can no longer be decided.'}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-4 border-t border-line pt-3 text-[12px] text-fg-subtle">
          {decider ? (a.status === 'rejected' ? `Rejected by ${decider}` : `Approved by ${decider}`) : APPROVAL_STATUS_LABEL[a.status]}
          {a.decidedAt ? ` · ${formatDateTime(a.decidedAt)}` : ''}
          {a.decisionNote ? ` — “${a.decisionNote}”` : ''}
        </p>
      )}
    </article>
  );
}

function ProposalField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="mono-label text-fg-subtle">{label}</dt>
      <dd className={`mt-1 break-words text-[12.5px] leading-relaxed ${value ? 'text-fg' : 'text-fg-subtle'}`}>
        {value || 'Not specified in the draft.'}
      </dd>
    </div>
  );
}

function memberName(members: Member[], userId: string): string {
  return members.find((m) => m.userId === userId)?.name ?? 'A member';
}

/** Defensive read of the stored proposal: a malformed draft must not crash the queue. */
function parseDraftProposal(proposal: Record<string, unknown>): DeliverableDraftProposal | null {
  if (typeof proposal.title !== 'string' || !proposal.title.trim()) return null;
  const c = (proposal.contract && typeof proposal.contract === 'object' ? proposal.contract : {}) as Record<string, unknown>;
  const rawStages = Array.isArray(proposal.stages) ? proposal.stages : [];
  const stages: Array<{ title: string }> = [];
  for (const s of rawStages) {
    if (s && typeof s === 'object' && typeof (s as { title?: unknown }).title === 'string') {
      stages.push({ title: (s as { title: string }).title });
    }
  }
  return {
    title: proposal.title,
    contract: {
      domainConstraint: typeof c.domainConstraint === 'string' ? c.domainConstraint : '',
      architecturalBoundary: typeof c.architecturalBoundary === 'string' ? c.architecturalBoundary : '',
      definitionOfDone: typeof c.definitionOfDone === 'string' ? c.definitionOfDone : '',
    },
    stages,
  };
}
