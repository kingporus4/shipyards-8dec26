import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NotificationsView, type NotificationsViewProps } from '../src/features/notifications/NotificationsPage.tsx';
import { LiveIndicator } from '../src/state/live.tsx';
import { ApiError, api } from '../src/lib/api.ts';
import {
  NOTIFICATION_KIND_LABEL,
  describeNotification,
  notificationTarget,
} from '../src/lib/describe.ts';
import type { NotificationItem, NotificationType } from '../src/lib/types.ts';
import { RouterProvider } from '../src/state/router.tsx';

const origFetch = globalThis.fetch;
const origDocument = (globalThis as { document?: unknown }).document;
const origWindow = (globalThis as { window?: unknown }).window;

function stubWindow(pathname = '/app/notifications') {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { pathname, search: '' } } });
}

function setMockCookie(cookie: string) {
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { cookie } });
}

afterEach(() => {
  globalThis.fetch = origFetch;
  if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else Object.defineProperty(globalThis, 'document', { configurable: true, value: origDocument });
  if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
  else Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
});

function notification(overrides: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: 'n-1',
    seq: 1,
    orgId: 'org-1',
    yardId: 'yard-1',
    yardName: 'Harbor Ops',
    type: 'review.requested',
    subjectType: 'review',
    subjectId: 'rev-1',
    title: 'Schema review',
    actorUserId: 'user-builder',
    actorName: 'Ada Builder',
    readAt: null,
    createdAt: '2026-12-27T09:00:00.000Z',
    ...overrides,
  };
}

describe('describeNotification', () => {
  const types: NotificationType[] = [
    'review.requested',
    'review.approved',
    'review.changes_requested',
    'review.comment_added',
    'thread.comment_added',
    'thread.resolved',
    'allocation.requested',
    'allocation.approved',
    'allocation.rejected',
  ];

  it('has a label and actor-first copy for every known type', () => {
    for (const type of types) {
      assert.ok(NOTIFICATION_KIND_LABEL[type], `label for ${type}`);
      const d = describeNotification(notification({ type }));
      assert.match(d.title, /Ada Builder/, `${type} names the actor`);
      assert.match(d.detail, /“Schema review”/, `${type} names the subject`);
      assert.match(d.detail, /in Harbor Ops/, `${type} names the yard`);
      assert.ok(['neutral', 'ok', 'warn'].includes(d.tone));
    }
  });

  it('reads as distinct sentences per event', () => {
    const copy = (type: NotificationType) => describeNotification(notification({ type }));
    assert.equal(copy('review.requested').title, 'Ada Builder requested a review');
    assert.match(copy('review.requested').detail, /waiting for a decider/);
    assert.equal(copy('review.approved').title, 'Ada Builder approved your review');
    assert.equal(copy('review.approved').tone, 'ok');
    assert.equal(copy('review.changes_requested').title, 'Ada Builder requested changes');
    assert.equal(copy('review.comment_added').title, 'Ada Builder commented on your review');
    assert.equal(copy('thread.comment_added').title, 'Ada Builder replied to your thread');
    assert.equal(copy('thread.resolved').title, 'Ada Builder resolved your thread');
    assert.equal(copy('thread.resolved').tone, 'ok');
    assert.equal(copy('allocation.requested').title, 'Ada Builder requested more allocation capacity');
    assert.match(copy('allocation.requested').detail, /waiting for a supervisor to decide/);
    assert.equal(copy('allocation.requested').tone, 'warn');
    assert.equal(copy('allocation.approved').title, 'Ada Builder approved your allocation request');
    assert.match(copy('allocation.approved').detail, /is approved./);
    assert.equal(copy('allocation.approved').tone, 'ok');
    assert.equal(copy('allocation.rejected').title, 'Ada Builder declined your allocation request');
    assert.match(copy('allocation.rejected').detail, /was not approved./);
    assert.equal(copy('allocation.rejected').tone, 'warn');
    assert.equal(NOTIFICATION_KIND_LABEL['allocation.requested'], 'Capacity request');
    assert.equal(NOTIFICATION_KIND_LABEL['allocation.approved'], 'Capacity approved');
    assert.equal(NOTIFICATION_KIND_LABEL['allocation.rejected'], 'Capacity declined');
  });

  it('degrades gracefully when the actor, yard or title is missing', () => {
    const bare = describeNotification(
      notification({ type: 'thread.comment_added', actorName: null, yardName: null, title: '' })
    );
    assert.equal(bare.title, 'Someone replied to your thread');
    assert.match(bare.detail, /an item/);
    assert.doesNotMatch(bare.detail, / in /);
  });
});

describe('notificationTarget', () => {
  it('sends review notifications to the Yard reviews tab, threads to threads and allocation to allocation', () => {
    assert.equal(notificationTarget({ yardId: 'yard-9', subjectType: 'review' }), '/app/yards/yard-9?tab=reviews');
    assert.equal(notificationTarget({ yardId: 'yard-9', subjectType: 'thread' }), '/app/yards/yard-9?tab=threads');
    assert.equal(
      notificationTarget({ yardId: 'yard-9', subjectType: 'allocation_request' }),
      '/app/yards/yard-9?tab=allocation'
    );
  });

  it('returns null when the subject has no yard', () => {
    assert.equal(notificationTarget({ yardId: null, subjectType: 'review' }), null);
  });
});

