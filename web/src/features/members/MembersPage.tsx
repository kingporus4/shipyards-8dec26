import { useState, type FormEvent } from 'react';
import { Loader2, RefreshCw, UserPlus } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { ROLE_DESCRIPTION, errorTitle } from '../../lib/describe.ts';
import { formatDate } from '../../lib/format.ts';
import { ORG_ROLES, roleAtLeast, type Member, type OrgRole } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useResource } from '../../state/resource.ts';
import { useRevision } from '../../state/revision.tsx';
import { useToast } from '../../state/toast.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Field, Input, Select, useFieldIds } from '../../components/ui/Field.tsx';
import { PageHeader } from '../../components/ui/PageHeader.tsx';
import { RoleChip } from '../../components/ui/RoleChip.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { EmptyState, ErrorState, InlineNotice, Skeleton } from '../../components/ui/States.tsx';
import { cn } from '../../components/ui/cn.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function MembersPage() {
  const { session, activeOrg, me } = useAuth();
  const { bump } = useRevision();
  const toast = useToast();
  const ids = useFieldIds('invite-email');

  const token = session?.token ?? '';
  const orgId = activeOrg?.id ?? '';
  const orgName = activeOrg?.name ?? 'Workspace';
  const role: OrgRole = activeOrg?.role ?? 'reviewer';
  const canManage = roleAtLeast(role, 'admin');
  const myUserId = me?.user.id ?? session?.user.id ?? '';

  const membersRes = useResource(orgId ? `members:${orgId}` : null, (t) => api.listMembers(t, orgId));
  const members = membersRes.data?.members ?? null;

  const [email, setEmail] = useState('');
  const [newRole, setNewRole] = useState<OrgRole>('builder');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function onAddMember(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!session || adding) return;
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailError(null);
    setFormError(null);
    setAdding(true);
    try {
      const res = await api.addMember(token, orgId, { email: clean, role: newRole });
      if (res.change === 'added') {
        toast.success('Member added', `${res.member.name} joined as ${res.member.role}.`);
      } else if (res.change === 'role_changed') {
        toast.success('Role updated', `${res.member.name} is now ${res.member.role}.`);
      } else {
        toast.info('No change', `${res.member.name} is already a ${res.member.role}.`);
      }
      setEmail('');
      setNewRole('builder');
      membersRes.reload();
      bump();
    } catch (err) {
      const e2 = toApiError(err);
      if (e2.status === 404) {
        setEmailError('No ShipYards account uses that email yet — ask them to register first, then add them here.');
      } else if (e2.status === 403) {
        setFormError('Only owners and admins can add members or change roles.');
      } else {
        setFormError(e2.message);
      }
    } finally {
      setAdding(false);
    }
  }

  async function changeRole(member: Member, nextRole: OrgRole) {
    if (busyId) return;
    setBusyId(member.userId);
    try {
      const res = await api.addMember(token, orgId, { email: member.email, role: nextRole });
      if (res.change === 'role_changed') {
        toast.success('Role updated', `${res.member.name} is now ${res.member.role}.`);
      } else {
        toast.info('No change', `${res.member.name} is already a ${res.member.role}.`);
      }
      membersRes.reload();
      bump();
    } catch (err) {
      const e2 = toApiError(err);
      if (e2.code === 'last_owner') {
        toast.error('Can’t change that role', 'An organization must keep at least one owner.');
      } else {
        toast.error(errorTitle(e2), e2.message);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow={orgName}
        title="Members"
        description="Who belongs to this organization and what each role is allowed to do. Changes take effect immediately."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw />}
            loading={membersRes.loading && Boolean(members)}
            onClick={membersRes.reload}
          >
            Refresh
          </Button>
        }
      />

      {canManage && (
        <section aria-label="Add a member" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
          <SectionHeading className="mb-1.5">Add a member</SectionHeading>
          <p className="mb-3.5 max-w-2xl text-[12.5px] leading-relaxed text-fg-muted">
            Members join by the email of an existing ShipYards account. If that account is already a member, submitting a different
            role changes it.
          </p>
          <form onSubmit={onAddMember} noValidate>
            {formError && (
              <InlineNotice tone="danger" className="mb-3">
                {formError}
              </InlineNotice>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <Field label="Email" htmlFor={ids.id} className="flex-1" error={emailError ?? undefined}>
                <Input
                  id={ids.id}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teammate@studio.dev"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={emailError ? true : undefined}
                  disabled={adding}
                />
              </Field>
              <Field label="Role" htmlFor={`${ids.id}-role`} className="sm:w-[168px]">
                <Select
                  id={`${ids.id}-role`}
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as OrgRole)}
                  disabled={adding}
                >
                  {ORG_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button variant="primary" type="submit" icon={<UserPlus />} loading={adding} className="sm:shrink-0">
                {adding ? 'Adding…' : 'Add member'}
              </Button>
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-fg-subtle">{ROLE_DESCRIPTION[newRole]}</p>
          </form>
        </section>
      )}

      <section aria-label="Members">
        <SectionHeading
          className="mb-3"
          action={
            members ? (
              <span className="tabular font-mono text-[11px] text-fg-subtle">
                {members.length} {members.length === 1 ? 'member' : 'members'}
              </span>
            ) : undefined
          }
        >
          People
        </SectionHeading>

        {membersRes.error && !members ? (
          <ErrorState error={membersRes.error as ApiError} onRetry={membersRes.reload} />
        ) : !members ? (
          <div className="space-y-2" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[58px] w-full rounded-[8px]" />
            ))}
          </div>
        ) : members.length === 0 ? (
          <EmptyState
            icon={<UserPlus />}
            title="No members yet"
            description="Nobody belongs to this organization. This should not happen — try refreshing."
          />
        ) : (
          <>
            <ul className="divide-y divide-line overflow-hidden rounded-[10px] border border-line bg-surface">
              {members.map((m) => {
                const isSelf = m.userId === myUserId;
                const changing = busyId === m.userId;
                return (
                  <li key={m.userId} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar name={m.name} />
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-[13.5px] font-medium text-fg">
                          <span className="truncate">{m.name}</span>
                          {isSelf && (
                            <span className="shrink-0 rounded-[4px] border border-line bg-white/[0.04] px-1.5 py-px font-mono text-[10px] uppercase tracking-[0.1em] text-fg-muted">
                              you
                            </span>
                          )}
                        </p>
                        <p className="truncate font-mono text-[11px] text-fg-subtle">{m.email}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 sm:justify-end">
                      <span className="hidden text-[11.5px] text-fg-subtle md:inline">Joined {formatDate(m.joinedAt)}</span>
                      {canManage && !isSelf ? (
                        <div className="flex items-center gap-2">
                          {changing && <Loader2 className="size-3.5 animate-spin text-fg-subtle" aria-hidden="true" />}
                          <Select
                            aria-label={`Role for ${m.name}`}
                            value={m.role}
                            onChange={(e) => changeRole(m, e.target.value as OrgRole)}
                            disabled={busyId !== null}
                            className="w-[132px]"
                          >
                            {ORG_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </Select>
                        </div>
                      ) : (
                        <span title={isSelf ? 'You cannot change your own role.' : undefined}>
                          <RoleChip role={m.role} />
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {!canManage && (
              <p className="mt-2.5 text-[12px] text-fg-subtle">
                Only owners and admins can add members or change roles.
              </p>
            )}
          </>
        )}
      </section>

      <section aria-label="Roles">
        <SectionHeading className="mb-3">What each role can do</SectionHeading>
        <dl className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
          {ORG_ROLES.map((r) => (
            <div
              key={r}
              className={cn(
                'rounded-[8px] border px-3.5 py-3',
                r === role ? 'border-fg/25 bg-raised' : 'border-line bg-surface'
              )}
            >
              <dt className="flex items-center gap-2">
                <RoleChip role={r} />
                {r === role && <span className="text-[11px] text-fg-subtle">your role</span>}
              </dt>
              <dd className="mt-1.5 text-[12px] leading-relaxed text-fg-muted">{ROLE_DESCRIPTION[r]}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
