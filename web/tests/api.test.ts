import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, api, setForbiddenHandler, setUnauthorizedHandler } from '../src/lib/api.ts';

const origFetch = globalThis.fetch;
const origDocument = (globalThis as { document?: unknown }).document;

function setMockCookie(cookie: string) {
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { cookie },
  });
}

afterEach(() => {
  globalThis.fetch = origFetch;
  setUnauthorizedHandler(null);
  setForbiddenHandler(null);
  if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else Object.defineProperty(globalThis, 'document', { configurable: true, value: origDocument });
});

describe('api client', () => {
  it('sends credentials same-origin without CSRF or Authorization on GET', async () => {
    setMockCookie('sy_csrf=csrf-123');
    let seenUrl = '';
    let seenInit: RequestInit | undefined;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(input);
      seenInit = init;
      return new Response(JSON.stringify({ status: 'ok', db: { ok: true, latencyMs: 1 } }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-get-1234' },
      });
    }) as typeof fetch;

    const health = await api.health();
    assert.equal(health.status, 'ok');
    assert.equal(seenUrl, '/api/health');
    assert.equal(seenInit?.method, 'GET');
    assert.equal(seenInit?.credentials, 'same-origin');
    const headers = seenInit?.headers as Record<string, string>;
    assert.equal(headers['x-csrf-token'], undefined);
    assert.equal(headers['authorization'], undefined);
  });

  it('attaches x-csrf-token and JSON content-type on mutations with same-origin credentials', async () => {
    setMockCookie('sy_csrf=csrf-xyz');
    let seenInit: RequestInit | undefined;

    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      seenInit = init;
      return new Response(JSON.stringify({ deliverable: { id: 'd1', version: 4 } }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-mut-5678' },
      });
    }) as typeof fetch;

    await api.changeDeliverableStatus('d1', 'verified', 3);
    assert.equal(seenInit?.method, 'POST');
    assert.equal(seenInit?.credentials, 'same-origin');
    assert.equal(seenInit?.body, JSON.stringify({ to: 'verified', expectedVersion: 3 }));
    const headers = seenInit?.headers as Record<string, string>;
    assert.equal(headers['x-csrf-token'], 'csrf-xyz');
    assert.equal(headers['content-type'], 'application/json');
    assert.equal(headers['authorization'], undefined);
  });

  it('maps non-2xx responses into ApiError with code, message, details, and requestId', async () => {
    setMockCookie('sy_csrf=csrf-xyz');
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'version_conflict',
            message: 'Deliverable changed on the server.',
            details: { expectedVersion: 3, currentVersion: 4 },
          },
        }),
        {
          status: 409,
          headers: { 'content-type': 'application/json', 'x-request-id': '691e3467-aaaa-bbbb' },
        }
      )) as typeof fetch;

    await assert.rejects(
      () => api.changeDeliverableStatus('d1', 'verified', 3),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 409);
        assert.equal(err.code, 'version_conflict');
        assert.equal(err.message, 'Deliverable changed on the server.');
        assert.equal(err.requestId, '691e3467-aaaa-bbbb');
        assert.deepEqual(err.details, { expectedVersion: 3, currentVersion: 4 });
        assert.equal(err.isNetwork, false);
        return true;
      }
    );
  });

  it('maps transport failures to status 0 network_error', async () => {
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      () => api.health(),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 0);
        assert.equal(err.code, 'network_error');
        assert.equal(err.isNetwork, true);
        assert.equal(err.requestId, null);
        return true;
      }
    );
  });

  it('calls unauthorized handler on 401 except when skipAuthHandler is set', async () => {
    let calls = 0;
    setUnauthorizedHandler(() => {
      calls += 1;
    });

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } }), {
        status: 401,
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-401' },
      })) as typeof fetch;

    await assert.rejects(() => api.me({ skipAuthHandler: true }), ApiError);
    assert.equal(calls, 0);

    await assert.rejects(() => api.me(), ApiError);
    assert.equal(calls, 1);
  });

  it('calls forbidden handler on 403 so role state refreshes, and not on 404 or 409', async () => {
    let calls = 0;
    setForbiddenHandler(() => {
      calls += 1;
    });

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { code: 'not_found', message: 'Missing.' } }), { status: 404 })) as typeof fetch;
    await assert.rejects(() => api.yardDetail('missing'), ApiError);
    assert.equal(calls, 0);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { code: 'forbidden', message: 'Builder required.' } }), { status: 403 })) as typeof fetch;
    await assert.rejects(() => api.changeDeliverableStatus('d1', 'executing', 1), ApiError);
    assert.equal(calls, 1);

    await assert.rejects(() => api.changeDeliverableStatus('d1', 'executing', 1, ), ApiError);
    assert.equal(calls, 2);
  });
});
