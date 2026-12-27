import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setupTestApp, type TestApp } from './helpers.ts';

describe('Helm — accounts, sessions, organizations, membership', () => {
  let app: TestApp;

  before(async () => {
    app = await setupTestApp();
  });

  after(async () => {
    await app.close();
  });

  test('register creates a user + bearer session; duplicate email 409; weak password 400', async () => {
    const email = `ada-${Date.now()}@test.local`;
    const created = await app.api('POST', '/api/v1/auth/register', {
      body: { email: email.toUpperCase(), name: 'Ada Founder', password: 'password-1234' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.tokenType, 'Bearer');
    assert.ok(typeof created.body.token === 'string' && created.body.token.length >= 40);
    assert.equal(created.body.user.email, email.toLowerCase());
    assert.equal(created.body.user.name, 'Ada Founder');
    assert.ok(!('password_hash' in created.body.user));
    assert.ok(!('passwordHash' in created.body.user));

    const dup = await app.api('POST', '/api/v1/auth/register', {
      body: { email, name: 'Ada Again', password: 'password-1234' },
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'email_taken');

    const weak = await app.api('POST', '/api/v1/auth/register', {
      body: { email: 'weak@test.local', name: 'Weak', password: 'short' },
    });
    assert.equal(weak.status, 400);
    assert.equal(weak.body.error.code, 'validation_failed');

    const unknownField = await app.api('POST', '/api/v1/auth/register', {
      body: { email: 'extra@test.local', name: 'Extra', password: 'password-1234', isAdmin: true },
    });
    assert.equal(unknownField.status, 400);
    assert.equal(unknownField.body.error.code, 'validation_failed');
  });

  test('login, /me, logout lifecycle', async () => {
    const user = await app.register('grace');
    const pwd = 'password-1234';

    const wrong = await app.api('POST', '/api/v1/auth/login', {
      body: { email: user.email, password: 'wrong-password' },
    });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.body.error.code, 'invalid_credentials');

    const noSuchUser = await app.api('POST', '/api/v1/auth/login', {
      body: { email: 'nobody@test.local', password: pwd },
    });
    assert.equal(noSuchUser.status, 401);
    assert.equal(noSuchUser.body.error.code, 'invalid_credentials');

    const ok = await app.api('POST', '/api/v1/auth/login', { body: { email: user.email, password: pwd } });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.id, user.userId);
    assert.notEqual(ok.body.token, user.token);

    const unauth = await app.api('GET', '/api/v1/me');
    assert.equal(unauth.status, 401);
    assert.equal(unauth.body.error.code, 'unauthenticated');

    const badToken = await app.api('GET', '/api/v1/me', { token: 'not-a-real-token' });
    assert.equal(badToken.status, 401);

    const me = await app.api('GET', '/api/v1/me', { token: ok.body.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.id, user.userId);
    assert.equal(me.body.user.email, user.email);
    assert.deepEqual(me.body.organizations, []);

    const logout = await app.api('POST', '/api/v1/auth/logout', { token: ok.body.token });
    assert.equal(logout.status, 200);
    assert.equal(logout.body.ok, true);

    const afterLogout = await app.api('GET', '/api/v1/me', { token: ok.body.token });
    assert.equal(afterLogout.status, 401);
  });

  test('organization creation: owner membership, slug rules, idempotency', async () => {
    const user = await app.register('linus');
    const slug = `acme-${Date.now()}`;
    const res = await app.api('POST', '/api/v1/orgs', {
      token: user.token,
      body: { name: 'Acme Labs', slug },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.organization.slug, slug);
    assert.equal(res.body.organization.name, 'Acme Labs');
    const orgId = res.body.organization.id;

    const dup = await app.api('POST', '/api/v1/orgs', {
      token: user.token,
      body: { name: 'Acme clone', slug },
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'slug_taken');

    const badSlug = await app.api('POST', '/api/v1/orgs', {
      token: user.token,
      body: { name: 'Bad', slug: 'Bad Slug!' },
    });
    assert.equal(badSlug.status, 400);

    const me = await app.api('GET', '/api/v1/me', { token: user.token });
    assert.equal(me.body.organizations.length, 1);
    assert.equal(me.body.organizations[0].id, orgId);
    assert.equal(me.body.organizations[0].role, 'owner');

    const members = await app.api('GET', `/api/v1/orgs/${orgId}/members`, { token: user.token });
    assert.equal(members.status, 200);
    assert.equal(members.body.members.length, 1);
    assert.equal(members.body.members[0].role, 'owner');
    assert.equal(members.body.members[0].userId, user.userId);
  });

  test('membership RBAC: add/change roles, self-role guard, last-owner guard, non-member 403', async () => {
    const owner = await app.register('owner');
    const org = await app.createOrg(owner.token);
    const orgId = org.id;

    const builder = await app.register('builder');
    const added = await app.addMember(owner.token, orgId, builder.email, 'builder');
    assert.equal(added.status, 201);
    assert.equal(added.body.change, 'added');
    assert.equal(added.body.member.role, 'builder');

    // Builder can read members but cannot manage them.
    const builderList = await app.api('GET', `/api/v1/orgs/${orgId}/members`, { token: builder.token });
    assert.equal(builderList.status, 200);
    const builderAdds = await app.addMember(builder.token, orgId, 'someone@test.local', 'builder');
    assert.equal(builderAdds.status, 403);
    assert.equal(builderAdds.body.error.code, 'forbidden');

    // Unknown email → 404.
    const ghost = await app.addMember(owner.token, orgId, 'ghost@test.local', 'builder');
    assert.equal(ghost.status, 404);
    assert.equal(ghost.body.error.code, 'not_found');

    // Same role again → unchanged 200.
    const again = await app.addMember(owner.token, orgId, builder.email, 'builder');
    assert.equal(again.status, 200);
    assert.equal(again.body.change, 'unchanged');

    // Owner cannot change their own role.
    const selfChange = await app.addMember(owner.token, orgId, owner.email, 'admin');
    assert.equal(selfChange.status, 422);
    assert.equal(selfChange.body.error.code, 'cannot_change_own_role');

    // Admin cannot demote the last owner.
    const admin = await app.register('admin');
    const adminAdded = await app.addMember(owner.token, orgId, admin.email, 'admin');
    assert.equal(adminAdded.status, 201);
    const demoteLast = await app.addMember(admin.token, orgId, owner.email, 'admin');
    assert.equal(demoteLast.status, 422);
    assert.equal(demoteLast.body.error.code, 'last_owner');

    // With a second owner, demotion is allowed.
    const promote = await app.addMember(owner.token, orgId, admin.email, 'owner');
    assert.equal(promote.status, 200);
    assert.equal(promote.body.change, 'role_changed');
    assert.equal(promote.body.member.role, 'owner');
    const demote = await app.addMember(admin.token, orgId, owner.email, 'admin');
    assert.equal(demote.status, 200);
    assert.equal(demote.body.change, 'role_changed');
    assert.equal(demote.body.member.role, 'admin');

    // Outsider sees 403 on a real org and 404 on an unknown one.
    const outsider = await app.register('outsider');
    const forbidden = await app.api('GET', `/api/v1/orgs/${orgId}/members`, { token: outsider.token });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.body.error.code, 'forbidden');
    const missing = await app.api('GET', '/api/v1/orgs/00000000-0000-4000-8000-000000000000/members', {
      token: outsider.token,
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, 'not_found');

    // Malformed uuid is a 400 validation error.
    const malformed = await app.api('GET', '/api/v1/orgs/not-a-uuid/members', { token: owner.token });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, 'validation_failed');
  });

  test('cookie auth (D16): HttpOnly attributes, Secure switching, CSRF enforcement, logout clearing, and bearer precedence', async () => {
    const parseSetCookies = (headers: Headers) => {
      const list = headers.getSetCookie();
      const map = new Map<string, string>();
      for (const raw of list) {
        const name = raw.split('=')[0]!.trim();
        map.set(name, raw);
      }
      return map;
    };
    const cookieValue = (raw: string) => decodeURIComponent(raw.slice(raw.indexOf('=') + 1).split(';')[0]!);

    // 1. Register sets sy_session (HttpOnly) and sy_csrf (JS-readable) matching session TTL & expiresAt.
    const email = `cookie-${Date.now()}@test.local`;
    const reg = await app.api('POST', '/api/v1/auth/register', {
      body: { email, name: 'Cookie User', password: 'password-1234' },
    });
    assert.equal(reg.status, 201);
    const regCookies = parseSetCookies(reg.headers);
    const regSessionRaw = regCookies.get('sy_session');
    const regCsrfRaw = regCookies.get('sy_csrf');
    assert.ok(regSessionRaw, 'sy_session cookie must be set on register');
    assert.ok(regCsrfRaw, 'sy_csrf cookie must be set on register');
    assert.match(regSessionRaw, /;\s*HttpOnly\b/i);
    assert.match(regSessionRaw, /;\s*SameSite=Lax\b/i);
    assert.match(regSessionRaw, /;\s*Path=\//i);
    assert.doesNotMatch(regSessionRaw, /;\s*Secure\b/i, 'plain local http must omit Secure');
    assert.doesNotMatch(regCsrfRaw, /;\s*HttpOnly\b/i, 'sy_csrf must be readable by console JS');
    assert.match(regCsrfRaw, /;\s*SameSite=Lax\b/i);
    assert.match(regCsrfRaw, /;\s*Path=\//i);
    const regSessionVal = cookieValue(regSessionRaw);
    const regCsrfVal = cookieValue(regCsrfRaw);
    assert.equal(regSessionVal, reg.body.token);
    assert.notEqual(regCsrfVal, regSessionVal, 'CSRF token must never equal the session token');
    const maxAgeMatch = /Max-Age=(\d+)/i.exec(regSessionRaw);
    assert.ok(maxAgeMatch, 'Max-Age must be present');
    const maxAge = Number(maxAgeMatch[1]);
    const expectedTtl = 30 * 24 * 60 * 60;
    assert.ok(maxAge <= expectedTtl && maxAge >= expectedTtl - 60, `unexpected Max-Age: ${maxAge}`);
    const expiresMatch = /Expires=([^;]+)/i.exec(regSessionRaw);
    assert.ok(expiresMatch, 'Expires must be present');
    const cookieExpiresMs = Date.parse(expiresMatch[1]!);
    const bodyExpiresMs = Date.parse(reg.body.expiresAt);
    assert.ok(Math.abs(cookieExpiresMs - bodyExpiresMs) < 2_000, 'cookie Expires must match response expiresAt');

    // 2. Login over HTTPS (X-Forwarded-Proto: https) sets Secure on both cookies.
    const loginHttps = await app.api('POST', '/api/v1/auth/login', {
      headers: { 'x-forwarded-proto': 'https' },
      body: { email, password: 'password-1234' },
    });
    assert.equal(loginHttps.status, 200);
    const loginCookies = parseSetCookies(loginHttps.headers);
    const sessionRaw = loginCookies.get('sy_session')!;
    const csrfRaw = loginCookies.get('sy_csrf')!;
    assert.match(sessionRaw, /;\s*HttpOnly\b/i);
    assert.match(sessionRaw, /;\s*Secure\b/i);
    assert.match(csrfRaw, /;\s*Secure\b/i);
    const sessionVal = cookieValue(sessionRaw);
    const csrfVal = cookieValue(csrfRaw);
    const cookieHeader = `sy_session=${encodeURIComponent(sessionVal)}; sy_csrf=${encodeURIComponent(csrfVal)}`;

    // 3. Cookie-only authenticated GET /api/v1/me succeeds.
    const me = await app.api('GET', '/api/v1/me', { headers: { cookie: cookieHeader } });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, email);

    // 4. Cookie-authenticated mutation without CSRF token → 403 csrf_invalid + x-request-id.
    const orgSlug = `cookie-org-${Date.now()}`;
    const noCsrf = await app.api('POST', '/api/v1/orgs', {
      headers: { cookie: cookieHeader },
      body: { name: 'Cookie Org', slug: orgSlug },
    });
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.body.error.code, 'csrf_invalid');
    assert.ok(noCsrf.headers.get('x-request-id'));

    // 5. Wrong CSRF token (including another session's token) → 403 csrf_invalid.
    const wrongCsrf = await app.api('POST', '/api/v1/orgs', {
      headers: { cookie: cookieHeader, 'x-csrf-token': regCsrfVal },
      body: { name: 'Cookie Org', slug: orgSlug },
    });
    assert.equal(wrongCsrf.status, 403);
    assert.equal(wrongCsrf.body.error.code, 'csrf_invalid');

    // 6. Valid CSRF token → succeeds.
    const withCsrf = await app.api('POST', '/api/v1/orgs', {
      headers: { cookie: cookieHeader, 'x-csrf-token': csrfVal },
      body: { name: 'Cookie Org', slug: orgSlug },
    });
    assert.equal(withCsrf.status, 201);
    assert.equal(withCsrf.body.organization.slug, orgSlug);

    // 7. Bearer regression: valid Bearer needs NO CSRF even when a session cookie is present.
    const bearerOrgSlug = `bearer-org-${Date.now()}`;
    const bearerWithCookie = await app.api('POST', '/api/v1/orgs', {
      token: reg.body.token,
      headers: { cookie: cookieHeader },
      body: { name: 'Bearer Org', slug: bearerOrgSlug },
    });
    assert.equal(bearerWithCookie.status, 201);

    // 8. Present-but-invalid Bearer ALWAYS → 401 even when a valid session cookie is present (protected and public).
    const invalidBearerProtected = await app.api('GET', '/api/v1/me', {
      token: 'invalid-bearer-token',
      headers: { cookie: cookieHeader },
    });
    assert.equal(invalidBearerProtected.status, 401);
    assert.equal(invalidBearerProtected.body.error.code, 'unauthenticated');

    const invalidBearerPublic = await app.api('GET', '/api/v1/meta', {
      token: 'invalid-bearer-token',
      headers: { cookie: cookieHeader },
    });
    assert.equal(invalidBearerPublic.status, 401);
    assert.equal(invalidBearerPublic.body.error.code, 'unauthenticated');

    // 9. Cookie logout without CSRF is refused; with CSRF clears cookies and revokes the session.
    const logoutNoCsrf = await app.api('POST', '/api/v1/auth/logout', {
      headers: { cookie: cookieHeader },
    });
    assert.equal(logoutNoCsrf.status, 403);
    assert.equal(logoutNoCsrf.body.error.code, 'csrf_invalid');

    const logoutOk = await app.api('POST', '/api/v1/auth/logout', {
      headers: { cookie: cookieHeader, 'x-csrf-token': csrfVal },
    });
    assert.equal(logoutOk.status, 200);
    assert.equal(logoutOk.body.ok, true);
    const cleared = parseSetCookies(logoutOk.headers);
    assert.match(cleared.get('sy_session') ?? '', /Max-Age=0/i);
    assert.match(cleared.get('sy_csrf') ?? '', /Max-Age=0/i);

    const afterLogout = await app.api('GET', '/api/v1/me', { headers: { cookie: cookieHeader } });
    assert.equal(afterLogout.status, 401);

    // 10. A stale/revoked session cookie does NOT block logging in again on public /auth/login.
    const relogin = await app.api('POST', '/api/v1/auth/login', {
      headers: { cookie: cookieHeader },
      body: { email, password: 'password-1234' },
    });
    assert.equal(relogin.status, 200);
  });
});
