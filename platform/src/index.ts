import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './db/migrate.ts';
import { createPool } from './db/pool.ts';
import { createGitHubClient } from './modules/evidence/github.ts';
import { createAiProvider } from './modules/foundry/provider.ts';

const config = loadConfig();
const pool = createPool(config.databaseUrl, config.dbPoolMax);

const applied = await migrate(pool);
if (applied.length > 0) {
  console.log(JSON.stringify({ level: 'info', msg: 'migrations_applied', files: applied }));
}

const ai = createAiProvider(config);
const github = createGitHubClient({ token: config.githubToken });
const app = createApp({ pool, config, ai, github });

const server = app.listen(config.port, () => {
  console.log(
    JSON.stringify({
      level: 'info',
      msg: 'listening',
      port: config.port,
      aiProvider: ai.name,
      aiAvailable: ai.available,
    })
  );
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(JSON.stringify({ level: 'info', msg: 'shutdown', signal }));
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
