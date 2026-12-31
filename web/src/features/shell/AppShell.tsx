import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Bell, BookOpen, LayoutGrid, LogOut, Menu, Plus, ShieldCheck, Users, X } from 'lucide-react';
import { api, type ApiError } from '../../lib/api.ts';
import { momentumTone } from '../../lib/describe.ts';
import { roleAtLeast, type MyOrganization, type YardWithMomentum } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { LiveIndicator, useLive, type LiveStatus } from '../../state/live.tsx';
import { useResource } from '../../state/resource.ts';
import { useRevision } from '../../state/revision.tsx';
import { Link, useRouter } from '../../state/router.tsx';
import { useToast } from '../../state/toast.tsx';
import { Dot } from '../../components/ui/Badge.tsx';
import { IconButton } from '../../components/ui/Button.tsx';
import { RoleChip } from '../../components/ui/RoleChip.tsx';
import { LogoMark } from '../../components/ui/Logo.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { ErrorState, Skeleton } from '../../components/ui/States.tsx';
import { NewYardDialog } from '../overview/NewYardDialog.tsx';

interface ShellContextValue {
  openNewYard(): void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function useShell(): ShellContextValue {
  const value = useContext(ShellContext);
  if (!value) throw new Error('useShell must be used inside AppShell');
  return value;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { session, me, activeOrg, setActiveOrg, signOut } = useAuth();
  const { path, navigate } = useRouter();
  const { revision, bump } = useRevision();
  const { status: liveStatus } = useLive();
  const toast = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [newYardOpen, setNewYardOpen] = useState(false);

  const orgId = activeOrg?.id ?? null;
  const hasSession = Boolean(session);

  const yardsRes = useResource<{ yards: YardWithMomentum[] }>(orgId ? `yards:${orgId}:${revision}` : null, () =>
    api.listYards(orgId!)
  );
  const pendingRes = useResource<{ approvals: Array<{ id: string }> }>(orgId ? `pending:${orgId}:${revision}` : null, () =>
    api.listApprovals(orgId!, { status: 'pending' })
  );
  const unreadRes = useResource<{ unreadCount: number }>(orgId ? `unread:${orgId}:${revision}` : null, () =>
    api.listNotifications({ orgId: orgId!, unread: true, limit: 1 })
  );
  const healthRes = useResource(hasSession ? 'health' : null, () => api.health());
  const metaRes = useResource(hasSession ? 'meta' : null, () => api.meta());

  useEffect(() => {
    setMobileOpen(false);
  }, [path]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const openNewYard = useCallback(() => setNewYardOpen(true), []);
  const shellValue = useMemo<ShellContextValue>(() => ({ openNewYard }), [openNewYard]);

  async function handleSignOut() {
    await signOut();
    toast.info('Signed out');
    navigate('/signin');
  }

  if (!session || !me || !activeOrg) return null;

  const pendingCount = pendingRes.data?.approvals.length ?? 0;
  const unreadCount = unreadRes.data?.unreadCount ?? 0;
  const canBuild = roleAtLeast(activeOrg.role, 'builder');

  const sidebar = <SidebarContent
    activeOrg={activeOrg}
    organizations={me.organizations}
    onSelectOrg={setActiveOrg}
    path={path}
    yards={yardsRes.data?.yards ?? null}
    yardsLoading={yardsRes.loading}
    yardsError={yardsRes.error}
    onRetryYards={yardsRes.reload}
    pendingCount={pendingCount}
    unreadCount={unreadCount}
    liveStatus={liveStatus}
    health={healthRes.data}
    healthFailed={Boolean(healthRes.error)}
    aiLabel={
      metaRes.data
        ? metaRes.data.capabilities.ai.available
          ? `${metaRes.data.capabilities.ai.provider} · ${metaRes.data.capabilities.ai.model}`
          : 'not configured'
        : '…'
    }
    canBuild={canBuild}
    onNewYard={() => {
      setMobileOpen(false);
      openNewYard();
    }}
    onNavigate={() => setMobileOpen(false)}
    user={me.user}
    onSignOut={() => void handleSignOut()}
  />;

  return (
    <ShellContext.Provider value={shellValue}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh border-r border-line bg-sidebar lg:block">{sidebar}</aside>

        {/* Mobile top bar */}
        <div className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-line bg-ink/90 px-4 backdrop-blur lg:hidden">
          <div className="flex items-center gap-1.5">
            <IconButton label="Open navigation" onClick={() => setMobileOpen(true)}>
              <Menu className="size-4.5" aria-hidden="true" />
            </IconButton>
            <Link to="/app" className="flex items-center gap-2 text-fg">
              <LogoMark className="size-[18px]" />
              <span className="text-[14.5px] font-bold tracking-[-0.025em]">ShipYards</span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <RoleChip role={activeOrg.role} />
            <Avatar name={me.user.name} size="sm" />
          </div>
        </div>

        <main className="min-w-0">
          <div className="mx-auto w-full max-w-[1180px] px-5 py-6 sm:px-8 sm:py-8">{children}</div>
        </main>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-black/70" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <div className="relative h-full w-[280px] max-w-[85vw] animate-slide-in border-r border-line-strong bg-sidebar shadow-2xl">
            <IconButton
              label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="absolute right-2.5 top-3 z-10"
            >
              <X className="size-4" aria-hidden="true" />
            </IconButton>
            {sidebar}
          </div>
        </div>
      )}

      <NewYardDialog
        open={newYardOpen}
        onClose={() => setNewYardOpen(false)}
        orgId={activeOrg.id}
        onCreated={(yard) => {
          setNewYardOpen(false);
          bump();
          toast.success('Yard created', `“${yard.name}” is in dry dock. Add its first deliverable.`);
          navigate(`/app/yards/${yard.id}`);
        }}
      />
    </ShellContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Sidebar
// ---------------------------------------------------------------------------

interface SidebarProps {
  activeOrg: MyOrganization;
  organizations: MyOrganization[];
  onSelectOrg(orgId: string): void;
  path: string;
  yards: YardWithMomentum[] | null;
  yardsLoading: boolean;
  yardsError: ApiError | null;
  onRetryYards(): void;
  pendingCount: number;
  unreadCount: number;
  liveStatus: LiveStatus;
  health: { status: 'ok' | 'degraded'; db: { latencyMs: number } } | null;
  healthFailed: boolean;
  aiLabel: string;
  canBuild: boolean;
  onNewYard(): void;
  onNavigate(): void;
  user: { name: string; email: string };
  onSignOut(): void;
}

function SidebarContent({
  activeOrg,
  organizations,
  onSelectOrg,
  path,
  yards,
  yardsLoading,
  yardsError,
  onRetryYards,
  pendingCount,
  unreadCount,
  liveStatus,
  health,
  healthFailed,
  aiLabel,
  canBuild,
  onNewYard,
  onNavigate,
  user,
  onSignOut,
}: SidebarProps) {
  const isOverview = path === '/app';
  const isApprovals = path === '/app/approvals';
  const isLogbook = path === '/app/logbook';
  const isMembers = path === '/app/members';
  const isNotifications = path === '/app/notifications';

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line px-4">
        <LogoMark className="size-5 text-fg" />
        <span className="text-[15px] font-bold tracking-[-0.025em] text-fg">ShipYards</span>
        <span className="mono-label rounded-[4px] border border-line px-1.5 py-px text-fg-subtle">Console</span>
      </div>

      <div className="shrink-0 border-b border-line px-4 py-3.5">
        <p className="mono-label text-fg-subtle">Organization</p>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="truncate text-[14px] font-semibold tracking-[-0.01em] text-fg" title={activeOrg.name}>
            {activeOrg.name}
          </span>
          <RoleChip role={activeOrg.role} />
        </div>
        {organizations.length > 1 ? (
          <select
            aria-label="Switch organization"
            value={activeOrg.id}
            onChange={(e) => onSelectOrg(e.target.value)}
            className="mt-2 h-7 w-full rounded-[4px] border border-line bg-ink/70 px-2 font-mono text-[11.5px] text-fg-muted hover:border-line-strong focus:border-fg/35 focus:outline-none"
          >
            {organizations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        ) : (
          <p className="mt-0.5 truncate font-mono text-[11px] text-fg-subtle">{activeOrg.slug}</p>
        )}
      </div>

      <nav aria-label="Workspace" className="shrink-0 space-y-0.5 px-2 py-2.5">
        <NavItem to="/app" icon={<LayoutGrid className="size-4" aria-hidden="true" />} label="Yards" active={isOverview} onNavigate={onNavigate} />
        <NavItem
          to="/app/approvals"
          icon={<ShieldCheck className="size-4" aria-hidden="true" />}
          label="Approvals"
          active={isApprovals}
          badge={pendingCount > 0 ? pendingCount : undefined}
          onNavigate={onNavigate}
        />
        <NavItem to="/app/logbook" icon={<BookOpen className="size-4" aria-hidden="true" />} label="Logbook" active={isLogbook} onNavigate={onNavigate} />
        <NavItem
          to="/app/notifications"
          icon={<Bell className="size-4" aria-hidden="true" />}
          label="Notifications"
          active={isNotifications}
          badge={unreadCount > 0 ? unreadCount : undefined}
          onNavigate={onNavigate}
        />
        <NavItem to="/app/members" icon={<Users className="size-4" aria-hidden="true" />} label="Members" active={isMembers} onNavigate={onNavigate} />
      </nav>

      <div className="flex min-h-0 flex-1 flex-col border-t border-line pt-3">
        <div className="flex shrink-0 items-center justify-between px-4">
          <span className="mono-label text-fg-subtle">Yards</span>
          {canBuild && (
            <button
              type="button"
              onClick={onNewYard}
              className="inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[11.5px] font-medium text-fg-muted transition-colors hover:bg-white/[0.06] hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <Plus className="size-3" aria-hidden="true" /> New
            </button>
          )}
        </div>

        <div className="mt-1.5 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {yardsError ? (
            <ErrorState error={yardsError} onRetry={onRetryYards} className="mx-1 my-1" />
          ) : yardsLoading && !yards ? (
            <div className="space-y-1.5 px-2 py-1">
              <Skeleton className="h-7 w-full" />
              <Skeleton className="h-7 w-5/6" />
              <Skeleton className="h-7 w-2/3" />
            </div>
          ) : yards && yards.length > 0 ? (
            <ul className="space-y-0.5">
              {yards.map((y) => {
                const active = path === `/app/yards/${y.id}`;
                return (
                  <li key={y.id}>
                    <Link
                      to={`/app/yards/${y.id}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={onNavigate}
                      className={`flex items-center gap-2.5 rounded-[5px] px-2 py-1.5 text-[12.5px] transition-colors ${
                        active ? 'bg-white/[0.07] text-fg' : 'text-fg-muted hover:bg-white/[0.04] hover:text-fg'
                      }`}
                    >
                      <Dot tone={momentumTone(y.momentum.readinessTone)} />
                      <span className="min-w-0 flex-1 truncate">{y.name}</span>
                      <span className="tabular shrink-0 font-mono text-[10.5px] text-fg-subtle">{y.momentum.completionPct}%</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-2 py-2">
              <p className="text-[12px] leading-relaxed text-fg-subtle">
                {canBuild ? 'No yards yet. A yard holds one product under construction.' : 'No yards yet.'}
              </p>
              {canBuild && (
                <button
                  type="button"
                  onClick={onNewYard}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-[4px] text-[12px] font-medium text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <Plus className="size-3" aria-hidden="true" /> Create a yard
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 space-y-2.5 border-t border-line px-4 py-3">
        <div className="space-y-1 font-mono text-[10.5px] text-fg-subtle">
          <div className="flex items-center gap-2">
            <Dot tone={healthFailed ? 'danger' : health ? (health.status === 'ok' ? 'ok' : 'warn') : 'neutral'} pulse={!health && !healthFailed} />
            <span className="text-fg-muted">
              {healthFailed ? 'Platform unreachable' : health ? (health.status === 'ok' ? 'Platform online' : 'Platform degraded') : 'Checking platform…'}
            </span>
            {health && <span className="ml-auto">db {health.db.latencyMs} ms</span>}
          </div>
          <div className="flex items-center gap-2 pl-[14px]">
            <span>AI gateway</span>
            <span className={aiLabel === 'not configured' ? 'text-warn' : 'text-fg-muted'}>{aiLabel}</span>
          </div>
          <div className="flex items-center gap-2 pl-[14px]">
            <span>Updates</span>
            <LiveIndicator status={liveStatus} className="ml-auto" />
          </div>
        </div>

        <div className="flex items-center gap-2.5 border-t border-line pt-3">
          <Avatar name={user.name} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] font-medium text-fg">{user.name}</p>
            <p className="truncate text-[11px] text-fg-subtle">{user.email}</p>
          </div>
          <IconButton label="Sign out" onClick={onSignOut}>
            <LogOut className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      </div>
    </div>
  );
}

function NavItem({
  to,
  icon,
  label,
  active,
  badge,
  onNavigate,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  active: boolean;
  badge?: number;
  onNavigate(): void;
}) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      onClick={onNavigate}
      className={`flex items-center gap-2.5 rounded-[5px] px-2.5 py-2 text-[13px] font-medium transition-colors ${
        active ? 'bg-white/[0.07] text-fg' : 'text-fg-muted hover:bg-white/[0.04] hover:text-fg'
      }`}
    >
      <span className={active ? 'text-fg' : 'text-fg-subtle'}>{icon}</span>
      {label}
      {badge !== undefined && (
        <span className="tabular ml-auto rounded-full bg-warn/15 px-1.5 py-px font-mono text-[10.5px] font-medium leading-4 text-warn">
          {badge}
        </span>
      )}
    </Link>
  );
}
