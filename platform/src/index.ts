import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './db/migrate.ts';
import { createPool } from './db/pool.ts';
import { createGitHubClient } from './modules/evidence/github.ts';
import { createProviderRouter } from './modules/foundry/routing.ts';
import { RunWorker } from './modules/foundry/worker.ts';

const config = loadConfig();
const pool = createPool(config.databaseUrl, config.dbPoolMax);

const applied = await migrate(pool);
if (applied.length > 0) {
  console.log(JSON.stringify({ level: 'info', msg: 'migrations_applied', files: applied }));
}

const ai = createProviderRouter(config);
const github = createGitHubClient({ token: config.githubToken });
const worker = new RunWorker({
  pool,
  ai,
  pollMs: config.runWorkerPollMs,
  concurrency: config.runWorkerConcurrency,
  timeoutMs: config.aiRunTimeoutMs,
});
const app = createApp({ pool, config, ai, github, worker });

if (config.runWorker) {
  // Reconciles runs orphaned by a previous process before the first request is served.
  await worker.start();
} else {
  console.log(JSON.stringify({ level: 'info', msg: 'run_worker_disabled' }));
}

const server = app.listen(config.port, () => {
  console.log(
    JSON.stringify({
      level: 'info',
      msg: 'listening',
      port: config.port,
      aiProvider: ai.name,
      aiAvailable: ai.available,
      runWorker: config.runWorker,
    })
  );
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(JSON.stringify({ level: 'info', msg: 'shutdown', signal }));
  server.close(() => {
    worker
      .stop()
      .catch(() => undefined)
      .finally(() => pool.end().finally(() => process.exit(0)));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
