import type pg from 'pg';
import type { Config } from './config.ts';
import type { GitHubClient } from './modules/evidence/github.ts';
import type { AiProvider } from './modules/foundry/provider.ts';

export interface AppDeps {
  pool: pg.Pool;
  config: Config;
  ai: AiProvider;
  github: GitHubClient;
}
