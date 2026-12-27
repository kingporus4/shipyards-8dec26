import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type GenerateContentConfig,
} from '@google/genai';
import {
  AI_MODEL_CATALOG,
  buildServerSystemInstruction,
  computeCosineSimilarity,
  getAiModelPreset,
  parseStructuredDeliverableDraft,
  type AiModelId,
  type AiModelPreset,
  type AiRunResult,
  type AiTaskModeId,
  type GroundingCitation,
  type ThinkingDepth,
  type WorkbenchEnd,
} from './src/utils/aiWorkbenchLogic.ts';
import {
  normalizeGitHubApiPayload,
  parseGitHubRepoSlug,
} from './src/utils/githubStatusLogic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface ApiHttpError extends Error {
  statusCode?: number;
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err: ApiHttpError = new Error(
      'GEMINI_API_KEY is not configured. Add a Gemini API key in Settings > Secrets to run live AI models.'
    );
    err.statusCode = 503;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapThinkingLevel(depth?: ThinkingDepth): ThinkingLevel | undefined {
  switch (depth) {
    case 'MINIMAL':
      return ThinkingLevel.MINIMAL;
    case 'LOW':
      return ThinkingLevel.LOW;
    case 'MEDIUM':
      return ThinkingLevel.MEDIUM;
    case 'HIGH':
      return ThinkingLevel.HIGH;
    default:
      return undefined;
  }
}

function extractCleanErrorText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string };
        message?: string;
      };
      const inner = parsed?.error?.message ?? parsed?.message;
      if (typeof inner === 'string' && inner.trim()) {
        return inner.trim();
      }
    } catch {
      // Fallback to raw message
    }
  }
  return raw;
}

function normalizeUpstreamError(err: unknown): {
  status: number;
  message: string;
} {
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    message?: string;
  };
  const rawMessage = extractCleanErrorText(
    anyErr?.message ?? 'Upstream Gemini API request failed unexpectedly.'
  );
  const status = anyErr?.statusCode ?? anyErr?.status ?? 500;

  if (
    status === 403 ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      message:
        'Gemini API key permission error or invalid key. Check your key in Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Rate limit or quota reached on the current API tier. Wait a moment before retrying or select another model preset.',
    };
  }
  if (status === 503 && rawMessage.includes('GEMINI_API_KEY')) {
    return { status: 503, message: rawMessage };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage,
  };
}

async function withExponentialRetry<T>(
  fn: () => Promise<T>,
  retries = 2
): Promise<T> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt <= retries) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const { status } = normalizeUpstreamError(err);
      const retryable = status === 429 || status === 502 || status === 503;
      if (!retryable || attempt === retries) {
        throw err;
      }
      const delayMs = 350 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
  throw lastError;
}

const DELIVERABLE_SPEC_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Concise 4-8 word engineering deliverable title.',
    },
    domainConstraint: {
      type: Type.STRING,
      description:
        'Concrete real-world domain failure mode, edge case, or business invariant that must hold.',
    },
    architecturalContract: {
      type: Type.STRING,
      description:
        'Deterministic module boundary, schema contract, or pure-logic separation before UI wiring.',
    },
    definitionOfDone: {
      type: Type.STRING,
      description:
        'Measurable automated test suite, regression fixture, or live 200 OK verification gate.',
    },
    suggestedRole: {
      type: Type.STRING,
      description:
        'Best ShipYards role: Founder / Product owner, Software architect, Frontend developer, Backend developer, or Designer.',
    },
    verificationChecklist: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Up to 4 objective verification checks to pass CI.',
    },
  },
  required: [
    'title',
    'domainConstraint',
    'architecturalContract',
    'definitionOfDone',
    'suggestedRole',
    'verificationChecklist',
  ],
};

