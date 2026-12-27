import path from 'node:path';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import EmbeddedPostgres from 'embedded-postgres';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, '.pgdata');
const PORT = Number(process.env.PG_PORT ?? 54329);
const USER = 'shipyards';
const PASSWORD = 'shipyards';
const DATABASES = ['shipyards', 'shipyards_test'];

function resolvePgCtl(): string {
  const exe = process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl';
  const epScope = path.join(ROOT, 'node_modules/@embedded-postgres');
  const preferred = path.join(epScope, `${process.platform}-${process.arch}`, 'native/bin', exe);
  if (fs.existsSync(preferred)) return preferred;
  if (fs.existsSync(epScope)) {
    for (const entry of fs.readdirSync(epScope)) {
      const candidate = path.join(epScope, entry, 'native/bin', exe);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return exe;
}

const dbUrl = (db = 'postgres') =>
  `postgres://${USER}:${PASSWORD}@127.0.0.1:${PORT}/${db}`;

async function probe(): Promise<boolean> {
  const client = new pg.Client({ connectionString: dbUrl(), connectionTimeoutMillis: 1500 });
  try {
    await client.connect();
    await client.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function start(): Promise<void> {
  if (await probe()) {
    console.log(`Postgres already running on 127.0.0.1:${PORT}`);
    return;
  }
  const ep = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    port: PORT,
    user: USER,
    password: PASSWORD,
    persistent: true,
    authMethod: 'password',
    onLog: (msg: string) => {
      if (process.env.DB_DEBUG) console.log('[pg]', msg);
    },
    onError: (err: unknown) => console.error('[pg]', err),
  });

  if (!fs.existsSync(DATA_DIR)) {
    console.log('Initialising PostgreSQL cluster in .pgdata …');
    await ep.initialise();
  }
  await ep.start();
  for (const db of DATABASES) {
    try {
      await ep.createDatabase(db);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== '42P04') throw err; // duplicate_database
    }
  }
  console.log(`Postgres ready: ${dbUrl('shipyards')}`);

  const shutdown = async () => {
    try {
      await ep.stop();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  // Serve mode: keep the cluster process alive until signalled.
  await new Promise<void>(() => {});
}

function stop(): void {
  if (!fs.existsSync(DATA_DIR)) {
    console.log('No local cluster found.');
    return;
  }
  const result = spawnSync(
    resolvePgCtl(),
    ['stop', '-D', DATA_DIR, '-m', 'fast'],
    { encoding: 'utf8' }
  );
  if (result.status === 0) {
    console.log('Postgres stopped.');
  } else {
    console.error('pg_ctl stop failed:', (result.stderr || result.stdout || '').trim());
    process.exitCode = 1;
  }
}

async function status(): Promise<void> {
  const up = await probe();
  console.log(up ? `Postgres is up on 127.0.0.1:${PORT}` : 'Postgres is down');
  process.exitCode = up ? 0 : 1;
}

const command = process.argv[2] ?? 'start';
if (command === 'start') await start();
else if (command === 'stop') stop();
else if (command === 'status') await status();
else {
  console.error('Usage: tsx scripts/db.ts <start|stop|status>');
  process.exitCode = 1;
}
