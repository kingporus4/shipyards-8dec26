import { loadConfig } from '../config.ts';
import { createPool } from './pool.ts';
import { migrate } from './migrate.ts';

const pool = createPool(loadConfig().databaseUrl);
try {
  const applied = await migrate(pool);
  console.log(
    applied.length > 0
      ? `Applied migrations: ${applied.join(', ')}`
      : 'Database is up to date.'
  );
} finally {
  await pool.end();
}
