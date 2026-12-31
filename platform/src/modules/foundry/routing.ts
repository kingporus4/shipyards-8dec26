import type { Config } from '../../config.ts';
import { AppError } from '../../http/errors.ts';
import {
  AGENT_MODES,
  GeminiProvider,
  OpenAiProvider,
  StubProvider,
  type AgentMode,
  type AiProvider,
  type AiRunInput,
  type AiRunOptions,
  type AiRunOutput,
  type FetchLike,
} from './provider.ts';

/**
 * Provider routing and approved-provider list (M3.5, OD-45 — builder default).
 *
 * Every task class (agent mode) is routed to the first provider in its route
 * order that is both approved in this catalog and configured in the
 * deployment. Only `AI_PROVIDER=stub` ever routes to the deterministic stub;
 * external routing never falls back to it.
 */

export interface ProviderCatalogEntry {
  slug: string;
  label: string;
  kind: 'external' | 'stub';
  approved: boolean;
  /** What makes the provider configured in a deployment. */
  requires: string;
}

export const PROVIDER_CATALOG: readonly ProviderCatalogEntry[] = [
  { slug: 'gemini', label: 'Google Gemini', kind: 'external', approved: true, requires: 'GEMINI_API_KEY' },
  { slug: 'openai', label: 'OpenAI', kind: 'external', approved: true, requires: 'OPENAI_API_KEY' },
  { slug: 'stub', label: 'Deterministic stub', kind: 'stub', approved: true, requires: 'AI_PROVIDER=stub' },
];

export const DEFAULT_ROUTING: Record<AgentMode, string[]> = {
  'draft-deliverable': ['gemini', 'openai'],
  'audit-deliverable': ['gemini', 'openai'],
  'transition-deliverable': ['gemini', 'openai'],
  'qa-test-plan': ['gemini', 'openai'],
  'security-risk-review': ['gemini', 'openai'],
  'documentation-draft': ['gemini', 'openai'],
};

export const MODE_ROUTE_LABEL: Record<AgentMode, string> = {
  'draft-deliverable': 'Deliverable draft',
  'audit-deliverable': 'Deliverable audit',
  'transition-deliverable': 'Status transition',
  'qa-test-plan': 'QA test plan',
  'security-risk-review': 'Security risk review',
  'documentation-draft': 'Documentation draft',
};

export interface ProviderStatus {
  slug: string;
  label: string;
  kind: 'external' | 'stub';
  approved: boolean;
  configured: boolean;
  available: boolean;
  model: string | null;
  requires: string;
}

export interface RouteRule {
  mode: AgentMode;
  label: string;
  providers: string[];
}

export interface ProviderRoutingView {
  providers: ProviderStatus[];
  routing: RouteRule[];
  active: string | null;
  defaultOrder: Record<AgentMode, string[]>;
}

export interface ProviderRouterOptions {
  catalog: readonly ProviderCatalogEntry[];
  /** Providers configured in this deployment, keyed by catalog slug. */
  providers: ReadonlyMap<string, AiProvider>;
  routing: Record<AgentMode, string[]>;
}

export class ProviderRouter {
  constructor(private readonly opts: ProviderRouterOptions) {}

  private isAvailable(slug: string): boolean {
    const entry = this.opts.catalog.find((e) => e.slug === slug);
    if (!entry || !entry.approved) return false;
    const provider = this.opts.providers.get(slug);
    return Boolean(provider && provider.available);
  }

  /** First approved, configured provider in the mode's route order; null when none is configured. */
  select(mode: AgentMode): AiProvider | null {
    for (const slug of this.opts.routing[mode] ?? []) {
      if (this.isAvailable(slug)) return this.opts.providers.get(slug)!;
    }
    return null;
  }

  /** The provider a run recorded, by slug; null when it is no longer approved or configured. */
  bySlug(slug: string): AiProvider | null {
    return this.isAvailable(slug) ? this.opts.providers.get(slug)! : null;
  }

  get available(): boolean {
    return AGENT_MODES.some((m) => this.select(m) !== null);
  }

