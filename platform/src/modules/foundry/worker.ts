import type pg from 'pg';
import { withTransaction } from '../../db/pool.ts';
import { recordEvent } from '../logbook/service.ts';
import { recordRunEvaluation } from './evaluation.ts';
import type { ProviderRouter } from './routing.ts';
import {
  executeRun,
  mapRun,
  type AgentRun,
  type ClaimedRun,
  type RunAbortReason,
  type RunRow,
} from './service.ts';

export const WORKER_LOST_MESSAGE = 'The worker stopped before this run finished. Start a new run.';

export interface RunWorkerOptions {
  pool: pg.Pool;
  ai: ProviderRouter;
  pollMs: number;
  concurrency: number;
  timeoutMs: number;
  log?: (entry: Record<string, unknown>) => void;
}

interface ActiveRun {
  controller: AbortController;
  reason: RunAbortReason | null;
  done: Promise<void>;
}

/**
 * Marks every run left `running` by a previous worker as failed `worker_lost`
 * and records one `agent_run.failed` event per run in the same transaction.
 * Called when the worker starts, before it claims anything.
 */
export async function reconcileOrphanedRuns(pool: pg.Pool): Promise<AgentRun[]> {
  return withTransaction(pool, async (client) => {
    const res = await client.query<ClaimedRun>(
      `WITH orphans AS (
         UPDATE agent_runs
         SET status = 'failed', error_code = 'worker_lost', error = $1, finished_at = now()
         WHERE status = 'running'
         RETURNING *
       )
       SELECT o.*, y.org_id FROM orphans o JOIN yards y ON y.id = o.yard_id`,
      [WORKER_LOST_MESSAGE]
    );
    const out: AgentRun[] = [];
    for (const row of res.rows) {
      await recordEvent(client, {
        orgId: row.org_id,
        yardId: row.yard_id,
        actorUserId: row.requested_by,
        actorAgentSlug: row.agent_slug,
        verb: 'agent_run.failed',
        subjectType: 'agent_run',
        subjectId: row.id,
        payload: {
          mode: row.mode,
          agentSlug: row.agent_slug,
          errorCode: 'worker_lost',
          error: WORKER_LOST_MESSAGE,
        },
      });
      const orphan = mapRun(row);
      await recordRunEvaluation(client, { orgId: row.org_id, run: orphan, outcome: 'failed', errorCode: 'worker_lost' });
      out.push(orphan);
    }
    return out;
  });
}

/** Atomically claims the oldest queued run (any other worker skips it via SKIP LOCKED). */
async function claimNext(pool: pg.Pool): Promise<ClaimedRun | null> {
  const res = await pool.query<ClaimedRun>(
    `WITH next AS (
       SELECT id FROM agent_runs
       WHERE status = 'queued'
       ORDER BY created_at, id
       LIMIT 1
       FOR UPDATE SKIP LOCKED
     )
     UPDATE agent_runs r
     SET status = 'running', started_at = now()
     FROM next, yards y
     WHERE r.id = next.id AND y.id = r.yard_id
     RETURNING r.*, y.org_id`
  );
  return res.rows[0] ?? null;
}

/**
 * The in-process run worker (OD-41): claims queued agent runs from Postgres,
 * runs them outside any request with a hard timeout (OD-48), and records the
 * outcome. One worker per server process; claiming is safe across processes.
 */
export class RunWorker {
  private active = new Map<string, ActiveRun>();
  private timer: NodeJS.Timeout | null = null;
  private started = false;
  private stopped = true;
  private ticking = false;

  constructor(private readonly opts: RunWorkerOptions) {}

  /** Reconciles orphaned runs, then begins claiming queued ones. */
  async start(): Promise<{ reconciled: number }> {
    if (this.started) return { reconciled: 0 };
    this.started = true;
    this.stopped = false;
    const orphans = await reconcileOrphanedRuns(this.opts.pool);
    if (orphans.length > 0) {
      this.log({ msg: 'run_worker_reconciled', count: orphans.length, runIds: orphans.map((o) => o.id) });
    }
    this.schedule(0);
    return { reconciled: orphans.length };
  }

  /** Wakes the loop so a freshly queued run is claimed without waiting for the poll interval. */
  kick(): void {
    if (this.stopped) return;
    this.schedule(0);
  }

  /** Aborts an in-flight provider call in this process (the DB cancel is already written). */
  abort(runId: string, reason: RunAbortReason = 'cancelled'): void {
    const active = this.active.get(runId);
    if (!active || active.reason) return;
    active.reason = reason;
    active.controller.abort();
  }

  /** Graceful stop: no new claims; in-flight runs are aborted and recorded failed `worker_shutdown`. */
  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.clearTimer();
    for (const active of this.active.values()) {
      if (!active.reason) {
        active.reason = 'shutdown';
        active.controller.abort();
      }
    }
    await Promise.allSettled([...this.active.values()].map((a) => a.done));
  }

  /**
   * Simulates a crash: stops claiming and abandons in-flight runs without writing
   * anything, leaving their rows `running` for the next start to reconcile.
   */
  halt(): void {
    this.stopped = true;
    this.clearTimer();
    for (const active of this.active.values()) {
      if (!active.reason) {
        active.reason = 'halted';
        active.controller.abort();
      }
    }
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, delayMs);
    this.timer.unref?.();
  }

  private async tick(): Promise<void> {
    if (this.stopped || this.ticking) return;
    this.ticking = true;
    try {
      while (!this.stopped && this.active.size < this.opts.concurrency) {
        const claimed = await claimNext(this.opts.pool);
        if (!claimed) break;
        this.launch(claimed);
      }
    } catch (err) {
      this.log({ msg: 'run_worker_tick_error', error: err instanceof Error ? err.message : String(err) });
    } finally {
      this.ticking = false;
      if (!this.stopped) this.schedule(this.opts.pollMs);
    }
  }

  private launch(row: ClaimedRun): void {
    const controller = new AbortController();
    const active: ActiveRun = { controller, reason: null, done: Promise.resolve() };
    this.active.set(row.id, active);
    const timer = setTimeout(() => {
      if (active.reason) return;
      active.reason = 'timeout';
      controller.abort();
    }, this.opts.timeoutMs);
    timer.unref?.();
    active.done = executeRun(
      { pool: this.opts.pool, ai: this.opts.ai, timeoutMs: this.opts.timeoutMs },
      row,
      { signal: controller.signal, reason: () => active.reason }
    )
      .then(() => undefined)
      .catch((err) => {
        this.log({
          msg: 'run_worker_execution_error',
          runId: row.id,
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        clearTimeout(timer);
        this.active.delete(row.id);
        if (!this.stopped) this.schedule(0);
      });
  }

  private log(entry: Record<string, unknown>): void {
    if (this.opts.log) this.opts.log(entry);
    else console.log(JSON.stringify({ level: 'info', ...entry }));
  }
}
