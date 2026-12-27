import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as session from '../src/lib/session.ts';

const origDocument = (globalThis as { document?: unknown }).document;
const origWindow = (globalThis as { window?: unknown }).window;

function setMockDocument(cookie: string | (() => string)) {
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: typeof cookie === 'function' ? { get cookie() { return cookie(); } } : { cookie },
  });
}

function setMockWindow(localStorage: { removeItem(key: string): void }) {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage },
  });
}

afterEach(() => {
  if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else Object.defineProperty(globalThis, 'document', { configurable: true, value: origDocument });

  if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
  else Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
});

describe('session helpers', () => {
  it('reads and decodes the sy_csrf cookie when present', () => {
    setMockDocument('other=abc; sy_csrf=token%20with%3Dpad; theme=dark');
    assert.equal(session.getCsrfToken(), 'token with=pad');
  });

  it('returns null when sy_csrf is missing, empty, or document throws', () => {
    setMockDocument('other=abc');
    assert.equal(session.getCsrfToken(), null);

    setMockDocument('sy_csrf=');
    assert.equal(session.getCsrfToken(), null);

    setMockDocument(() => {
      throw new Error('cookies blocked');
    });
    assert.equal(session.getCsrfToken(), null);
  });

  it('clears the legacy pre-D16 localStorage key and tolerates storage errors', () => {
    const removed: string[] = [];
    setMockWindow({
      removeItem(key: string) {
        removed.push(key);
      },
    });
    session.clearLegacyStoredSession();
    assert.deepEqual(removed, ['shipyards.session.v1']);

    setMockWindow({
      removeItem() {
        throw new Error('SecurityError');
      },
    });
    assert.doesNotThrow(() => session.clearLegacyStoredSession());
  });

  it('exports no session-token persistence helpers (D16 cookie-only invariant)', () => {
    const exportNames = Object.keys(session).sort();
    assert.deepEqual(exportNames, ['CSRF_COOKIE_NAME', 'clearLegacyStoredSession', 'getCsrfToken']);
    assert.equal(session.CSRF_COOKIE_NAME, 'sy_csrf');
  });
});