async function executeSingleModelRun(params: {
  end: WorkbenchEnd;
  modeId: AiTaskModeId;
  preset: AiModelPreset;
  prompt: string;
  contextText: string;
  boundWorkflowId?: string;
  boundWorkflowTitle?: string;
}): Promise<AiRunResult> {
  const ai = createGeminiClient();
  const startedAt = Date.now();
  const systemInstruction = buildServerSystemInstruction(
    params.end,
    params.modeId
  );

  const combinedPrompt = [
    params.contextText ? `WORKSPACE CONTEXT:\n${params.contextText}` : '',
    `USER REQUEST (${params.end.toUpperCase()} END):\n${params.prompt.trim()}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const isStructuredMode =
    params.modeId === 'founder-spec-json' && !params.preset.useSearchGrounding;

  const config: GenerateContentConfig = {
    systemInstruction,
  };

  const level = mapThinkingLevel(params.preset.thinkingLevel);
  if (level) {
    config.thinkingConfig = { thinkingLevel: level };
  }

  if (params.preset.useSearchGrounding) {
    config.tools = [{ googleSearch: {} }];
  } else if (isStructuredMode) {
    config.responseMimeType = 'application/json';
    config.responseSchema = DELIVERABLE_SPEC_SCHEMA;
  }

  const response = await withExponentialRetry(() =>
    ai.models.generateContent({
      model: params.preset.sdkModel,
      contents: combinedPrompt,
      config,
    })
  );

  const latencyMs = Date.now() - startedAt;
  const rawText = (response.text ?? '').trim();
  const structuredSpec = isStructuredMode
    ? parseStructuredDeliverableDraft(rawText)
    : null;

  const rawChunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const citations: GroundingCitation[] = rawChunks
    .map((chunk) => {
      const web = chunk.web;
      if (!web?.uri) return null;
      return {
        title: web.title?.trim() || web.uri,
        uri: web.uri,
      };
    })
    .filter((item): item is GroundingCitation => item !== null);

  const formattedText = structuredSpec
    ? [
        `Title: ${structuredSpec.title}`,
        `Suggested Role: ${structuredSpec.suggestedRole}`,
        '',
        `01. Domain Constraint:\n${structuredSpec.domainConstraint}`,
        '',
        `02. Architectural Boundary:\n${structuredSpec.architecturalContract}`,
        '',
        `03. Definition of Done:\n${structuredSpec.definitionOfDone}`,
        structuredSpec.verificationChecklist.length > 0
          ? `\nChecklist:\n${structuredSpec.verificationChecklist
              .map((c, idx) => `  0${idx + 1}. ${c}`)
              .join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : rawText;

  return {
    id: `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: 'Just now',
    end: params.end,
    modeId: params.modeId,
    modelId: params.preset.id,
    modelLabel: params.preset.label,
    sdkModel: params.preset.sdkModel,
    thinkingLevel: params.preset.thinkingLevel,
    prompt: params.prompt.trim(),
    boundWorkflowId: params.boundWorkflowId,
    boundWorkflowTitle: params.boundWorkflowTitle,
    text: formattedText || '(Empty response returned by model.)',
    structuredSpec,
    citations: citations.length > 0 ? citations : undefined,
    latencyMs,
    usage: {
      promptTokens: response.usageMetadata?.promptTokenCount,
      outputTokens: response.usageMetadata?.candidatesTokenCount,
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/ai/models', (_req, res) => {
    res.json({
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      models: AI_MODEL_CATALOG,
    });
  });

  app.post('/api/ai/run', async (req, res) => {
    try {
      const body = req.body as {
        end?: WorkbenchEnd;
        modeId?: AiTaskModeId;
        modelId?: AiModelId;
        prompt?: string;
        contextText?: string;
        boundWorkflowId?: string;
        boundWorkflowTitle?: string;
      };

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        res.status(400).json({ error: 'Enter a prompt or instruction first.' });
        return;
      }

      const end: WorkbenchEnd = body.end === 'builder' ? 'builder' : 'founder';
      const modeId: AiTaskModeId = body.modeId ?? 'founder-constraints';
      const preset = getAiModelPreset(body.modelId ?? 'hydrogen-medium');
      if (preset.kind !== 'generation') {
        res
          .status(400)
          .json({ error: 'Selected model preset is for vector embeddings only.' });
        return;
      }

      const run = await executeSingleModelRun({
        end,
        modeId,
        preset,
        prompt,
        contextText: typeof body.contextText === 'string' ? body.contextText : '',
        boundWorkflowId: body.boundWorkflowId,
        boundWorkflowTitle: body.boundWorkflowTitle,
      });

      res.json({ run });
    } catch (err) {
      const normalized = normalizeUpstreamError(err);
      res.status(normalized.status).json({ error: normalized.message });
    }
  });

  app.post('/api/ai/compare', async (req, res) => {
    try {
      const body = req.body as {
        end?: WorkbenchEnd;
        modeId?: AiTaskModeId;
        primaryModelId?: AiModelId;
        secondaryModelId?: AiModelId;
        prompt?: string;
        contextText?: string;
        boundWorkflowId?: string;
        boundWorkflowTitle?: string;
      };

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        res.status(400).json({ error: 'Enter a prompt before running comparison.' });
        return;
      }

      const end: WorkbenchEnd = body.end === 'builder' ? 'builder' : 'founder';
      const modeId: AiTaskModeId = body.modeId ?? 'founder-constraints';
      const contextText =
        typeof body.contextText === 'string' ? body.contextText : '';

      const presets = [
        getAiModelPreset(body.primaryModelId ?? 'hydrogen-high'),
        getAiModelPreset(body.secondaryModelId ?? 'flash-lite-fast'),
      ].filter((p) => p.kind === 'generation');

      const settled = await Promise.allSettled(
        presets.map((preset) =>
          executeSingleModelRun({
            end,
            modeId,
            preset,
            prompt,
            contextText,
            boundWorkflowId: body.boundWorkflowId,
            boundWorkflowTitle: body.boundWorkflowTitle,
          })
        )
      );

      const runs: AiRunResult[] = [];
      const errors: Array<{ modelId: string; message: string }> = [];

      settled.forEach((result, idx) => {
        if (result.status === 'fulfilled') {
          runs.push(result.value);
        } else {
          const normalized = normalizeUpstreamError(result.reason);
          errors.push({
            modelId: presets[idx].id,
            message: normalized.message,
          });
        }
      });

      if (runs.length === 0 && errors.length > 0) {
        res.status(502).json({ error: errors[0].message, errors });
        return;
      }

      res.json({ runs, errors });
    } catch (err) {
      const normalized = normalizeUpstreamError(err);
      res.status(normalized.status).json({ error: normalized.message });
    }
  });

  app.post('/api/ai/match-builders', async (req, res) => {
    try {
      const body = req.body as {
        query?: string;
        builders?: Array<{
          id: string;
          name: string;
          berth: string;
          domain: string;
          summaryText: string;
        }>;
      };

      const query = typeof body.query === 'string' ? body.query.trim() : '';
      const buildersList = Array.isArray(body.builders) ? body.builders : [];
      if (!query || buildersList.length === 0) {
        res
          .status(400)
          .json({ error: 'Provide a deliverable query and builder summaries.' });
        return;
      }

      const ai = createGeminiClient();
      const texts = [query, ...buildersList.map((b) => b.summaryText)];
      const startedAt = Date.now();

      const embedResults = await Promise.all(
        texts.map((text) =>
          withExponentialRetry(() =>
            ai.models.embedContent({
              model: 'gemini-embedding-2',
              contents: text,
            })
          )
        )
      );

      const queryValues = embedResults[0]?.embeddings?.[0]?.values ?? [];

      const matches = buildersList
        .map((b, idx) => {
          const vec = embedResults[idx + 1]?.embeddings?.[0]?.values ?? [];
          const sim = computeCosineSimilarity(queryValues, vec);
          const clamped = Math.max(0, Math.min(1, sim));
          return {
            builderId: b.id,
            builderName: b.name,
            berth: b.berth,
            domain: b.domain,
            similarityScore: Number(clamped.toFixed(4)),
            pctMatch: Math.round(clamped * 100),
          };
        })
        .sort((a, b) => b.similarityScore - a.similarityScore);

      res.json({
        model: 'gemini-embedding-2',
        latencyMs: Date.now() - startedAt,
        matches,
      });
    } catch (err) {
      const normalized = normalizeUpstreamError(err);
      res.status(normalized.status).json({ error: normalized.message });
    }
  });

  app.get('/api/github/repo-status', async (req, res) => {
    const rawRepo = typeof req.query.repo === 'string' ? req.query.repo : '';
    const slug = parseGitHubRepoSlug(rawRepo);
    const checkedAt = new Date().toISOString();

    if (!slug) {
      res.status(400).json({
        ok: false,
        status: 'invalid_repo',
        repo: rawRepo,
        htmlUrl: null,
        defaultBranch: null,
        stars: null,
        openIssues: null,
        isPrivate: null,
        pushedAt: null,
        latestCommit: null,
        message: 'Enter a valid GitHub repository (owner/repo).',
        checkedAt,
      });
      return;
    }

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'ShipYards-App',
    };
    const token = process.env.GITHUB_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const repoRes = await fetch(`https://api.github.com/repos/${slug}`, {
        headers,
        signal: AbortSignal.timeout(8000),
      });

      if (repoRes.status === 404) {
        res.json({
          ok: false,
          status: 'not_found',
          repo: slug,
          htmlUrl: `https://github.com/${slug}`,
          defaultBranch: null,
          stars: null,
          openIssues: null,
          isPrivate: null,
          pushedAt: null,
          latestCommit: null,
          message: 'Repository is private or not found on GitHub.',
          checkedAt,
        });
        return;
      }

      if (repoRes.status === 403 || repoRes.status === 429) {
        res.json({
          ok: false,
          status: 'rate_limited',
          repo: slug,
          htmlUrl: `https://github.com/${slug}`,
          defaultBranch: null,
          stars: null,
          openIssues: null,
          isPrivate: null,
          pushedAt: null,
          latestCommit: null,
          message: 'GitHub API rate limit reached. Try again shortly.',
          checkedAt,
        });
        return;
      }

      if (!repoRes.ok) {
        res.status(502).json({
          ok: false,
          status: 'error',
          repo: slug,
          htmlUrl: `https://github.com/${slug}`,
          defaultBranch: null,
          stars: null,
          openIssues: null,
          isPrivate: null,
          pushedAt: null,
          latestCommit: null,
          message: `GitHub returned HTTP ${repoRes.status}.`,
          checkedAt,
        });
        return;
      }

      const repoJson = (await repoRes.json()) as {
        full_name?: string;
        html_url?: string;
        default_branch?: string;
        stargazers_count?: number;
        open_issues_count?: number;
        private?: boolean;
        pushed_at?: string;
      };

      let latestCommitJson: {
        sha?: string;
        html_url?: string;
        commit?: {
          message?: string;
          author?: { name?: string; date?: string };
        };
        author?: { login?: string } | null;
      } | null = null;

      try {
        const commitsRes = await fetch(
          `https://api.github.com/repos/${slug}/commits?per_page=1`,
          { headers, signal: AbortSignal.timeout(6000) }
        );
        if (commitsRes.ok) {
          const commitsList = (await commitsRes.json()) as Array<
            typeof latestCommitJson
          >;
          if (Array.isArray(commitsList) && commitsList[0]) {
            latestCommitJson = commitsList[0];
          }
        }
      } catch {
        // Keep live repo metadata even if commit listing times out
      }

      res.json(
        normalizeGitHubApiPayload({
          repo: slug,
          repoJson,
          latestCommitJson,
          checkedAt,
        })
      );
    } catch {
      res.status(502).json({
        ok: false,
        status: 'error',
        repo: slug,
        htmlUrl: `https://github.com/${slug}`,
        defaultBranch: null,
        stars: null,
        openIssues: null,
        isPrivate: null,
        pushedAt: null,
        latestCommit: null,
        message: 'Could not reach GitHub API from this environment.',
        checkedAt,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ShipYards server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ShipYards server:', err);
  process.exit(1);
});
