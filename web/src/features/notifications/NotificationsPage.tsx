import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check, CheckCheck, RefreshCw } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import {
  NOTIFICATION_KIND_LABEL,
  NOTIFICATION_KIND_TONE,
  describeNotification,
  errorMeta,
  notificationTarget,
} from '../../lib/describe.ts';
import { formatDateTime, relativeTime } from '../../lib/format.ts';
import type { NotificationItem } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { LiveIndicator, useLive, type LiveStatus } from '../../state/live.tsx';
import { useRevision } from '../../state/revision.tsx';
import { Link } from '../../state/router.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip, Dot } from '../../components/ui/Badge.tsx';
import { PageHeader } from '../../components/ui/PageHeader.tsx';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/States.tsx';
import { Tabs, type TabItem } from '../../components/ui/Tabs.tsx';
import { cn } from '../../components/ui/cn.ts';

export type NotificationFilter = 'all' | 'unread';

const PAGE_SIZE = 50;

export interface NotificationsViewProps {
  orgName: string;
  notifications: NotificationItem[];
  /** Unread rows across the whole inbox (not just the loaded page). */
  unreadCount: number;
  filter: NotificationFilter;
  nextBefore: number | null;
  /** First page (initial load, filter change or refresh) is in flight. */
  loading: boolean;
  loadingMore: boolean;
  error: ApiError | null;
  /** Row currently being marked read. */
  markingId: string | null;
  markingAll: boolean;
  liveStatus: LiveStatus;
  onFilterChange(filter: NotificationFilter): void;
  onRefresh(): void;
  onMarkRead(id: string): void;
  onMarkAllRead(): void;
  onLoadMore(): void;
}

/** The notification centre (`OD-38`, `OD-87`) — pure view, rendered by `NotificationsPage`. */
export function NotificationsView({
  orgName,
  notifications,
  unreadCount,
  filter,
  nextBefore,
  loading,
  loadingMore,
  error,
  markingId,
  markingAll,
  liveStatus,
  onFilterChange,
  onRefresh,
  onMarkRead,
  onMarkAllRead,
  onLoadMore,
}: NotificationsViewProps) {
  const hasItems = notifications.length > 0;
  const tabs: ReadonlyArray<TabItem<NotificationFilter>> = [
    { id: 'all', label: 'All' },
    { id: 'unread', label: 'Unread', count: unreadCount > 0 ? unreadCount : undefined, countTone: 'warn' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={orgName}
        title="Notifications"
        description="What needs you: reviews waiting for a decider, decisions on reviews you requested, and replies on your threads. This inbox is private to you."
        actions={
          <>
            <LiveIndicator status={liveStatus} className="mr-1" />
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw />}
              loading={loading && hasItems}
              onClick={onRefresh}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<CheckCheck />}
              loading={markingAll}
              disabled={unreadCount === 0 || (loading && !hasItems)}
              onClick={onMarkAllRead}
            >
              Mark all read
            </Button>
          </>
        }
      />

      <Tabs label="Notification filter" items={tabs} value={filter} onChange={onFilterChange} />

      {error && hasItems && (
        <p role="alert" className="text-[12px] text-danger">
          Showing the last loaded notifications — refresh failed: {error.message}
        </p>
      )}

      {loading && !hasItems ? (
        <NotificationSkeleton />
      ) : error && !hasItems ? (
        <ErrorState error={error} onRetry={onRefresh} />
      ) : !hasItems ? (
        filter === 'unread' ? (
          <EmptyState
            icon={<CheckCheck />}
            title="Inbox zero"
            description="Nothing unread. You’re caught up — new items appear here the moment they happen."
            action={
              <Button variant="secondary" size="sm" onClick={() => onFilterChange('all')}>
                View all notifications
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Bell />}
            title="Nothing needs you right now"
            description="Review requests you can decide, decisions on your reviews, and replies on your threads land here. This view updates live — no reload needed."
          />
        )
      ) : (
        <ul className="space-y-1.5" aria-label="Notifications">
          {notifications.map((n) => (
            <NotificationRow key={n.id} notification={n} marking={markingId === n.id} onMarkRead={onMarkRead} />
          ))}
        </ul>
      )}

      {nextBefore !== null && hasItems && (
        <div className="flex justify-center pt-1">
          <Button variant="secondary" size="sm" loading={loadingMore} onClick={onLoadMore}>
            Load older notifications
          </Button>
        </div>
      )}

      <p className="border-t border-line pt-4 text-[12px] leading-relaxed text-fg-subtle">
        ShipYards only tells you about work that needs you, and only about content you can already open. Views, reads and
        routine changes never notify anyone, and who read what is nobody else’s business. Updates arrive over one live
        connection and catch up after a reconnect.
      </p>
    </div>
  );
}

