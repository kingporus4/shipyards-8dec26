import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type { Config } from '../../config.ts';
import { AppError } from '../../http/errors.ts';
import { strictObject } from '../../http/validate.ts';

export const AGENT_MODES = ['draft-deliverable', 'audit-deliverable'] as const;
export type AgentMode = (typeof AGENT_MODES)[number];

export const draftDeliverableOutputSchema = strictObject({
  title: z.string().min(3).max(160),
  contract: strictObject({
    domainConstraint: z.string().min(1).max(2000),
    architecturalBoundary: z.string().min(1).max(2000),
    definitionOfDone: z.string().min(1).max(2000),
  }),
  stages: z.array(strictObject({ title: z.string().min(1).max(160) })).min(1).max(12),
});

export const auditDeliverableOutputSchema = strictObject({
  verdict: z.enum(['pass', 'needs-work']),
  summary: z.string().min(1).max(2000),
  gaps: z.array(z.string().max(500)).max(20),
});

export type DraftDeliverableOutput = z.infer<typeof draftDeliverableOutputSchema>;
export type AuditDeliverableOutput = z.infer<typeof auditDeliverableOutputSchema>;

export interface AiRunInput {
  mode: AgentMode;
  prompt: string;
  context: Record<string, unknown>;
}

export interface AiRunOutput {
  structured: unknown;
  tokensIn: number | null;
  tokensOut: number | null;
}

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  /** False for the unconfigured placeholder — the API then answers 503 without recording a run. */
  readonly available: boolean;
  run(input: AiRunInput): Promise<AiRunOutput>;
}

// ---------------------------------------------------------------------------
// Real provider — Google Gemini via @google/genai
// ---------------------------------------------------------------------------

const SYSTEM_INSTRUCTIONS: Record<AgentMode, string> = {
  'draft-deliverable':
    'You are the Spec Writer on ShipYards, an AI-native software company. Draft one Deliverable for a Yard. ' +
    'Return ONLY valid JSON, no markdown, matching exactly: ' +
    '{"title": string, "contract": {"domainConstraint": string, "architecturalBoundary": string, "definitionOfDone": string}, "stages": [{"title": string}]}. ' +
    'stages must contain 3 to 6 concrete steps. Keep every field specific and testable.',
  'audit-deliverable':
    'You are the Deliverable Auditor on ShipYards. Judge whether a Deliverable has met its Definition of Done ' +
    'using only the provided context. Return ONLY valid JSON, no markdown, matching exactly: ' +
    '{"verdict": "pass" | "needs-work", "summary": string, "gaps": [string]}. ' +
    'Be strict: if any stage is incomplete or Definition of Done is unmet, the verdict is "needs-work" and gaps lists what is missing.',
};

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  readonly available = true;
  private readonly client: GoogleGenAI;

  constructor(apiKey: string, readonly model: string) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async run(input: AiRunInput): Promise<AiRunOutput> {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: JSON.stringify({ prompt: input.prompt, context: input.context }),
      config: {
        systemInstruction: SYSTEM_INSTRUCTIONS[input.mode],
        responseMimeType: 'application/json',
      },
    });
    const raw = (response.text ?? '').trim();
    let structured: unknown;
    try {
      structured = JSON.parse(raw);
    } catch {
      throw new Error('Model returned non-JSON output.');
    }
    const usage = (
      response as { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } }
    ).usageMetadata;
    return {
      structured,
      tokensIn: typeof usage?.promptTokenCount === 'number' ? usage.promptTokenCount : null,
      tokensOut: typeof usage?.candidatesTokenCount === 'number' ? usage.candidatesTokenCount : null,
    };
  }
}

// ---------------------------------------------------------------------------
// Deterministic stub — only ever active when AI_PROVIDER=stub is set explicitly
// ---------------------------------------------------------------------------

export class StubProvider implements AiProvider {
  readonly name = 'stub';
  readonly model = 'stub-1';
  readonly available = true;

  async run(input: AiRunInput): Promise<AiRunOutput> {
    if (input.mode === 'draft-deliverable') {
      const subject = input.prompt.trim().slice(0, 80) || 'Untitled scope';
      const output: DraftDeliverableOutput = {
        title: `Draft: ${subject}`,
        contract: {
          domainConstraint: 'Stay inside the Yard scope described in the brief.',
          architecturalBoundary: 'No changes outside the module named in the brief.',
          definitionOfDone: 'Every stage completed and an audit verdict of pass recorded.',
        },
        stages: [
          { title: 'Scope confirmed' },
          { title: 'Implementation' },
          { title: 'Checks pass' },
        ],
      };
      return { structured: output, tokensIn: 0, tokensOut: 0 };
    }

    const deliverable = (input.context.deliverable ?? {}) as {
      stages?: Array<{ title?: string; completed?: boolean }>;
    };
    const stages = Array.isArray(deliverable.stages) ? deliverable.stages : [];
    const incomplete = stages.filter((s) => !s.completed).map((s) => `Stage not completed: ${s.title ?? 'unknown'}`);
    const output: AuditDeliverableOutput =
      incomplete.length === 0
        ? { verdict: 'pass', summary: 'All stages are complete.', gaps: [] }
        : { verdict: 'needs-work', summary: 'Some stages are still open.', gaps: incomplete };
    return { structured: output, tokensIn: 0, tokensOut: 0 };
  }
}

// ---------------------------------------------------------------------------
// Unconfigured placeholder
// ---------------------------------------------------------------------------

export class UnconfiguredProvider implements AiProvider {
  readonly name = 'unconfigured';
  readonly model = 'none';
  readonly available = false;

  async run(): Promise<AiRunOutput> {
    throw new AppError(503, 'ai_not_configured', 'AI provider is not configured. Set GEMINI_API_KEY on the server.');
  }
}

export function createAiProvider(config: Config): AiProvider {
  if (config.aiProvider === 'stub') return new StubProvider();
  if (config.geminiApiKey) return new GeminiProvider(config.geminiApiKey, config.geminiModel);
  return new UnconfiguredProvider();
}