  private primary(): AiProvider | null {
    for (const mode of AGENT_MODES) {
      const provider = this.select(mode);
      if (provider) return provider;
    }
    return null;
  }

  /** Name of the provider the first routable mode selects, or `unconfigured`. */
  get name(): string {
    return this.primary()?.name ?? 'unconfigured';
  }

  get model(): string {
    return this.primary()?.model ?? 'none';
  }

  describe(): ProviderRoutingView {
    const active = this.primary();
    return {
      providers: this.opts.catalog.map((entry) => {
        const provider = this.opts.providers.get(entry.slug);
        return {
          slug: entry.slug,
          label: entry.label,
          kind: entry.kind,
          approved: entry.approved,
          configured: Boolean(provider),
          available: this.isAvailable(entry.slug),
          model: provider?.model ?? null,
          requires: entry.requires,
        };
      }),
      routing: AGENT_MODES.map((mode) => ({
        mode,
        label: MODE_ROUTE_LABEL[mode],
        providers: [...(this.opts.routing[mode] ?? [])],
      })),
      active: active?.name ?? null,
      defaultOrder: { ...DEFAULT_ROUTING },
    };
  }

  /** Gateway entry: runs a task on the provider its mode's rule selects. */
  async run(input: AiRunInput, opts?: AiRunOptions): Promise<AiRunOutput> {
    const provider = this.select(input.mode);
    if (!provider) {
      throw new AppError(
        503,
        'ai_not_configured',
        'No approved AI provider is configured. Set GEMINI_API_KEY or OPENAI_API_KEY on the server.'
      );
    }
    return provider.run(input, opts);
  }
}

/** Deployment routing: `AI_ROUTING` overrides win per mode; everything else keeps the default order. */
export function resolveRouting(configured: Record<string, string[]>): Record<AgentMode, string[]> {
  const out = {} as Record<AgentMode, string[]>;
  for (const mode of AGENT_MODES) {
    const custom = configured[mode];
    out[mode] = custom && custom.length > 0 ? [...custom] : [...DEFAULT_ROUTING[mode]];
  }
  return out;
}

export interface ProviderRouterFactoryOptions {
  providerOverrides?: Record<string, AiProvider>;
  fetchImpl?: FetchLike;
}

export function createProviderRouter(config: Config, opts: ProviderRouterFactoryOptions = {}): ProviderRouter {
  const overrides = opts.providerOverrides ?? {};
  if (config.aiProvider === 'stub') {
    const stub = overrides.stub ?? new StubProvider(config.aiStubDelayMs);
    const routing = {} as Record<AgentMode, string[]>;
    for (const mode of AGENT_MODES) routing[mode] = ['stub'];
    return new ProviderRouter({ catalog: PROVIDER_CATALOG, providers: new Map([['stub', stub]]), routing });
  }
  const providers = new Map<string, AiProvider>();
  if (config.geminiApiKey) {
    providers.set('gemini', overrides.gemini ?? new GeminiProvider(config.geminiApiKey, config.geminiModel));
  }
  if (config.openaiApiKey) {
    providers.set(
      'openai',
      overrides.openai ?? new OpenAiProvider(config.openaiApiKey, config.openaiModel, config.openaiBaseUrl, opts.fetchImpl)
    );
  }
  return new ProviderRouter({ catalog: PROVIDER_CATALOG, providers, routing: resolveRouting(config.aiRouting) });
}

/** Router around one explicitly injected provider (tests): every mode routes to it. */
export function singleProviderRouter(ai: AiProvider): ProviderRouter {
  const slug = ai.name;
  const catalog: ProviderCatalogEntry[] = [
    { slug, label: ai.name, kind: slug === 'stub' ? 'stub' : 'external', approved: true, requires: '' },
  ];
  const routing = {} as Record<AgentMode, string[]>;
  for (const mode of AGENT_MODES) routing[mode] = [slug];
  return new ProviderRouter({ catalog, providers: new Map([[slug, ai]]), routing });
}
