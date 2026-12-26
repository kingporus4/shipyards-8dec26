import crypto from 'node:crypto';
import type { Queryable } from '../../db/pool.ts';
import { AppError, errors } from '../../http/errors.ts';
import { recordEvent } from '../logbook/service.ts';
import { assertOrgRole, ORG_ROLES, type OrgRole } from './rbac.ts';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from './passwords.ts';

export interface AuthContext {
  userId: string;
  email: string;
  name: string;
  sessionId: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  createdBy: string;
  createdAt: string;
}

export interface Member {
  userId: string;
  email: string;
  name: string;
  role: OrgRole;
  joinedAt: string;
}

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

function mapUser(row: { id: string; email: string; name: string; created_at: Date }): User {
  return { id: row.id, email: row.email, name: row.name, createdAt: row.created_at.toISOString() };
}

function mapOrg(row: { id: string; name: string; slug: string; created_by: string; created_at: Date }): Organization {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    createdBy: row.created_by,
    createdAt: row.created_at.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

async function createSession(
  db: Queryable,
  userId: string,
  ttlDays: number
): Promise<{ token: string; expiresAt: string }> {
  const token = crypto.randomBytes(32).toString('base64url');
  const result = await db.query<{ expires_at: Date }>(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, now() + make_interval(days => $3))
     RETURNING expires_at`,
    [userId, sha256(token), ttlDays]
  );
  return { token, expiresAt: result.rows[0]!.expires_at.toISOString() };
}

export async function findSession(db: Queryable, rawToken: string): Promise<AuthContext | null> {
  const result = await db.query<{ session_id: string; user_id: string; email: string; name: string }>(
    `SELECT s.id AS session_id, u.id AS user_id, u.email, u.name
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [sha256(rawToken)]
  );
  const row = result.rows[0];
  if (!row) return null;
  return { userId: row.user_id, email: row.email, name: row.name, sessionId: row.session_id };
}

export async function revokeSession(db: Queryable, sessionId: string): Promise<void> {
  await db.query('UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [sessionId]);
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

const normalizeEmail = (email: string) => email.trim().toLowerCase();

export async function registerUser(
  db: Queryable,
  input: { email: string; name: string; password: string },
  sessionTtlDays: number
): Promise<{ user: User; token: string; expiresAt: string }> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  const passwordHash = await hashPassword(input.password);
  let row: { id: string; email: string; name: string; created_at: Date };
  try {
    const result = await db.query<{ id: string; email: string; name: string; created_at: Date }>(
      `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3)
       RETURNING id, email, name, created_at`,
      [email, name, passwordHash]
    );
    row = result.rows[0]!;
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      throw new AppError(409, 'email_taken', 'An account with this email already exists.');
    }
    throw err;
  }
  const session = await createSession(db, row.id, sessionTtlDays);
  return { user: mapUser(row), token: session.token, expiresAt: session.expiresAt };
}

export async function loginUser(
  db: Queryable,
  input: { email: string; password: string },
  sessionTtlDays: number
): Promise<{ user: User; token: string; expiresAt: string }> {
  const email = normalizeEmail(input.email);
  const result = await db.query<{ id: string; email: string; name: string; created_at: Date; password_hash: string }>(
    'SELECT id, email, name, created_at, password_hash FROM users WHERE lower(email) = $1',
    [email]
  );
  const row = result.rows[0];
  // Always run scrypt so unknown emails take the same time as wrong passwords.
  const ok = await verifyPassword(input.password, row?.password_hash ?? DUMMY_PASSWORD_HASH);
  if (!row || !ok) {
    throw new AppError(401, 'invalid_credentials', 'Email or password is incorrect.');
  }
  const session = await createSession(db, row.id, sessionTtlDays);
  return { user: mapUser(row), token: session.token, expiresAt: session.expiresAt };
}

export async function listUserOrganizations(
  db: Queryable,
  userId: string
): Promise<Array<Organization & { role: OrgRole }>> {
  const result = await db.query<{
    id: string;
    name: string;
    slug: string;
    created_by: string;
    created_at: Date;
    role: OrgRole;
  }>(
    `SELECT o.id, o.name, o.slug, o.created_by, o.created_at, m.role
     FROM memberships m
     JOIN organizations o ON o.id = m.org_id
     WHERE m.user_id = $1
     ORDER BY o.created_at`,
    [userId]
  );
  return result.rows.map((row) => ({ ...mapOrg(row), role: row.role }));
}

// ---------------------------------------------------------------------------
// Organizations & membership
// ---------------------------------------------------------------------------

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])?$/;

export function isValidOrgSlug(slug: string): boolean {
  return SLUG_RE.test(slug) && !slug.includes('--');
}

