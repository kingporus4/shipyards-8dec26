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

// ---------------------------------------------------------------------------
// Yard lifecycle (OD-29). Hand-set for now; deployment-driven transitions
// arrive with layer 6 and replace the triggers, not the stored states.
// ---------------------------------------------------------------------------

export const YARD_STATUSES = ['in_dry_dock', 'launched', 'refitting'] as const;
export type YardStatus = (typeof YARD_STATUSES)[number];

export function isYardStatus(value: unknown): value is YardStatus {
  return typeof value === 'string' && (YARD_STATUSES as readonly string[]).includes(value);
}

const YARD_TRANSITIONS: Record<YardStatus, readonly YardStatus[]> = {
  in_dry_dock: ['launched'],
  launched: ['refitting'],
  refitting: ['launched'],
};

/**
 * Statuses a yard may move to from `from`. in_dry_dock → launched → refitting → launched:
 * a yard never returns to dry dock once launched.
 */
export function allowedNextYardStatuses(from: YardStatus): YardStatus[] {
  return [...YARD_TRANSITIONS[from]];
}
