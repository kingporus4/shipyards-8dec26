import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { api, ApiError, errorMessage } from '../../lib/api.ts';
import { isValidSlug, suggestSlug } from '../../lib/format.ts';
import type { HealthResponse } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { Link, Navigate, useRouter } from '../../state/router.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Dot } from '../../components/ui/Badge.tsx';
import { Field, Input } from '../../components/ui/Field.tsx';
import { LogoMark } from '../../components/ui/Logo.tsx';

// ---------------------------------------------------------------------------
// Shared frame: brand panel on the left, form column on the right
// ---------------------------------------------------------------------------

const PRINCIPLES = [
  { n: '01', title: 'Scope a deliverable', body: 'A contract the agent can execute and a person can judge.' },
  { n: '02', title: 'Agents draft, humans approve', body: 'Every draft waits at an Approval Gate before it touches the yard.' },
  { n: '03', title: 'Evidence decides what ships', body: 'A deliverable is verified only when proof is on record.' },
];

function AuthFrame({ children }: { children: ReactNode }) {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthFailed, setHealthFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .health()
      .then((res) => {
        if (!cancelled) setHealth(res);
      })
      .catch(() => {
        if (!cancelled) setHealthFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_minmax(0,0.95fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-ink p-10 lg:flex xl:p-14">
        <div aria-hidden="true" className="grid-backdrop pointer-events-none absolute inset-0" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-40 top-1/3 h-[420px] w-[420px] rounded-full bg-ok-strong/[0.05] blur-[120px]"
        />

        <div className="relative flex items-center gap-3">
          <LogoMark className="size-6 text-fg" />
          <span className="text-[17px] font-bold tracking-[-0.025em] text-fg">ShipYards</span>
          <span className="mono-label ml-1 rounded-[4px] border border-line px-1.5 py-0.5 text-fg-subtle">Console</span>
        </div>

        <div className="relative max-w-[500px]">
          <p className="mono-label text-fg-subtle">The operating environment for AI-native companies</p>
          <h1 className="mt-3 text-[34px] font-bold leading-[1.08] tracking-[-0.035em] text-fg xl:text-[40px]">
            Proof-backed
            <br />
            software delivery.
          </h1>
          <p className="mt-4 max-w-[440px] text-[14.5px] leading-relaxed text-fg-muted">
            One yard holds a product: its deliverables, the agent runs that draft and audit them, the approvals humans
            grant, and the evidence that decides what ships.
          </p>

          <ol className="mt-9 space-y-4 border-t border-line pt-7">
            {PRINCIPLES.map((p) => (
              <li key={p.n} className="flex gap-4">
                <span className="font-mono text-[11px] leading-6 text-fg-subtle">{p.n}</span>
                <div>
                  <p className="text-[13.5px] font-semibold text-fg">{p.title}</p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-muted">{p.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="relative flex items-center gap-2 font-mono text-[11.5px] text-fg-subtle">
          {health ? (
            <>
              <Dot tone={health.status === 'ok' ? 'ok' : 'warn'} />
              <span className="text-fg-muted">Platform {health.status === 'ok' ? 'online' : 'degraded'}</span>
              <span>· db {health.db.latencyMs} ms · v{health.version} · AI {health.ai.configured ? health.ai.provider : 'not configured'}</span>
            </>
          ) : healthFailed ? (
            <>
              <Dot tone="danger" />
              <span className="text-fg-muted">Platform unreachable.</span>
              <span>The service could not be reached. Try again shortly.</span>
            </>
          ) : (
            <>
              <Dot tone="neutral" pulse />
              <span>Checking platform status…</span>
            </>
          )}
        </div>
      </aside>

      <main className="flex min-h-dvh flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center gap-2.5 lg:hidden">
          <LogoMark className="size-5 text-fg" />
          <span className="text-[15.5px] font-bold tracking-[-0.025em] text-fg">ShipYards</span>
        </div>
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">{children}</div>
      </main>
    </div>
  );
}

function FormAlert({ title, error, children }: { title: string; error?: ApiError; children?: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-[6px] border border-danger/30 bg-danger/[0.08] px-3 py-2.5">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
      <div className="min-w-0 text-[12.5px] leading-relaxed">
        <p className="font-medium text-fg">{title}</p>
        {(error || children) && (
          <p className="mt-0.5 break-words text-fg-muted">{error ? error.message : children}</p>
        )}
        {error && (
          <p className="mt-1 font-mono text-[11px] text-fg-subtle">
            {error.code}
            {error.requestId ? ` · ref ${error.requestId.slice(0, 8)}` : ''}
          </p>
        )}
      </div>
    </div>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validationErrors(err: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (err instanceof ApiError && err.code === 'validation_failed' && Array.isArray(err.details)) {
    for (const d of err.details as Array<{ path?: string; message?: string }>) {
      const field = String(d.path ?? '').split('.')[0];
      if (field && d.message && !out[field]) out[field] = d.message;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sign in
// ---------------------------------------------------------------------------

export function SignInPage() {
  const { session, me, signIn, meLoading } = useAuth();
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: ApiError | string }>({});
  const [submitting, setSubmitting] = useState(false);

  if (session && !meLoading) {
    const hasOrg = Boolean(me && me.organizations.length > 0);
    return <Navigate to={hasOrg ? '/app' : '/onboarding'} replace />;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: typeof errors = {};
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) next.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(cleanEmail)) next.email = 'That doesn’t look like an email address.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      const res = await signIn(cleanEmail, password);
      navigate(res.organizations.length > 0 ? '/app' : '/onboarding');
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors({ form: err });
      } else {
        setErrors({ form: errorMessage(err) });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthFrame>
      <div className="animate-fade-up">
        <p className="mono-label text-fg-subtle">Welcome back</p>
        <h1 className="mt-2 text-[26px] font-bold tracking-[-0.03em] text-fg">Sign in to ShipYards</h1>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-fg-muted">
          Open your organization’s yards, approvals and logbook.
        </p>

        <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
          {errors.form && (
            <FormAlert title="Couldn’t sign you in" error={errors.form instanceof ApiError ? errors.form : undefined}>
              {typeof errors.form === 'string' ? errors.form : undefined}
            </FormAlert>
          )}

          <Field label="Email" htmlFor="signin-email" error={errors.email}>
            <Input
              id="signin-email"
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              aria-invalid={errors.email ? true : undefined}
              disabled={submitting}
            />
          </Field>

          <Field label="Password" htmlFor="signin-password" error={errors.password}>
            <Input
              id="signin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              aria-invalid={errors.password ? true : undefined}
              disabled={submitting}
            />
          </Field>

          <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
            {submitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-[13px] text-fg-muted">
          New to ShipYards?{' '}
          <Link to="/register" className="font-medium text-fg underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-fg">
            Create an account
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------

export function RegisterPage() {
  const { session, me, register, meLoading } = useAuth();
  const { navigate } = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string; form?: ApiError | string }>({});
  const [submitting, setSubmitting] = useState(false);

  if (session && !meLoading) {
    return <Navigate to={me && me.organizations.length > 0 ? '/app' : '/onboarding'} replace />;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!name.trim()) next.name = 'Tell us what to call you.';
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) next.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(cleanEmail)) next.email = 'That doesn’t look like an email address.';
    if (password.length < 8) next.password = 'Use at least 8 characters.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      const res = await register(name.trim(), cleanEmail, password);
      navigate(res.organizations.length > 0 ? '/app' : '/onboarding');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'email_taken') {
        setErrors({ email: `${err.message} Sign in instead.`, form: err });
      } else if (err instanceof ApiError) {
        const fields = validationErrors(err);
        if (Object.keys(fields).length > 0) setErrors({ ...fields, form: err });
        else setErrors({ form: err });
      } else {
        setErrors({ form: errorMessage(err) });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthFrame>
      <div className="animate-fade-up">
        <p className="mono-label text-fg-subtle">Get started</p>
        <h1 className="mt-2 text-[26px] font-bold tracking-[-0.03em] text-fg">Create your account</h1>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-fg-muted">
          You’ll set up your organization in the next step.
        </p>

        <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
          {errors.form && (
            <FormAlert title="Couldn’t create your account" error={errors.form instanceof ApiError ? errors.form : undefined}>
              {typeof errors.form === 'string' ? errors.form : undefined}
            </FormAlert>
          )}

          <Field label="Full name" htmlFor="register-name" error={errors.name}>
            <Input
              id="register-name"
              autoComplete="name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Maya Chen"
              aria-invalid={errors.name ? true : undefined}
              disabled={submitting}
            />
          </Field>

          <Field label="Email" htmlFor="register-email" error={errors.email}>
            <Input
              id="register-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              aria-invalid={errors.email ? true : undefined}
              disabled={submitting}
            />
          </Field>

          <Field label="Password" htmlFor="register-password" hint="At least 8 characters" error={errors.password}>
            <Input
              id="register-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              aria-invalid={errors.password ? true : undefined}
              disabled={submitting}
            />
          </Field>

          <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
            {submitting ? 'Creating account…' : 'Create account'}
          </Button>
        </form>

        <p className="mt-6 text-[13px] text-fg-muted">
          Already have an account?{' '}
          <Link to="/signin" className="font-medium text-fg underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-fg">
            Sign in
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}

// ---------------------------------------------------------------------------
// Onboarding: first organization
// ---------------------------------------------------------------------------

export function OnboardingPage() {
  const { session, me, meLoading, activeOrg, refreshMe, setActiveOrg, signOut } = useAuth();
  const { navigate } = useRouter();
  const toast = useToast();

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; slug?: string; form?: ApiError | string }>({});
  const [submitting, setSubmitting] = useState(false);

  if (meLoading && !session) return null;
  if (!session) return <Navigate to="/signin" replace />;

  const effectiveSlug = slugTouched ? slug : (suggestSlug(name) || slug);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: typeof errors = {};
    const cleanName = name.trim();
    const cleanSlug = effectiveSlug.trim();
    if (cleanName.length < 2) next.name = 'Use at least 2 characters.';
    if (!cleanSlug) next.slug = 'Enter a URL slug (e.g. acme-labs).';
    else if (!isValidSlug(cleanSlug)) next.slug = 'Use 3–48 lowercase letters, numbers and single hyphens.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      const { organization } = await api.createOrg({ name: cleanName, slug: cleanSlug });
      await refreshMe();
      setActiveOrg(organization.id);
      toast.success('Organization created', `“${organization.name}” is ready. Create your first yard next.`);
      navigate('/app');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'slug_taken') {
        setErrors({ slug: 'That slug is already taken. Try a variation.', form: err });
      } else if (err instanceof ApiError) {
        const fields = validationErrors(err);
        if (Object.keys(fields).length > 0) setErrors({ ...fields, form: err });
        else setErrors({ form: err });
      } else {
        setErrors({ form: errorMessage(err) });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthFrame>
      <div className="animate-fade-up">
        <p className="mono-label text-fg-subtle">Step 2 of 2 · {me?.user.name ?? 'Account'}</p>
        <h1 className="mt-2 text-[26px] font-bold tracking-[-0.03em] text-fg">
          {activeOrg ? 'Create another organization' : 'Create your organization'}
        </h1>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-fg-muted">
          An organization owns your yards, members and approval rules. You’ll be its owner.
        </p>

        <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
          {errors.form && (
            <FormAlert title="Couldn’t create the organization" error={errors.form instanceof ApiError ? errors.form : undefined}>
              {typeof errors.form === 'string' ? errors.form : undefined}
            </FormAlert>
          )}

          <Field label="Organization name" htmlFor="org-name" error={errors.name}>
            <Input
              id="org-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Northwind Labs"
              aria-invalid={errors.name ? true : undefined}
              disabled={submitting}
            />
          </Field>

          <Field
            label="URL slug"
            htmlFor="org-slug"
            hint="lowercase · hyphens · 3–48 chars"
            error={errors.slug}
          >
            <Input
              id="org-slug"
              value={effectiveSlug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(suggestSlug(e.target.value) || e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
              }}
              placeholder="northwind-labs"
              className="font-mono text-[12.5px]"
              aria-invalid={errors.slug ? true : undefined}
              disabled={submitting}
            />
          </Field>

          <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
            {submitting ? 'Creating organization…' : 'Create organization'}
            {!submitting && <ArrowRight className="size-3.5" aria-hidden="true" />}
          </Button>
        </form>

        <div className="mt-6 flex items-center justify-between gap-3 text-[13px] text-fg-muted">
          {activeOrg ? (
            <Link to="/app" className="inline-flex items-center gap-1.5 font-medium text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg">
              <CheckCircle2 className="size-3.5 text-ok" aria-hidden="true" /> Back to {activeOrg.name}
            </Link>
          ) : (
            <span>Signed in as {me?.user.email ?? session.user.email}</span>
          )}
          <button
            type="button"
            onClick={() => {
              void signOut();
            }}
            className="rounded-[4px] text-[12.5px] text-fg-subtle underline decoration-line underline-offset-4 transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Sign out
          </button>
        </div>
      </div>
    </AuthFrame>
  );
}
