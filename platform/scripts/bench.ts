import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import autocannon from 'autocannon';
import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BENCH_DB_URL =
  process.env.BENCH_DATABASE_URL ?? 'postgres://shipyards:shipyards@127.0.0.1:54329/shipyards_bench';
const CONNECTIONS = Number(process.env.BENCH_CONNECTIONS ?? 16);
const DURATION_SEC = Number(process.env.BENCH_DURATION ?? 4);
const BENCH_MODE: 'strict' | 'smoke' =
  (process.env.BENCH_MODE ?? 'strict').toLowerCase() === 'smoke' ? 'smoke' : 'strict';
// Run lifecycle (M3.1): a non-zero stub delay simulates a slow AI provider so
// the run benches can show request latency is unaffected by how long a run takes.
const AI_STUB_DELAY_MS = process.env.BENCH_AI_STUB_DELAY_MS ?? '0';

// autocannon reports p97.5 rather than p95; p97.5 is a strictly harder gate,
// so passing it proves the p95 target holds.
const GET_P975_TARGET_MS = 20;
const MUTATION_P975_TARGET_MS = 50;

async function ensureDatabase(url: string): Promise<void> {
  const target = new URL(url);
  const name = target.pathname.replace(/^\//, '');
  if (!/^[a-z0-9_]+$/i.test(name)) throw new Error(`Refusing odd bench database name: ${name}`);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (exists.rowCount === 0) await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }
}

async function resetBenchDatabase(): Promise<void> {
  const pool = createPool(BENCH_DB_URL, 2);
  try {
    await migrate(pool);
    await pool.query(
      `TRUNCATE TABLE idempotency_keys, notifications, handovers, allocation_requests, allocations, events, evidence, approvals, agent_runs, stages, deliverables,
         thread_comments, threads, document_versions, documents, review_comments, reviews, decisions,
         yards, memberships, sessions, organizations, users RESTART IDENTITY CASCADE`
    );
  } finally {
    await pool.end();
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close(() => resolve(port));
    });
  });
}

interface ServerProc {
  child: ChildProcess;
  baseUrl: string;
  stop(): Promise<void>;
}

async function startServer(): Promise<ServerProc> {
  const port = await freePort();
  const tsxCli = path.join(ROOT, 'node_modules/tsx/dist/cli.mjs');
  const child = spawn(process.execPath, [tsxCli, path.join(ROOT, 'src/index.ts')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: BENCH_DB_URL,
      AI_PROVIDER: 'stub',
      GEMINI_API_KEY: '',
      LOG_REQUESTS: 'false',
      AUTH_RATE_LIMIT_PER_MIN: '1000000',
      AI_RATE_LIMIT_PER_MIN: '1000000',
      AI_STUB_DELAY_MS,
      RUN_WORKER_POLL_MS: '30',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout?.on('data', (d: Buffer) => (logs += d.toString()));
  child.stderr?.on('data', (d: Buffer) => (logs += d.toString()));

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`Server exited early (${child.exitCode}):\n${logs}`);
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) break;
    } catch {
      // not listening yet
    }
    if (Date.now() > deadline) {
      child.kill('SIGKILL');
      throw new Error(`Server did not become healthy in 20s:\n${logs}`);
    }
    await delay(150);
  }

  return {
    child,
    baseUrl,
    async stop() {
      if (child.exitCode !== null) return;
      const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
      child.kill('SIGTERM');
      await Promise.race([exited, delay(3000)]);
      if (child.exitCode === null) child.kill('SIGKILL');
    },
  };
}

interface BenchSpec {
  name: string;
  method: 'GET' | 'POST' | 'PUT';
  path?: string;
  body?: unknown;
  /** Round-robin request set, used to spread writes across independent yards. */
  variants?: Array<{ path: string; body: unknown }>;
  kind: 'get' | 'mutation';
}