describe('NotificationsView (SSR)', () => {
  function render(overrides: Partial<NotificationsViewProps> = {}): string {
    stubWindow();
    const props: NotificationsViewProps = {
      orgName: 'Harbor Collective',
      notifications: [],
      unreadCount: 0,
      filter: 'all',
      nextBefore: null,
      loading: false,
      loadingMore: false,
      error: null,
      markingId: null,
      markingAll: false,
      liveStatus: 'live',
      onFilterChange: () => {},
      onRefresh: () => {},
      onMarkRead: () => {},
      onMarkAllRead: () => {},
      onLoadMore: () => {},
      ...overrides,
    };
    return renderToStaticMarkup(createElement(RouterProvider, null, createElement(NotificationsView, props)));
  }

  it('shows the live indicator and an empty inbox that explains what lands here', () => {
    const html = render();
    assert.match(html, /data-live-status="live"/);
    assert.match(html, />Live</);
    assert.match(html, /Nothing needs you right now/);
    assert.match(html, /updates live — no reload needed/);
    // Nothing to clear → "Mark all read" is disabled.
    assert.match(html, /Mark all read/);
    assert.match(html, /<button[^>]*disabled=""[^>]*>[\s\S]*?Mark all read/);
    assert.doesNotMatch(html, /Load older notifications/);
  });

  it('shows a skeleton while the first page loads, then the error state if it fails', () => {
    const loading = render({ loading: true, liveStatus: 'connecting' });
    assert.match(loading, /data-live-status="connecting"/);
    assert.doesNotMatch(loading, /Nothing needs you right now/);
    assert.doesNotMatch(loading, /aria-label="Notifications"/);
    assert.doesNotMatch(loading, />Mark read</);

    const failed = render({ error: new ApiError(503, 'unavailable', 'The service is restarting.') });
    assert.match(failed, /role="alert"/);
    assert.match(failed, /Try again/);
    assert.match(failed, /The service is restarting\./);
    assert.doesNotMatch(failed, /Nothing needs you right now/);
  });

  it('distinguishes the unread-filter empty state and offers a way back to all', () => {
    const html = render({ filter: 'unread', unreadCount: 0 });
    assert.match(html, /Inbox zero/);
    assert.match(html, /caught up/);
    assert.match(html, /View all notifications/);
    assert.doesNotMatch(html, /Nothing needs you right now/);
  });

  it('renders unread rows with a Mark read action and read rows with a Read marker', () => {
    const html = render({
      notifications: [
        notification(),
        notification({
          id: 'n-2',
          seq: 2,
          type: 'thread.resolved',
          subjectType: 'thread',
          subjectId: 'th-1',
          title: 'Signed URLs?',
          readAt: '2026-12-27T10:00:00.000Z',
        }),
      ],
      unreadCount: 1,
    });
    assert.match(html, /data-notification-id="n-1"/);
    assert.match(html, /data-notification-type="review.requested"/);
    assert.match(html, /data-unread="true"/);
    assert.match(html, /data-unread="false"/);
    assert.match(html, /href="\/app\/yards\/yard-1\?tab=reviews"/);
    assert.match(html, /href="\/app\/yards\/yard-1\?tab=threads"/);
    assert.match(html, /Review requested/);
    assert.match(html, /Thread resolved/);
    assert.match(html, /Ada Builder requested a review/);
    assert.match(html, /Ada Builder resolved your thread/);
    // Exactly one unread row → exactly one Mark read button.
    assert.equal(html.match(/>Mark read</g)?.length, 1);
    assert.match(html, /aria-label="Mark as read: Ada Builder requested a review"/);
    assert.match(html, /Unread/);
    // The unread tab carries the count; "Mark all read" is enabled.
    assert.match(html, /Unread[\s\S]*?1/);
    assert.doesNotMatch(html, /<button[^>]*disabled=""[^>]*>[\s\S]*?Mark all read/);
  });

  it('shows busy state while a single row or the whole inbox is being marked read', () => {
    const single = render({ notifications: [notification()], unreadCount: 1, markingId: 'n-1' });
    assert.match(single, /aria-busy="true"/);
    assert.match(single, /<button[^>]*disabled=""[^>]*aria-label="Mark as read: Ada Builder requested a review"/);

    const all = render({ notifications: [notification()], unreadCount: 1, markingAll: true });
    assert.match(all, /<button[^>]*disabled=""[^>]*aria-busy="true"[^>]*>[\s\S]*?Mark all read/);
  });

  it('keeps loaded rows visible when a refresh fails, and shows the load-more control only with a cursor', () => {
    const withError = render({
      notifications: [notification()],
      unreadCount: 1,
      error: new ApiError(0, 'network_error', 'Could not reach the ShipYards platform.'),
    });
    assert.match(withError, /Showing the last loaded notifications — refresh failed/);
    assert.match(withError, /data-notification-id="n-1"/);
    assert.doesNotMatch(withError, /Load older notifications/);

    const more = render({ notifications: [notification()], unreadCount: 1, nextBefore: 17, loadingMore: true });
    assert.match(more, /Load older notifications/);
    assert.match(more, /<button[^>]*disabled=""[^>]*aria-busy="true"[^>]*>[\s\S]*?Load older notifications/);
  });

  it('reports reconnecting streams honestly', () => {
    const html = render({ liveStatus: 'reconnecting' });
    assert.match(html, /data-live-status="reconnecting"/);
    assert.match(html, /Reconnecting…/);
  });
});

