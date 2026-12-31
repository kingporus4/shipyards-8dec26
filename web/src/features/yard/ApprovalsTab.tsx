import { useEffect, useState } from 'react';
import { ArrowRight, Check, MessageSquare, ShieldCheck, UserCheck, X } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import {
  APPROVAL_KIND_LABEL,
  APPROVAL_STATUS_LABEL,
  DOCUMENT_KIND_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  asDocumentDraftProposal,
  errorMeta,
  errorTitle,
  type Tone,
} from '../../lib/describe.ts';
import { formatDateTime, relativeTime, shortId } from '../../lib/format.ts';
import {
  roleAtLeast,
  type Approval,
  type DeliverableDraftProposal,
  type DeliverableStatus,
  type Member,
  type OrgRole,
  type StatusTransitionProposal,
} from '../../lib/types.ts';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { Field, Select, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/States.tsx';

interface ApprovalsTabProps {
  approvals: Approval[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  role: OrgRole;
  /** The signed-in user, so the card knows whether it is theirs to decide. */
  currentUserId: string;
  members: Member[];
  /** yardId → yard name, for org-wide views that span several yards. */
  yardLabels?: Record<string, string>;
  /** Called after any decision or assignment so the host can reload. */
  onChanged(): void;
}

export function ApprovalsTab({
  approvals,
  loading,
  error,
  onRetry,
  role,
  currentUserId,
  members,
  yardLabels,
  onChanged,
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
        description="When an agent drafts a deliverable, drafts a document or proposes a status move, the proposal lands here for a human to approve or reject before anything changes in the yard."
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
              currentUserId={currentUserId}
              members={members}
              yardLabel={yardLabels?.[a.yardId]}
              onChanged={onChanged}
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
              currentUserId={currentUserId}
              members={members}
              yardLabel={yardLabels?.[a.yardId]}
              onChanged={onChanged}
            />
          ))}
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

const STATUS_TONE_MAP: Record<string, Tone> = {
  pending: 'warn',
  approved: 'ok',
  applied: 'ok',
  rejected: 'neutral',
};

interface ApprovalCardProps {
  approval: Approval;
  role: OrgRole;
  currentUserId: string;
  members: Member[];
  yardLabel?: string;
  onChanged(): void;
}

function ApprovalCard({ approval: a, role, currentUserId, members, yardLabel, onChanged }: ApprovalCardProps) {
  const toast = useToast();
  const ids = useFieldIds('approval-note');
  const assignIds = useFieldIds('approval-assign');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'approved' | 'rejected' | 'assign' | null>(null);
  const [assignTarget, setAssignTarget] = useState(a.assignedTo ?? '');

  useEffect(() => {
    setAssignTarget(a.assignedTo ?? '');
  }, [a.assignedTo]);

  const pending = a.status === 'pending';
  const isTransition = a.kind === 'status_transition';
  const isDocument = a.kind === 'document_draft';
  const isSelf = Boolean(currentUserId && a.requestedBy === currentUserId);
  const canDecideRole = roleAtLeast(role, 'supervisor');
  const selfBlocked = isSelf && role !== 'owner' && role !== 'admin';
  const isAssignedToOther = pending && a.assignedTo !== null && a.assignedTo !== currentUserId;
  const canDecide = pending && canDecideRole && !selfBlocked && !isAssignedToOther;
  const canAssign = pending && canDecideRole;

  const requester = memberName(members, a.requestedBy);
  const decider = a.decidedBy ? memberName(members, a.decidedBy) : null;
  const assigneeName = a.assignedTo ? memberName(members, a.assignedTo) : null;
  const eligibleDeciders = members.filter((m) => roleAtLeast(m.role, 'supervisor'));
  const draft = a.kind === 'deliverable_draft' ? parseDraftProposal(a.proposal) : null;
  const transition = isTransition ? parseTransitionProposal(a.proposal) : null;
  const docDraft = isDocument ? asDocumentDraftProposal(a.proposal) : null;

  async function decide(decision: 'approved' | 'rejected') {
    if (!canDecide || busy) return;
    setBusy(decision);
    try {
      const cleanNote = note.trim();
      const res = await api.decideApproval(a.id, { decision, ...(cleanNote ? { note: cleanNote } : {}) });
      if (decision === 'approved') {
        if (isTransition) {
          toast.success(
            'Status change approved',
            res.deliverable
              ? `“${res.deliverable.title}” moved to ${STATUS_LABEL[res.deliverable.status]}.`
              : 'The deliverable was moved.'
          );
        } else if (isDocument) {
          toast.success(
            'Document created',
            res.document ? `“${res.document.title}” was added to Documents.` : 'The document draft was applied.'
          );
        } else {
          toast.success(
            'Draft approved',
            res.deliverable ? `“${res.deliverable.title}” was created in the yard.` : 'The proposal was applied.'
          );
        }
      } else if (isTransition) {
        toast.info('Status change rejected', cleanNote ? 'Your note was recorded in the logbook.' : 'The status is unchanged.');
      } else if (isDocument) {
        toast.info('Document draft rejected', cleanNote ? 'Your note was recorded in the logbook.' : 'No document was created.');
      } else {
        toast.info('Draft rejected', cleanNote ? 'Your note was recorded in the logbook.' : 'No changes were made.');
      }
      setNote('');
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 409) {
        toast.error(errorTitle(e), e.message, errorMeta(e));
        onChanged();
      } else {
        toast.error(errorTitle(e), e.message, errorMeta(e));
      }
    } finally {
      setBusy(null);
    }
  }

  async function assign() {
    if (!canAssign || busy) return;
    const assigneeId = assignTarget === '' ? null : assignTarget;
    setBusy('assign');
    try {
      await api.assignApproval(a.id, assigneeId);
      if (assigneeId) {
        toast.success(
          'Approval assigned',
          `${memberName(members, assigneeId)} is now the only decider until it is reassigned or returned to the pool.`
        );
      } else {
        toast.success('Returned to the pool', 'Any supervisor, admin or owner can decide it again.');
      }
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      if (e.status === 409) onChanged();
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={pending ? 'warn' : 'neutral'}>{APPROVAL_KIND_LABEL[a.kind] ?? a.kind}</Chip>
        {!pending && <Chip tone={STATUS_TONE_MAP[a.status] ?? 'neutral'}>{APPROVAL_STATUS_LABEL[a.status] ?? a.status}</Chip>}
        {pending && assigneeName && <Chip tone="ok">Assigned · {assigneeName}</Chip>}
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
        {docDraft ? docDraft.title : draft ? draft.title : transition ? transition.deliverableTitle : a.summary}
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
      ) : transition ? (
        <div className="mt-4 rounded-[8px] border border-line bg-ink/40 p-3.5">
          <p className="mono-label mb-2 text-fg-subtle">Proposed move</p>
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={STATUS_TONE[transition.from] ?? 'neutral'}>{STATUS_LABEL[transition.from] ?? transition.from}</Chip>
            <ArrowRight className="size-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
            <Chip tone={STATUS_TONE[transition.to] ?? 'neutral'}>{STATUS_LABEL[transition.to] ?? transition.to}</Chip>
          </div>
          <p className="mt-3 text-[12.5px] leading-relaxed text-fg/90">{transition.rationale}</p>
        </div>
      ) : isDocument && docDraft ? (
        <div className="mt-4 rounded-[8px] border border-line bg-ink/40 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="mono-label text-fg-subtle">Proposed document</p>
            <Chip>{DOCUMENT_KIND_LABEL[docDraft.kind] ?? docDraft.kind}</Chip>
            {docDraft.deliverableTitle && (
              <span className="text-[12px] text-fg-muted">for {docDraft.deliverableTitle}</span>
            )}
          </div>
          <pre className="mt-2.5 max-h-[280px] overflow-auto whitespace-pre-wrap break-words rounded-[6px] border border-line bg-ink/50 p-3 font-sans text-[12.5px] leading-relaxed text-fg/90">
            {docDraft.body}
          </pre>
        </div>
      ) : (
        <p className="mt-3 text-[12.5px] leading-relaxed text-fg-muted">{a.summary}</p>
      )}

      {pending ? (
        <>
          {canAssign && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <Chip tone={a.assignedTo ? 'ok' : 'neutral'} icon={<UserCheck />}>
                {a.assignedTo ? `Assigned to ${assigneeName}` : 'Open to any decider'}
              </Chip>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={assignIds.id}>
                  Assign decider
                </label>
                <Select
                  id={assignIds.id}
                  value={assignTarget}
                  onChange={(e) => setAssignTarget(e.target.value)}
                  disabled={busy !== null}
                  className="w-auto min-w-[170px]"
                >
                  <option value="">Anyone (pool)</option>
                  {eligibleDeciders.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </Select>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={busy === 'assign'}
                  disabled={busy !== null || assignTarget === (a.assignedTo ?? '')}
                  onClick={assign}
                >
                  {a.assignedTo ? 'Reassign' : 'Assign'}
                </Button>
              </div>
            </div>
          )}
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
                    {isTransition
                      ? 'Approving moves the deliverable; rejecting leaves its status unchanged.'
                      : isDocument
                        ? 'Approving creates the document in Documents; rejecting leaves the yard unchanged.'
                        : 'Approving creates the deliverable; rejecting leaves the yard unchanged.'}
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
                    {isTransition
                      ? 'Approve & move deliverable'
                      : isDocument
                        ? 'Approve & create document'
                        : 'Approve & create deliverable'}
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-[12.5px] text-fg-subtle">
                {!canDecideRole
                  ? 'Only supervisors, admins and owners can decide approvals.'
                  : selfBlocked
                    ? isTransition
                      ? 'You requested this move — an owner, admin or another supervisor has to decide it.'
                      : isDocument
                        ? 'You requested this document draft — an owner, admin or another supervisor has to decide it.'
                        : 'You requested this draft — an owner, admin or another supervisor has to decide it.'
                    : isAssignedToOther
                      ? `Assigned to ${assigneeName} — only the assigned decider can decide it. A supervisor can reassign it or return it to the pool.`
                      : 'This approval can no longer be decided.'}
              </p>
            )}
          </div>
        </>
      ) : (
        <p className="mt-4 border-t border-line pt-3 text-[12px] text-fg-subtle">
          {decider
            ? a.status === 'rejected'
              ? `Rejected by ${decider}`
              : a.status === 'applied'
                ? `Approved & applied by ${decider}`
                : `Approved by ${decider}`
            : APPROVAL_STATUS_LABEL[a.status]}
          {a.decidedAt ? ` · ${formatDateTime(a.decidedAt)}` : ''}
          {a.decisionNote ? ` — “${a.decisionNote}”` : ''}
          {a.documentId ? ` · document ${shortId(a.documentId)}` : ''}
          {a.assignedTo ? ` · assigned to ${memberName(members, a.assignedTo)}` : ''}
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

function isDeliverableStatus(v: unknown): v is DeliverableStatus {
  return v === 'scoped' || v === 'executing' || v === 'checks_passing' || v === 'verified';
}

/** Defensive read of a status_transition proposal: unknown shapes fall back to the summary. */
function parseTransitionProposal(proposal: Record<string, unknown>): StatusTransitionProposal | null {
  if (!isDeliverableStatus(proposal.from) || !isDeliverableStatus(proposal.to)) return null;
  if (typeof proposal.rationale !== 'string' || !proposal.rationale.trim()) return null;
  if (typeof proposal.deliverableTitle !== 'string' || !proposal.deliverableTitle.trim()) return null;
  return {
    from: proposal.from,
    to: proposal.to,
    rationale: proposal.rationale,
    deliverableTitle: proposal.deliverableTitle,
  };
}
