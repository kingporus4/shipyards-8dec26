import type { ReactNode } from 'react';
import { describeEvent, type EventDescription, type Tone } from '../../lib/describe.ts';
import { formatDate, formatDateTime, formatTime } from '../../lib/format.ts';
import type { LogbookEvent, Member } from '../../lib/types.ts';
import { Skeleton } from '../../components/ui/States.tsx';
import { cn } from '../../components/ui/cn.ts';

const DOT: Record<Tone, string> = {
  neutral: 'bg-fg-subtle',
  ok: 'bg-ok',
  warn: 'bg-warn',
  danger: 'bg-danger',
};

export interface TimelineProps {
  events: LogbookEvent[];
  members: Member[];
  /** Turns an event into a title/detail/tone sentence. Defaults to `describeEvent`. */
  describe?: (event: LogbookEvent) => EventDescription;
  /** Optional scope marker shown after the actor, e.g. the event's Yard. */
  renderChip?: (event: LogbookEvent) => ReactNode;
}

/** Day-grouped Logbook timeline shared by the Yard Logbook tab and the organization Logbook. */
export function Timeline({ events, members, describe = describeEvent, renderChip }: TimelineProps) {
  const groups = groupByDay(events);
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.label}>
          <h3 className="mono-label mb-3 text-fg-subtle">{g.label}</h3>
          <ol className="ml-[5px] space-y-0 border-l border-line">
            {g.items.map((ev) => (
              <TimelineRow key={ev.id} event={ev} members={members} describe={describe} renderChip={renderChip} />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

export function TimelineSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="mt-1.5 size-2 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

function TimelineRow({
  event,
  members,
  describe,
  renderChip,
}: {
  event: LogbookEvent;
  members: Member[];
  describe: (event: LogbookEvent) => EventDescription;
  renderChip?: (event: LogbookEvent) => ReactNode;
}) {
  const d = describe(event);
  const chip = renderChip?.(event);
  return (
    <li className="relative pb-4 pl-5 last:pb-0">
      <span
        aria-hidden="true"
        className={cn('absolute -left-[4.5px] top-[5px] size-2 rounded-full ring-4 ring-ink', DOT[d.tone])}
      />
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className={cn('text-[13px] font-medium leading-snug', d.tone === 'danger' ? 'text-danger' : 'text-fg')}>
          {d.title}
        </p>
        <time
          className="shrink-0 font-mono text-[10.5px] text-fg-subtle"
          dateTime={event.createdAt}
          title={formatDateTime(event.createdAt)}
        >
          {formatTime(event.createdAt)}
        </time>
      </div>
      {d.detail && <p className="mt-0.5 break-words text-[12.5px] leading-relaxed text-fg-muted">{d.detail}</p>}
      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] text-fg-subtle">
        <span>{actorLabel(event, members)}</span>
        {chip && (
          <>
            <span aria-hidden="true">·</span>
            {chip}
          </>
        )}
      </p>
    </li>
  );
}

function actorLabel(event: LogbookEvent, members: Member[]): string {
  if (event.actorAgentSlug) return `${event.actorAgentSlug} · agent`;
  if (event.actorUserId) {
    const member = members.find((m) => m.userId === event.actorUserId);
    return member ? member.name : 'A member';
  }
  return 'System';
}

interface DayGroup {
  key: string;
  label: string;
  items: LogbookEvent[];
}

function groupByDay(events: LogbookEvent[]): DayGroup[] {
  const now = new Date();
  const todayKey = now.toDateString();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toDateString();
  const groups: DayGroup[] = [];
  for (const ev of events) {
    const date = new Date(ev.createdAt);
    const key = Number.isNaN(date.getTime()) ? 'unknown' : date.toDateString();
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      const label =
        key === todayKey ? 'Today' : key === yesterday ? 'Yesterday' : Number.isNaN(date.getTime()) ? 'Undated' : formatDate(ev.createdAt);
      group = { key, label, items: [] };
      groups.push(group);
    }
    group.items.push(ev);
  }
  return groups;
}
