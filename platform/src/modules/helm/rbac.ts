import type { Queryable } from '../../db/pool.ts';
import { errors } from '../../http/errors.ts';

export const ORG_ROLES = ['owner', 'admin', 'supervisor', 'builder', 'reviewer'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

const RANK: Record<OrgRole, number> = {
  owner: 4,
  admin: 3,
  supervisor: 2,
  builder: 1,
  reviewer: 0,
};

export function isOrgRole(value: unknown): value is OrgRole {
  return typeof value === 'string' && (ORG_ROLES as readonly string[]).includes(value);
}

export function roleAtLeast(role: OrgRole, min: OrgRole): boolean {
  return RANK[role] >= RANK[min];
}

/**
 * Verifies the user belongs to the organization with at least `min` role.
 * Returns the member's role. 404 if the org doesn't exist, 403 if not permitted.
 */
export async function assertOrgRole(
  db: Queryable,
  orgId: string,
  userId: string,
  min: OrgRole
): Promise<OrgRole> {
  const res = await db.query<{ role: OrgRole | null }>(
    `SELECT m.role
     FROM organizations o
     LEFT JOIN memberships m ON m.org_id = o.id AND m.user_id = $2
     WHERE o.id = $1`,
    [orgId, userId]
  );
  if (res.rowCount === 0) throw errors.notFound('Organization');
  const role = res.rows[0]?.role;
  if (!role) throw errors.forbidden('You are not a member of this organization.');
  if (!roleAtLeast(role, min)) {
    throw errors.forbidden(`This action requires the ${min} role or higher.`);
  }
  return role;
}
