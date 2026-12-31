import type pg from 'pg';
import type { Config } from './config.ts';
import type { GitHubClient } from './modules/evidence/github.ts';
import type { ProviderRouter } from './modules/foundry/routing.ts';
import type { RunWorker } from './modules/foundry/worker.ts';

export interface AppDeps {
  pool: pg.Pool;
  config: Config;
  ai: ProviderRouter;
  github: GitHubClient;
  worker: RunWorker;
}
