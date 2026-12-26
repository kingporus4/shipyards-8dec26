import type { ReactNode } from 'react';
import { LogOut, RefreshCw } from 'lucide-react';
import { AuthProvider, useAuth } from './state/auth.tsx';
import { RevisionProvider } from './state/revision.tsx';
import { Navigate, Link, RouterProvider, useRouter } from './state/router.tsx';
import { ToastProvider } from './state/toast.tsx';
import { Button } from './components/ui/Button.tsx';
import { LogoMark } from './components/ui/Logo.tsx';
import { Spinner } from './components/ui/States.tsx';
import { OnboardingPage, RegisterPage, SignInPage } from './features/auth/AuthPages.tsx';
import { AppShell } from './features/shell/AppShell.tsx';
import { OverviewPage } from './features/overview/OverviewPage.tsx';
import { YardPage } from './features/yard/YardPage.tsx';
import { ApprovalsPage } from './features/approvals/ApprovalsPage.tsx';
import { MembersPage } from './features/members/MembersPage.tsx';

export function App() {
  return (
    <RouterProvider>
      <ToastProvider>
        <AuthProvider>
          <RevisionProvider>
            <Routes />
          </RevisionProvider>
        </AuthProvider>
      </ToastProvider>
    </RouterProvider>
  );
}

function Routes() {
  const { path } = useRouter();
  const p = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;

  if (p === '/') return <RootRedirect />;
  if (p === '/signin') return <SignInPage />;
  if (p === '/register') return <RegisterPage />;
  if (p === '/onboarding') return <OnboardingPage />;
  if (p === '/app') {
    return (
      <RequireAuth>
        <OverviewPage />
      </RequireAuth>
    );
  }
  if (p === '/app/approvals') {
    return (
      <RequireAuth>
        <ApprovalsPage />
      </RequireAuth>
    );
  }
  if (p === '/app/members') {
    return (
      <RequireAuth>
        <MembersPage />
      </RequireAuth>
    );
  }
  const yardMatch = /^\/app\/yards\/([^/]+)$/.exec(p);
  if (yardMatch) {
    return (
      <RequireAuth>
        <YardPage yardId={yardMatch[1]!} />
      </RequireAuth>
    );
  }
  return <NotFoundPage />;
}

function RootRedirect() {
  const { session } = useAuth();
  return <Navigate to={session ? '/app' : '/signin'} replace />;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, me, meLoading, meError, refreshMe, signOut } = useAuth();

  if (!session) return <Navigate to="/signin" replace />;

  if (!me) {
    if (meLoading) {
      return (
        <div role="status" className="flex min-h-dvh items-center justify-center bg-ink text-fg-muted">
          <Spinner className="size-5" />
          <span className="sr-only">Loading your workspace…</span>
        </div>
      );
    }
    return (
      <div className="grid-backdrop relative flex min-h-dvh items-center justify-center px-6">
        <div className="w-full max-w-sm animate-fade-up text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-[10px] border border-line-strong bg-surface text-fg">
            <LogoMark className="size-6" />
          </div>
          <h1 className="mt-4 text-[18px] font-semibold tracking-[-0.02em] text-fg">Couldn’t load your workspace</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-fg-muted">
            {meError ?? 'The ShipYards platform did not answer.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-2">
            <Button
              variant="primary"
              icon={<RefreshCw />}
              onClick={() => {
                void refreshMe().catch(() => {});
              }}
            >
              Try again
            </Button>
            <Button
              variant="secondary"
              icon={<LogOut />}
              onClick={() => {
                void signOut();
              }}
            >
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (me.organizations.length === 0) return <Navigate to="/onboarding" replace />;

  return <AppShell>{children}</AppShell>;
}

function NotFoundPage() {
  return (
    <div className="grid-backdrop relative flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <LogoMark className="size-8 text-fg-muted" />
      <p className="mono-label mt-6 text-fg-subtle">404 · Off the chart</p>
      <h1 className="mt-2 text-[24px] font-bold tracking-[-0.03em] text-fg">This page doesn’t exist</h1>
      <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-fg-muted">
        The address may be mistyped, or the yard was moved. Head back to your yards.
      </p>
      <Link
        to="/app"
        className="mt-6 inline-flex h-9 items-center rounded-[5px] bg-fg px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Back to yards
      </Link>
    </div>
  );
}