export async function createOrganization(
  db: Queryable,
  input: { userId: string; name: string; slug: string }
): Promise<Organization> {
  const name = input.name.trim();
  const slug = input.slug.trim().toLowerCase();
  if (!isValidOrgSlug(slug)) {
    throw errors.badRequest('Slug must be 3–48 lowercase letters, digits or single hyphens.');
  }
  let row: { id: string; name: string; slug: string; created_by: string; created_at: Date };
  try {
    const result = await db.query<{ id: string; name: string; slug: string; created_by: string; created_at: Date }>(
      `INSERT INTO organizations (name, slug, created_by) VALUES ($1, $2, $3)
       RETURNING id, name, slug, created_by, created_at`,
      [name, slug, input.userId]
    );
    row = result.rows[0]!;
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      throw new AppError(409, 'slug_taken', 'That organization slug is already taken.');
    }
    throw err;
  }
  await db.query(`INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, 'owner')`, [row.id, input.userId]);
  await recordEvent(db, {
    orgId: row.id,
    actorUserId: input.userId,
    verb: 'organization.created',
    subjectType: 'organization',
    subjectId: row.id,
    payload: { name, slug },
  });
  return mapOrg(row);
}

export async function listMembers(db: Queryable, orgId: string): Promise<Member[]> {
  const result = await db.query<{ user_id: string; email: string; name: string; role: OrgRole; joined_at: Date }>(
    `SELECT m.user_id, u.email, u.name, m.role, m.created_at AS joined_at
     FROM memberships m
     JOIN users u ON u.id = m.user_id
     WHERE m.org_id = $1
     ORDER BY m.created_at`,
    [orgId]
  );
  return result.rows.map((row) => ({
    userId: row.user_id,
    email: row.email,
    name: row.name,
    role: row.role,
    joinedAt: row.joined_at.toISOString(),
  }));
}

export async function upsertMember(
  db: Queryable,
  input: { orgId: string; actorUserId: string; email: string; role: OrgRole }
): Promise<{ member: Member; change: 'added' | 'role_changed' | 'unchanged' }> {
  if (!ORG_ROLES.includes(input.role)) throw errors.badRequest('Unknown role.');
  const actorRole = await assertOrgRole(db, input.orgId, input.actorUserId, 'admin');
  const email = normalizeEmail(input.email);
  const userRes = await db.query<{ id: string; email: string; name: string }>(
    'SELECT id, email, name FROM users WHERE lower(email) = $1',
    [email]
  );
  const user = userRes.rows[0];
  if (!user) throw errors.notFound('User account for that email');
  if (user.id === input.actorUserId && input.role !== actorRole) {
    throw errors.unprocessable('cannot_change_own_role', 'You cannot change your own role.');
  }

  const existingRes = await db.query<{ role: OrgRole; created_at: Date }>(
    'SELECT role, created_at FROM memberships WHERE org_id = $1 AND user_id = $2 FOR UPDATE',
    [input.orgId, user.id]
  );
  const existing = existingRes.rows[0];

  if (existing) {
    if (existing.role === input.role) {
      return {
        member: { userId: user.id, email: user.email, name: user.name, role: existing.role, joinedAt: existing.created_at.toISOString() },
        change: 'unchanged',
      };
    }
    if (existing.role === 'owner' && input.role !== 'owner') {
      const owners = await db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM memberships WHERE org_id = $1 AND role = 'owner'`,
        [input.orgId]
      );
      if ((owners.rows[0]?.n ?? 0) <= 1) {
        throw errors.unprocessable('last_owner', 'An organization must keep at least one owner.');
      }
    }
    await db.query('UPDATE memberships SET role = $3 WHERE org_id = $1 AND user_id = $2', [input.orgId, user.id, input.role]);
    await recordEvent(db, {
      orgId: input.orgId,
      actorUserId: input.actorUserId,
      verb: 'organization.member_role_changed',
      subjectType: 'user',
      subjectId: user.id,
      payload: { from: existing.role, to: input.role },
    });
    return {
      member: { userId: user.id, email: user.email, name: user.name, role: input.role, joinedAt: existing.created_at.toISOString() },
      change: 'role_changed',
    };
  }

  const inserted = await db.query<{ created_at: Date }>(
    `INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, $3) RETURNING created_at`,
    [input.orgId, user.id, input.role]
  );
  await recordEvent(db, {
    orgId: input.orgId,
    actorUserId: input.actorUserId,
    verb: 'organization.member_added',
    subjectType: 'user',
    subjectId: user.id,
    payload: { role: input.role },
  });
  return {
    member: { userId: user.id, email: user.email, name: user.name, role: input.role, joinedAt: inserted.rows[0]!.created_at.toISOString() },
    change: 'added',
  };
}