describe('LiveIndicator (SSR)', () => {
  it('renders one status label per state', () => {
    const live = renderToStaticMarkup(createElement(LiveIndicator, { status: 'live' }));
    assert.match(live, /data-live-status="live"/);
    assert.match(live, />Live</);
    const reconnecting = renderToStaticMarkup(createElement(LiveIndicator, { status: 'reconnecting' }));
    assert.match(reconnecting, /data-live-status="reconnecting"/);
    assert.match(reconnecting, /Reconnecting…/);
    const offline = renderToStaticMarkup(createElement(LiveIndicator, { status: 'offline', label: 'Live updates off' }));
    assert.match(offline, /data-live-status="offline"/);
    assert.match(offline, /Live updates off/);
    assert.match(offline, /title="/);
  });
});

describe('notifications api client (M2.4)', () => {
  it('lists with filters as a GET and parses the inbox page', async () => {
    setMockCookie('sy_csrf=csrf-123');
    let seenUrl = '';
    let seenInit: RequestInit | undefined;
    const page = { notifications: [notification()], unreadCount: 1, nextBefore: 12 };
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(input);
      seenInit = init;
      return new Response(JSON.stringify(page), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const result = await api.listNotifications({ orgId: 'org-1', unread: true, limit: 20, before: 42 });
    assert.equal(seenUrl, '/api/v1/notifications?orgId=org-1&unread=true&limit=20&before=42');
    assert.equal(seenInit?.method, 'GET');
    assert.equal(seenInit?.credentials, 'same-origin');
    const headers = seenInit?.headers as Record<string, string>;
    assert.equal(headers['x-csrf-token'], undefined, 'reads never carry the CSRF header');
    assert.equal(result.unreadCount, 1);
    assert.equal(result.notifications[0]?.id, 'n-1');
    assert.equal(result.nextBefore, 12);

    await api.listNotifications();
    assert.equal(seenUrl, '/api/v1/notifications', 'no query string when no options are given');
  });

  it('marks one notification read with the CSRF header and no body', async () => {
    setMockCookie('sy_csrf=csrf-123');
    let seenUrl = '';
    let seenInit: RequestInit | undefined;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(input);
      seenInit = init;
      return new Response(JSON.stringify({ notification: notification({ readAt: '2026-12-27T11:00:00.000Z' }) }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const { notification: read } = await api.markNotificationRead('n-1');
    assert.equal(seenUrl, '/api/v1/notifications/n-1/read');
    assert.equal(seenInit?.method, 'POST');
    assert.equal(seenInit?.body, undefined);
    const headers = seenInit?.headers as Record<string, string>;
    assert.equal(headers['x-csrf-token'], 'csrf-123');
    assert.equal(read.readAt, '2026-12-27T11:00:00.000Z');
  });

  it('marks all read scoped to the org, and unscoped with an empty body', async () => {
    setMockCookie('sy_csrf=csrf-123');
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seen.push({ url: String(input), init });
      return new Response(JSON.stringify({ updated: 3, unreadCount: 0 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const scoped = await api.markAllNotificationsRead('org-1');
    assert.equal(scoped.updated, 3);
    assert.equal(scoped.unreadCount, 0);
    assert.equal(seen[0]?.url, '/api/v1/notifications/read-all');
    assert.equal(seen[0]?.init?.method, 'POST');
    assert.equal(seen[0]?.init?.body, JSON.stringify({ orgId: 'org-1' }));
    assert.equal((seen[0]?.init?.headers as Record<string, string>)['x-csrf-token'], 'csrf-123');

    await api.markAllNotificationsRead();
    assert.equal(seen[1]?.init?.body, '{}');
  });

  it('builds the two SSE stream URLs', () => {
    assert.equal(api.notificationStreamUrl(), '/api/v1/notifications/stream');
    assert.equal(api.yardStreamUrl('yard-1'), '/api/v1/yards/yard-1/stream');
  });

  it('surfaces a refused stream subscription as an ApiError', async () => {
    setMockCookie('sy_csrf=csrf-123');
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: { code: 'forbidden', message: 'You are not a member of this organization.' } }),
        { status: 403, headers: { 'content-type': 'application/json', 'x-request-id': 'req-403' } }
      )) as typeof fetch;

    await assert.rejects(
      () => api.listNotifications({ orgId: 'org-1' }),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 403);
        assert.equal(err.code, 'forbidden');
        assert.equal(err.requestId, 'req-403');
        return true;
      }
    );
  });
});
