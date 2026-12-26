export const DELIVERABLE_STATUSES = ['scoped', 'executing', 'checks_passing', 'verified'] as const;
export type DeliverableStatus = (typeof DELIVERABLE_STATUSES)[number];

export function isDeliverableStatus(value: unknown): value is DeliverableStatus {
  return typeof value === 'string' && (DELIVERABLE_STATUSES as readonly string[]).includes(value);
}

/** The only status a deliverable may move to next. Forward-only, one step at a time. */
export function nextStatus(from: DeliverableStatus): DeliverableStatus | null {
  const index = DELIVERABLE_STATUSES.indexOf(from);
  return index >= 0 && index < DELIVERABLE_STATUSES.length - 1
    ? DELIVERABLE_STATUSES[index + 1]!
    : null;
}