async function main(): Promise<void> {
  await ensureDatabase(BENCH_DB_URL);
  await resetBenchDatabase();

  const server = await startServer();
  const { baseUrl } = server;

  async function call<T = any>(method: string, path: string, token: string | null, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as T;
    if (res.status >= 400) throw new Error(`Seed ${method} ${path} → ${res.status}: ${JSON.stringify(json)}`);
    return json;
  }

  try {
    // ---- seed a realistic yard through the real API -------------------------
    const auth = await call<{ token: string; user: { id: string } }>('POST', '/api/v1/auth/register', null, {
      email: 'bench@shipyards.local',
      name: 'Bench User',
      password: 'password-1234',
    });
    const token = auth.token;
    const ownerUserId = auth.user.id;
    const { organization } = await call('POST', '/api/v1/orgs', token, { name: 'Bench Org', slug: 'bench-org' });
    // Strict runs can issue thousands of creates, and each yard holds at most
    // 500 active deliverables by design. 40 yards keep a full run an order of
    // magnitude below that cap; the read benches still sample the first 8.
    const WRITE_POOL_SIZE = 40;
    const yards: Array<{ id: string }> = [];
    for (let y = 0; y < WRITE_POOL_SIZE; y += 1) {
      const { yard } = await call('POST', `/api/v1/orgs/${organization.id}/yards`, token, {
        name: y === 0 ? 'Bench Yard' : `Bench Yard ${y + 1}`,
        productBrief: 'Seeded for the performance harness.',
      });
      yards.push(yard);
    }
    const yard = yards[0]!;

    for (let d = 0; d < 4; d += 1) {
      const { deliverable } = await call('POST', `/api/v1/yards/${yard.id}/deliverables`, token, {
        title: `Bench deliverable ${d + 1}`,
        contract: {
          domainConstraint: 'Within bench scope',
          architecturalBoundary: 'Bench module only',
          definitionOfDone: 'All stages complete',
        },
        stages: [{ title: 'Design' }, { title: 'Build' }, { title: 'Test' }, { title: 'Ship' }],
      });
      for (const stage of deliverable.stages.slice(0, d === 0 ? 4 : 2)) {
        await call('POST', `/api/v1/stages/${stage.id}/complete`, token, { completed: true });
      }
      if (d === 0) {
        await call('POST', `/api/v1/deliverables/${deliverable.id}/status`, token, { to: 'executing' });
        await call('POST', `/api/v1/deliverables/${deliverable.id}/status`, token, { to: 'checks_passing' });
      }
    }

    // Wardroom work objects on the read Yard: threads, documents, decisions, reviews.
    const seededThread = await call<{ thread: { id: string } }>('POST', `/api/v1/yards/${yard.id}/threads`, token, {
      title: 'Bench thread seed',
      body: 'Seeded so the threads list bench has rows to read.',
    });
    for (let t = 0; t < 2; t += 1) {
      await call('POST', `/api/v1/threads/${seededThread.thread.id}/comments`, token, {
        body: `Bench comment ${t + 1}`,
      });
    }
    for (const kind of ['requirements', 'architecture', 'runbook']) {
      await call('POST', `/api/v1/yards/${yard.id}/documents`, token, {
        title: `Bench ${kind} document`,
        kind,
        body: `Seeded ${kind} body for the bench.`,
      });
    }
    const firstDecision = await call<{ decision: { id: string } }>(
      'POST',
      `/api/v1/yards/${yard.id}/decisions`,
      token,
      { title: 'Bench decision one', rationale: 'Seeded decision for the bench list.', threadId: seededThread.thread.id }
    );
    await call('POST', `/api/v1/yards/${yard.id}/decisions`, token, {
      title: 'Bench decision two',
      rationale: 'Supersedes the first seeded decision.',
      supersedesId: firstDecision.decision.id,
    });
    const seededReview = await call<{ review: { id: string } }>('POST', `/api/v1/yards/${yard.id}/reviews`, token, {
      title: 'Bench review seed',
      summary: 'Seeded review for the bench list.',
    });
    await call('POST', `/api/v1/reviews/${seededReview.review.id}/comments`, token, { body: 'Bench review comment' });

    // Handover (M2.5): one generated handover so list and detail have rows to read.
    const seededHandover = await call<{ handover: { id: string } }>('POST', `/api/v1/yards/${yard.id}/handovers`, token, {
      note: 'Seeded handover for the bench.',
    });

    // Allocation (M2.6): a yard budget far above stub usage (stub tokens are 0) so
    // the state read has a budget row and admission never refuses in the bench.
    await call('PUT', `/api/v1/yards/${yard.id}/allocations`, token, { scope: 'yard', limitTokens: 500000001 });

    // Run lifecycle (M3.1): queue one draft run and wait for the worker to finish
    // it, so the run status read has a terminal run to return.
    const seededRun = await call<{ run: { id: string } }>('POST', `/api/v1/yards/${yard.id}/agent-runs`, token, {
      mode: 'draft-deliverable',
      prompt: 'Bench status seed',
    });
    // Assignment depth (M3.2, OD-47): one approval per connection is too little
    // to spread 16 connections over, so seed a small pool of pending approvals
    // (one per run) for the assign bench to round-robin across.
    const runIds = [seededRun.run.id];
    for (let r = 2; r <= 8; r += 1) {
      const extra = await call<{ run: { id: string } }>('POST', `/api/v1/yards/${yard.id}/agent-runs`, token, {
        mode: 'draft-deliverable',
        prompt: `Bench approval seed ${r}`,
      });
      runIds.push(extra.run.id);
    }
    const runDeadline = Date.now() + 20_000;
    const approvalByRun = new Map<string, string>();
    while (approvalByRun.size < runIds.length) {
      for (const runId of runIds) {
        if (approvalByRun.has(runId)) continue;
        const status = await call<{ run: { status: string }; approval?: { id: string } }>(
          'GET',
          `/api/v1/agent-runs/${runId}`,
          token
        );
        if (['succeeded', 'failed', 'cancelled'].includes(status.run.status)) {
          if (!status.approval) throw new Error(`Seeded run ${runId} produced no pending approval (${status.run.status})`);
          approvalByRun.set(runId, status.approval.id);
        }
      }
      if (approvalByRun.size < runIds.length) {
        if (Date.now() > runDeadline) throw new Error('Seeded agent runs did not reach a terminal status in 20s');
        await delay(50);
      }
    }
    const seededApprovalIds = runIds.map((id) => approvalByRun.get(id)!);

    // Notifications (M2.4): a supervisor requests a review so the bench user's inbox has a row to read.
    const supervisorAuth = await call<{ token: string; user: { id: string } }>('POST', '/api/v1/auth/register', null, {
      email: 'bench-supervisor@shipyards.local',
      name: 'Bench Supervisor',
      password: 'password-1234',
    });
    const supervisorUserId = supervisorAuth.user.id;
    await call('POST', `/api/v1/orgs/${organization.id}/members`, token, {
      email: 'bench-supervisor@shipyards.local',
      role: 'supervisor',
    });
    await call('POST', `/api/v1/yards/${yard.id}/reviews`, supervisorAuth.token, {
      title: 'Bench live review',
      summary: 'Seeds a notification for the bench inbox.',
    });

    // Repository connection (M4.1): the bench has no network, so the pinned
    // snapshot row is written directly; the two repository GET benches read it.
    const BENCH_SHA = '0000000000000000000000000000000000000000';
    const seedPool = createPool(BENCH_DB_URL, 1);
    try {
      await seedPool.query(
        `INSERT INTO repository_connections
           (org_id, yard_id, provider, repo, html_url, default_branch, is_private, paths, snapshot_ref, snapshot, snapshot_at, connected_by)
         VALUES ($1, $2, 'github', $3, $4, 'main', false, $5, $6, $7::jsonb, now(), $8)`,
        [
          organization.id,
          yard.id,
          'bench/shop',
          'https://github.com/bench/shop',
          ['README.md'],
          BENCH_SHA,
          JSON.stringify({
            ref: BENCH_SHA,
            refKind: 'commit',
            htmlUrl: `https://github.com/bench/shop/tree/${BENCH_SHA}`,
            commit: {
              sha: BENCH_SHA,
              shortSha: '0000000',
              message: 'Bench snapshot',
              author: 'bench',
              date: '2026-12-31T00:00:00Z',
              url: null,
            },
            files: [{ path: 'README.md', sha: null, bytes: 18, truncated: false, content: '# Bench repository' }],
            missing: [],
            unread: [],
            omitted: [],
            totalBytes: 18,
            fetchedAt: '2026-12-31T00:00:00Z',
          }),
          ownerUserId,
        ]
      );
    } finally {
      await seedPool.end();
    }

    const benches: BenchSpec[] = [
      { name: 'health', method: 'GET', path: '/api/health', kind: 'get' },
      { name: 'me', method: 'GET', path: '/api/v1/me', kind: 'get' },
      { name: 'yards list', method: 'GET', path: `/api/v1/orgs/${organization.id}/yards`, kind: 'get' },
      { name: 'yard detail', method: 'GET', path: `/api/v1/yards/${yard.id}`, kind: 'get' },
      { name: 'logbook page', method: 'GET', path: `/api/v1/yards/${yard.id}/logbook?limit=50`, kind: 'get' },
      { name: 'org logbook', method: 'GET', path: `/api/v1/orgs/${organization.id}/logbook?limit=50`, kind: 'get' },
      { name: 'approvals list', method: 'GET', path: `/api/v1/orgs/${organization.id}/approvals`, kind: 'get' },
      { name: 'autonomy table', method: 'GET', path: '/api/v1/autonomy', kind: 'get' },
      { name: 'context contracts', method: 'GET', path: '/api/v1/context-contracts', kind: 'get' },
      { name: 'providers list', method: 'GET', path: '/api/v1/providers', kind: 'get' },
      { name: 'evaluations list', method: 'GET', path: `/api/v1/orgs/${organization.id}/evaluations`, kind: 'get' },
      { name: 'agent installs', method: 'GET', path: `/api/v1/yards/${yard.id}/agent-installs`, kind: 'get' },
      { name: 'repository get', method: 'GET', path: `/api/v1/yards/${yard.id}/repository`, kind: 'get' },
      { name: 'repository context', method: 'GET', path: `/api/v1/yards/${yard.id}/repository/context`, kind: 'get' },
      { name: 'agent run status', method: 'GET', path: `/api/v1/agent-runs/${seededRun.run.id}`, kind: 'get' },
      { name: 'threads list', method: 'GET', path: `/api/v1/yards/${yard.id}/threads?limit=50`, kind: 'get' },
      { name: 'documents list', method: 'GET', path: `/api/v1/yards/${yard.id}/documents?limit=50`, kind: 'get' },
      { name: 'decisions list', method: 'GET', path: `/api/v1/yards/${yard.id}/decisions?limit=50`, kind: 'get' },
      { name: 'reviews list', method: 'GET', path: `/api/v1/yards/${yard.id}/reviews?limit=50`, kind: 'get' },
      { name: 'handovers list', method: 'GET', path: `/api/v1/yards/${yard.id}/handovers?limit=20`, kind: 'get' },
      { name: 'handover detail', method: 'GET', path: `/api/v1/handovers/${seededHandover.handover.id}`, kind: 'get' },
      { name: 'allocation state', method: 'GET', path: `/api/v1/yards/${yard.id}/allocations`, kind: 'get' },
      { name: 'allocation requests', method: 'GET', path: `/api/v1/yards/${yard.id}/allocation-requests?limit=100`, kind: 'get' },
      { name: 'notifications list', method: 'GET', path: '/api/v1/notifications?limit=50', kind: 'get' },
      {
        // Writes are spread round-robin over independent yards, because a
        // single yard serialises deliverable creates on its row lock by design.
        name: 'create deliverable',
        method: 'POST',
        variants: yards.map((y) => ({
          path: `/api/v1/yards/${y.id}/deliverables`,
          body: {
            title: 'Bench write',
            contract: {
              domainConstraint: 'Within bench scope',
              architecturalBoundary: 'Bench module only',
              definitionOfDone: 'All stages complete',
            },
            stages: [{ title: 'Step' }],
          },
        })),
        kind: 'mutation',
      },
      {
        name: 'create thread',
        method: 'POST',
        variants: yards.map((y) => ({
          path: `/api/v1/yards/${y.id}/threads`,
          body: { title: 'Bench thread', body: 'Bench thread body' },
        })),
        kind: 'mutation',
      },
      {
        name: 'draft agent run',
        method: 'POST',
        variants: yards.map((y) => ({
          path: `/api/v1/yards/${y.id}/agent-runs`,
          body: { mode: 'draft-deliverable', prompt: 'Bench draft deliverable' },
        })),
        kind: 'mutation',
      },
      {
        name: 'generate handover',
        method: 'POST',
        variants: yards.map((y) => ({
          path: `/api/v1/yards/${y.id}/handovers`,
          body: { note: 'Bench handover note' },
        })),
        kind: 'mutation',
      },
      {
        // One budget per yard: the first PUT on each yard creates it (201); later
        // PUTs repeat the same limit and take the same-limit no-op path (200, no event).
        name: 'set allocation',
        method: 'PUT',
        variants: yards.map((y, i) => ({
          path: `/api/v1/yards/${y.id}/allocations`,
          body: { scope: 'yard', limitTokens: i % 2 === 0 ? 500000001 : 500000002 },
        })),
        kind: 'mutation',
      },
      {
        name: 'read notifications',
        method: 'POST',
        path: '/api/v1/notifications/read-all',
        body: {},
        kind: 'mutation',
      },
      {
        // Assignment depth (M3.2, OD-47): flip each seeded pending approval between
        // the owner and the supervisor; both are eligible deciders, so every call
        // takes the real update + approval.assigned event path and never 4xx.
        // Writes are spread round-robin over the seeded approvals so 16 connections
        // do not all queue on one approval row lock.
        name: 'assign approval',
        method: 'POST',
        variants: seededApprovalIds.flatMap((approvalId) => [
          { path: `/api/v1/approvals/${approvalId}/assign`, body: { assigneeId: supervisorUserId } },
          { path: `/api/v1/approvals/${approvalId}/assign`, body: { assigneeId: ownerUserId } },
        ]),
        kind: 'mutation',
      },
    ];

    console.log(
      `ShipYards Platform bench (${BENCH_MODE} mode) — server in its own process, ${CONNECTIONS} connections, ${DURATION_SEC}s per endpoint, real Postgres, stub AI (simulated run time ${AI_STUB_DELAY_MS} ms)`
    );
    console.log(
      `${'METHOD'.padEnd(6)} ${'ENDPOINT'.padEnd(20)} ${'REQ/S'.padStart(7)} ${'P50'.padStart(8)} ${'P97.5'.padStart(8)} ${'P99'.padStart(8)} ${'ERR'.padStart(4)}  GATE`
    );

    const failures: string[] = [];
    for (const b of benches) {
      const headers: Record<string, string> = { authorization: `Bearer ${token}` };
      let acOpts: Parameters<typeof autocannon>[0];
      if (b.variants) {
        headers['content-type'] = 'application/json';
        acOpts = {
          url: baseUrl,
          method: b.method,
          headers,
          requests: b.variants.map((v) => ({ path: v.path, body: JSON.stringify(v.body) })),
          connections: CONNECTIONS,
          duration: DURATION_SEC,
        };
      } else {
        let body: string | undefined;
        if (b.body !== undefined) {
          body = JSON.stringify(b.body);
          headers['content-type'] = 'application/json';
        }
        acOpts = {
          url: `${baseUrl}${b.path}`,
          method: b.method,
          headers,
          body,
          connections: CONNECTIONS,
          duration: DURATION_SEC,
        };
      }
      const res = await autocannon(acOpts);
      const target = b.kind === 'get' ? GET_P975_TARGET_MS : MUTATION_P975_TARGET_MS;
      const p975 = res.latency.p97_5;
      const errs = res.errors + res.timeouts + res.resets;
      const ok =
        BENCH_MODE === 'smoke'
          ? res.non2xx === 0 && errs === 0
          : res.non2xx === 0 && errs === 0 && p975 <= target;
      if (!ok) {
        const latencyNote = BENCH_MODE === 'smoke' ? `host target ≤${target}ms` : `target ≤${target}ms`;
        failures.push(
          `${b.method} ${b.name}: p97.5=${p975}ms (${latencyNote}), non2xx=${res.non2xx}, errors=${res.errors}, timeouts=${res.timeouts}, resets=${res.resets}`
        );
      }
      const gateLabel =
        BENCH_MODE === 'smoke'
          ? `${ok ? 'PASS' : 'FAIL'} (smoke; host target ≤${target}ms)`
          : `${ok ? 'PASS' : 'FAIL'} (≤${target}ms p97.5)`;
      console.log(
        `${b.method.padEnd(6)} ${b.name.padEnd(20)} ${res.requests.average.toFixed(0).padStart(7)} ${`${res.latency.p50.toFixed(1)}ms`.padStart(8)} ${`${p975.toFixed(1)}ms`.padStart(8)} ${`${res.latency.p99.toFixed(1)}ms`.padStart(8)} ${String(res.non2xx + errs).padStart(4)}  ${gateLabel}`
      );
    }

    if (failures.length > 0) {
      console.error('\nBENCH FAIL');
      for (const f of failures) console.error(`  - ${f}`);
      process.exitCode = 1;
    } else if (BENCH_MODE === 'smoke') {
      console.log('\nBENCH PASS (smoke mode) — zero errors and zero non-2xx responses; latency targets are enforced on host runs.');
    } else {
      console.log('\nBENCH PASS — every endpoint is inside its latency target with zero errors and zero non-2xx responses.');
    }
  } finally {
    await server.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
