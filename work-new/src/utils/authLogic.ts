import type { ViewId } from '../data/shipyardsData';

export type PlatformPersona = 'founder' | 'builder';

export interface PlatformSession {
  id: string;
  name: string;
  handle: string;
  email: string;
  persona: PlatformPersona;
  roleLabel: string;
  initials: string;
  authenticatedAt: string;
}

export interface LoginInput {
  mode: 'email' | 'github';
  email: string;
  password: string;
  githubHandle: string;
  persona: PlatformPersona;
}

export interface LoginValidationResult {
  valid: boolean;
  errors: {
    email?: string;
    password?: string;
    githubHandle?: string;
  };
  session?: PlatformSession;
}

export const DEMO_PERSONA_ACCOUNTS: Record<PlatformPersona, PlatformSession> = {
  founder: {
    id: 'maya-chen',
    name: 'Maya Chen',
    handle: 'mayachen',
    email: 'maya@propstack.co',
    persona: 'founder',
    roleLabel: 'Founder workspace',
    initials: 'MC',
    authenticatedAt: '2026-12-04T00:00:00Z',
  },
  builder: {
    id: 'aarav-mehta',
    name: 'Aarav Mehta',
    handle: 'aaravm',
    email: 'aarav@ledgercraft.dev',
    persona: 'builder',
    roleLabel: 'Builder berth #014',
    initials: 'AM',
    authenticatedAt: '2026-12-04T00:00:00Z',
  },
};

export function createDemoSession(persona: PlatformPersona): PlatformSession {
  return {
    ...DEMO_PERSONA_ACCOUNTS[persona],
    authenticatedAt: new Date().toISOString(),
  };
}

export function validatePlatformSignIn(input: LoginInput): LoginValidationResult {
  const errors: LoginValidationResult['errors'] = {};

  if (input.mode === 'email') {
    const email = input.email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!email) {
      errors.email = 'Enter your email address.';
    } else if (!emailRegex.test(email)) {
      errors.email = 'Use a valid email format (e.g. name@company.com).';
    }

    if (!input.password.trim()) {
      errors.password = 'Enter your password.';
    } else if (input.password.trim().length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }

    if (Object.keys(errors).length > 0) {
      return { valid: false, errors };
    }

    const rawPrefix = email.split('@')[0] || 'member';
    const cleanName = rawPrefix
      .split(/[._-]+/)
      .filter(Boolean)
      .map((part) => part[0].toUpperCase() + part.slice(1))
      .join(' ');
    const initials = cleanName
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'SY';

    return {
      valid: true,
      errors: {},
      session: {
        id: `user-${rawPrefix}`,
        name: cleanName,
        handle: rawPrefix.replace(/[^a-zA-Z0-9-]/g, ''),
        email,
        persona: input.persona,
        roleLabel:
          input.persona === 'founder' ? 'Founder workspace' : 'Builder workspace',
        initials,
        authenticatedAt: new Date().toISOString(),
      },
    };
  }

  const normalizedHandle = input.githubHandle
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9-]/g, '');

  if (!normalizedHandle || normalizedHandle.length < 2) {
    errors.githubHandle = 'Enter your GitHub handle (at least 2 characters).';
    return { valid: false, errors };
  }

  const initials = normalizedHandle.slice(0, 2).toUpperCase();
  return {
    valid: true,
    errors: {},
    session: {
      id: `gh-${normalizedHandle.toLowerCase()}`,
      name: `@${normalizedHandle}`,
      handle: normalizedHandle,
      email: `${normalizedHandle.toLowerCase()}@users.noreply.github.com`,
      persona: input.persona,
      roleLabel:
        input.persona === 'founder' ? 'GitHub founder' : 'GitHub builder',
      initials,
      authenticatedAt: new Date().toISOString(),
    },
  };
}

export function resolvePostLoginView(
  pendingView?: ViewId | null,
  persona: PlatformPersona = 'founder'
): ViewId {
  if (
    pendingView &&
    pendingView !== 'home' &&
    pendingView !== 'login'
  ) {
    return pendingView;
  }
  return persona === 'builder' ? 'yard' : 'yard';
}

export function describePendingDestination(view?: ViewId | null): string {
  switch (view) {
    case 'yard':
      return 'The Yard workspace';
    case 'builders':
      return 'the Builders Directory';
    case 'how':
      return 'GitHub Berth Connect';
    case 'hire':
      return 'For Founders Studio';
    default:
      return 'ShipYards workspace';
  }
}