function NotificationRow({
  notification: n,
  marking,
  onMarkRead,
}: {
  notification: NotificationItem;
  marking: boolean;
  onMarkRead(id: string): void;
}) {
  const d = describeNotification(n);
  const target = notificationTarget(n);
  const unread = n.readAt === null;
  const kind = NOTIFICATION_KIND_LABEL[n.type] ?? 'Notification';
  const kindTone = NOTIFICATION_KIND_TONE[n.type] ?? 'neutral';

  return (
    <li
      data-notification-id={n.id}
      data-notification-type={n.type}
      data-unread={unread ? 'true' : 'false'}
      className={cn(
        'flex items-start gap-3 rounded-[8px] border px-3.5 py-3 transition-colors',
        unread ? 'border-line-strong bg-surface' : 'border-line bg-white/[0.015]'
      )}
    >
      <span className="mt-2 flex w-3 shrink-0 justify-center" aria-hidden="true">
        {unread ? <Dot tone={d.tone === 'neutral' ? 'warn' : d.tone} /> : <Check className="size-3 text-fg-subtle" />}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Chip tone={kindTone}>{kind}</Chip>
          {n.yardName && <span className="truncate text-[11.5px] text-fg-subtle">{n.yardName}</span>}
          <span className="text-[11.5px] text-fg-subtle" title={formatDateTime(n.createdAt)}>
            · {relativeTime(n.createdAt)}
          </span>
          {unread && <span className="sr-only">Unread</span>}
        </div>
        <p className="mt-1.5 text-[13.5px] font-medium leading-snug text-fg">
          {target ? (
            <Link
              to={target}
              className="rounded-[3px] decoration-line-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {d.title}
            </Link>
          ) : (
            d.title
          )}
        </p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-muted">{d.detail}</p>
      </div>

      <div className="flex shrink-0 items-center self-center">
        {unread ? (
          <Button
            variant="secondary"
            size="sm"
            icon={<Check />}
            loading={marking}
            aria-label={`Mark as read: ${d.title}`}
            onClick={() => onMarkRead(n.id)}
          >
            Mark read
          </Button>
        ) : (
          <span className="inline-flex items-center gap-1 font-mono text-[10.5px] uppercase leading-4 tracking-[0.1em] text-fg-subtle">
            <Check className="size-3" aria-hidden="true" /> Read
          </span>
        )}
      </div>
    </li>
  );
}

function NotificationSkeleton() {
  return (
    <div className="space-y-1.5" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="rounded-[8px] border border-line bg-surface px-3.5 py-3.5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="mt-2.5 h-4 w-2/3" />
          <Skeleton className="mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

export function NotificationsPage() {
  const { session, activeOrg } = useAuth();
  const { revision, bump } = useRevision();
  const { status: liveStatus } = useLive();
  const toast = useToast();
  const userId = session?.user.id ?? null;
  const orgId = activeOrg?.id ?? '';
  const orgName = activeOrg?.name ?? 'Workspace';

  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const seq = useRef(0);
  const lastOrg = useRef(orgId);

  const loadFirst = useCallback(() => {
    if (!userId || !orgId) return;
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    api
      .listNotifications({ orgId, unread: filter === 'unread' ? true : undefined, limit: PAGE_SIZE })
      .then((page) => {
        if (mine !== seq.current) return;
        setNotifications(page.notifications);
        setUnreadCount(page.unreadCount);
        setNextBefore(page.nextBefore);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (mine !== seq.current) return;
        setError(toApiError(err));
        setLoading(false);
      });
  }, [userId, orgId, filter]);

  useEffect(() => {
    if (lastOrg.current !== orgId) {
      lastOrg.current = orgId;
      setNotifications([]);
      setNextBefore(null);
      setUnreadCount(0);
      setError(null);
      setLoading(true);
    }
    loadFirst();
    return () => {
      seq.current += 1;
    };
  }, [loadFirst, revision, orgId]);

  function changeFilter(next: NotificationFilter) {
    if (next === filter) return;
    seq.current += 1;
    setFilter(next);
    setNotifications([]);
    setNextBefore(null);
    setError(null);
    setLoading(true);
  }

  async function loadMore() {
    if (nextBefore === null || loadingMore || !orgId) return;
    const mine = seq.current;
    setLoadingMore(true);
    try {
      const page = await api.listNotifications({
        orgId,
        unread: filter === 'unread' ? true : undefined,
        limit: PAGE_SIZE,
        before: nextBefore,
      });
      if (mine !== seq.current) return;
      setNotifications((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...page.notifications.filter((n) => !seen.has(n.id))];
      });
      setUnreadCount(page.unreadCount);
      setNextBefore(page.nextBefore);
    } catch (err) {
      const e = toApiError(err);
      toast.error('Couldn’t load older notifications', e.message, errorMeta(e));
    } finally {
      setLoadingMore(false);
    }
  }

  async function markRead(id: string) {
    if (markingId || markingAll) return;
    const wasUnread = notifications.some((n) => n.id === id && n.readAt === null);
    setMarkingId(id);
    try {
      const { notification } = await api.markNotificationRead(id);
      setNotifications((prev) =>
        filter === 'unread' ? prev.filter((n) => n.id !== id) : prev.map((n) => (n.id === id ? notification : n))
      );
      if (wasUnread) setUnreadCount((c) => Math.max(0, c - 1));
      bump();
    } catch (err) {
      const e = toApiError(err);
      toast.error('Couldn’t mark as read', e.message, errorMeta(e));
    } finally {
      setMarkingId(null);
    }
  }

  async function markAllRead() {
    if (markingAll || !orgId) return;
    setMarkingAll(true);
    try {
      const result = await api.markAllNotificationsRead(orgId);
      const now = new Date().toISOString();
      setUnreadCount(result.unreadCount);
      if (filter === 'unread') {
        setNotifications([]);
        setNextBefore(null);
      } else {
        setNotifications((prev) => prev.map((n) => (n.readAt === null ? { ...n, readAt: now } : n)));
      }
      if (result.updated > 0) {
        toast.success('Inbox cleared', `${result.updated} notification${result.updated === 1 ? '' : 's'} marked as read.`);
      } else {
        toast.info('Nothing unread', 'Every notification is already marked as read.');
      }
      bump();
    } catch (err) {
      const e = toApiError(err);
      toast.error('Couldn’t mark all as read', e.message, errorMeta(e));
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <NotificationsView
      orgName={orgName}
      notifications={notifications}
      unreadCount={unreadCount}
      filter={filter}
      nextBefore={nextBefore}
      loading={loading}
      loadingMore={loadingMore}
      error={error}
      markingId={markingId}
      markingAll={markingAll}
      liveStatus={liveStatus}
      onFilterChange={changeFilter}
      onRefresh={loadFirst}
      onMarkRead={(id) => void markRead(id)}
      onMarkAllRead={() => void markAllRead()}
      onLoadMore={() => void loadMore()}
    />
  );
}
