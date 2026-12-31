import { setTimeout as delay } from 'node:timers/promises';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { AppError } from '../../http/errors.ts';
import { strictObject } from '../../http/validate.ts';
import { DELIVERABLE_STATUSES } from '../keel/lifecycle.ts';

export const AGENT_MODES = [
  'draft-deliverable',
  'audit-deliverable',
  'transition-deliverable',
  'qa-test-plan',
  'security-risk-review',
  'documentation-draft',
] as const;
export type AgentMode = (typeof AGENT_MODES)[number];

/** Document kinds a documentation draft may propose (same set Wardroom stores). */
export const DRAFT_DOCUMENT_KINDS = ['requirements', 'architecture', 'api', 'runbook', 'handover', 'note'] as const;

export const draftDeliverableOutputSchema = strictObject({
  title: z.string().trim().min(3).max(160),
  contract: strictObject({
    domainConstraint: z.string().trim().min(1).max(2000),
    architecturalBoundary: z.string().trim().min(1).max(2000),
    definitionOfDone: z.string().trim().min(1).max(2000),
  }),
  stages: z.array(strictObject({ title: z.string().trim().min(1).max(160) })).min(1).max(12),
});

export const auditDeliverableOutputSchema = strictObject({
  verdict: z.enum(['pass', 'needs-work']),
  summary: z.string().min(1).max(2000),
  gaps: z.array(z.string().max(500)).max(20),
});

export const transitionDeliverableOutputSchema = strictObject({
  to: z.enum(DELIVERABLE_STATUSES),
  rationale: z.string().trim().min(1).max(1000),
});

/** What a status_transition approval stores once a transition run has succeeded. */
export const statusTransitionProposalSchema = strictObject({
  from: z.enum(DELIVERABLE_STATUSES),
  to: z.enum(DELIVERABLE_STATUSES),
  rationale: z.string().trim().min(1).max(1000),
  deliverableTitle: z.string().trim().min(1).max(200),
});

export const qaTestPlanOutputSchema = strictObject({
  summary: z.string().trim().min(1).max(2000),
  cases: z
    .array(
      strictObject({
        title: z.string().trim().min(1).max(160),
        steps: z.array(z.string().trim().min(1).max(300)).min(1).max(8),
        expected: z.string().trim().min(1).max(500),
      })
    )
    .min(1)
    .max(12),
});

export const securityRiskReviewOutputSchema = strictObject({
  risk: z.enum(['low', 'medium', 'high']),
  summary: z.string().trim().min(1).max(2000),
  findings: z
    .array(
      strictObject({
        title: z.string().trim().min(1).max(160),
        severity: z.enum(['low', 'medium', 'high', 'critical']),
        detail: z.string().trim().min(1).max(1000),
        recommendation: z.string().trim().min(1).max(1000),
      })
    )
    .max(15),
});

export const documentationDraftOutputSchema = strictObject({
  title: z.string().trim().min(3).max(160),
  kind: z.enum(DRAFT_DOCUMENT_KINDS),
  body: z.string().trim().min(1).max(20_000),
});

/** What a document_draft approval stores once a documentation run has succeeded. */
export const documentDraftProposalSchema = strictObject({
  title: z.string().trim().min(3).max(160),
  kind: z.enum(DRAFT_DOCUMENT_KINDS),
  body: z.string().trim().min(1).max(20_000),
  deliverableTitle: z.string().trim().min(1).max(200),
});

export type DraftDeliverableOutput = z.infer<typeof draftDeliverableOutputSchema>;
export type AuditDeliverableOutput = z.infer<typeof auditDeliverableOutputSchema>;
export type TransitionDeliverableOutput = z.infer<typeof transitionDeliverableOutputSchema>;
export type QaTestPlanOutput = z.infer<typeof qaTestPlanOutputSchema>;
export type SecurityRiskReviewOutput = z.infer<typeof securityRiskReviewOutputSchema>;
export type DocumentationDraftOutput = z.infer<typeof documentationDraftOutputSchema>;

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

export interface AiRunOptions {
  /** Aborted by the run worker on timeout, cancellation or shutdown. Providers must stop waiting and reject. */
  signal?: AbortSignal;
}

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  /** False for the unconfigured placeholder — the API then answers 503 without recording a run. */
  readonly available: boolean;
  run(input: AiRunInput, opts?: AiRunOptions): Promise<AiRunOutput>;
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
  'transition-deliverable':
    'You are the Transition Planner on ShipYards. Propose the single next lifecycle status for a Deliverable ' +
    'using only the provided context. Return ONLY valid JSON, no markdown, matching exactly: ' +
    '{"to": "scoped" | "executing" | "checks_passing" | "verified", "rationale": string}. ' +
    '"to" must equal context.deliverable.nextStatus. Explain briefly why the Deliverable is ready for that step.',
  'qa-test-plan':
    'You are the QA Engineer on ShipYards. Write a test plan for one Deliverable using only the provided context. ' +
    'Return ONLY valid JSON, no markdown, matching exactly: ' +
    '{"summary": string, "cases": [{"title": string, "steps": [string], "expected": string}]}. ' +
    'Give 1 to 12 concrete cases with 1 to 8 steps each; every expected result must be checkable.',
  'security-risk-review':
    'You are the Security Reviewer on ShipYards. Review one Deliverable for security and delivery risk using only the provided context. ' +
    'Return ONLY valid JSON, no markdown, matching exactly: ' +
    '{"risk": "low" | "medium" | "high", "summary": string, "findings": [{"title": string, "severity": "low" | "medium" | "high" | "critical", "detail": string, "recommendation": string}]}. ' +
    'Name the contract field or stage each finding concerns; return an empty findings list when there is nothing to report. ' +
    'Your review is advisory evidence: it changes no Deliverable and never satisfies the verification gate.',
  'documentation-draft':
    'You are the Documentation Engineer on ShipYards. Draft one Document about one Deliverable using only the provided context. ' +
    'Return ONLY valid JSON, no markdown, matching exactly: ' +
    '{"title": string, "kind": "requirements" | "architecture" | "api" | "runbook" | "handover" | "note", "body": string}. ' +
    'The body is markdown for a person to read; state only facts present in the context.',
};

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  readonly available = true;
  private readonly client: GoogleGenAI;

  constructor(apiKey: string, readonly model: string) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async run(input: AiRunInput, opts?: AiRunOptions): Promise<AiRunOutput> {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: JSON.stringify({ prompt: input.prompt, context: input.context }),
      config: {
        systemInstruction: SYSTEM_INSTRUCTIONS[input.mode],
        responseMimeType: 'application/json',
        ...(opts?.signal ? { abortSignal: opts.signal } : {}),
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
// Real provider — OpenAI-compatible Chat Completions endpoint (OD-45)
// ---------------------------------------------------------------------------

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export class OpenAiProvider implements AiProvider {
  readonly name = 'openai';
  readonly available = true;

  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly baseUrl = 'https://api.openai.com/v1',
    private readonly fetchImpl: FetchLike = fetch
  ) {}

  async run(input: AiRunInput, opts?: AiRunOptions): Promise<AiRunOutput> {
    const url = `${this.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: SYSTEM_INSTRUCTIONS[input.mode] },
          { role: 'user', content: JSON.stringify({ prompt: input.prompt, context: input.context }) },
        ],
        response_format: { type: 'json_object' },
      }),
      ...(opts?.signal ? { signal: opts.signal } : {}),
    });
    if (!response.ok) {
      throw new Error(`OpenAI-compatible provider answered ${response.status}.`);
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const raw = (payload.choices?.[0]?.message?.content ?? '').trim();
    let structured: unknown;
    try {
      structured = JSON.parse(raw);
    } catch {
      throw new Error('Model returned non-JSON output.');
    }
    return {
      structured,
      tokensIn: typeof payload.usage?.prompt_tokens === 'number' ? payload.usage.prompt_tokens : null,
      tokensOut: typeof payload.usage?.completion_tokens === 'number' ? payload.usage.completion_tokens : null,
    };
  }
}

// ---------------------------------------------------------------------------
// Deterministic stub — only ever active when AI_PROVIDER=stub is set explicitly
// ---------------------------------------------------------------------------

/**
 * `node:timers/promises` setTimeout does not reliably reject on abort across
 * Node versions, so the abort race is wired by hand here.
 */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return delay(ms);
  return new Promise<void>((resolve, reject) => {
    const fail = () => {
      const err = new Error('AI provider call was aborted.');
      err.name = 'AbortError';
      reject(err);
    };
    if (signal.aborted) {
      fail();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      fail();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export class StubProvider implements AiProvider {
  readonly name = 'stub';
  readonly model = 'stub-1';
  readonly available = true;

  /** `delayMs > 0` simulates a slow provider: the stub waits, honouring the abort signal, before answering. */
  constructor(private readonly delayMs = 0) {}

  async run(input: AiRunInput, opts?: AiRunOptions): Promise<AiRunOutput> {
    if (this.delayMs > 0) {
      await sleep(this.delayMs, opts?.signal);
    }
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

    if (input.mode === 'transition-deliverable') {
      const deliverable = (input.context.deliverable ?? {}) as { status?: unknown; nextStatus?: unknown };
      const next = typeof deliverable.nextStatus === 'string' ? deliverable.nextStatus : null;
      // No next status (a verified deliverable): answer with the current status so
      // the executor rejects the proposal as invalid output — never invent a move.
      const to = next ?? (typeof deliverable.status === 'string' ? deliverable.status : 'scoped');
      const output: TransitionDeliverableOutput = {
        to: to as TransitionDeliverableOutput['to'],
        rationale: next
          ? `Current status is "${String(deliverable.status ?? 'unknown')}"; the next lifecycle step is "${next}".`
          : 'No further lifecycle status is available.',
      };
      return { structured: output, tokensIn: 0, tokensOut: 0 };
    }

    const deliverable = (input.context.deliverable ?? {}) as {
      title?: unknown;
      status?: unknown;
      contract?: { domainConstraint?: unknown; architecturalBoundary?: unknown; definitionOfDone?: unknown };
      stages?: Array<{ title?: string; completed?: boolean }>;
    };
    const stages = Array.isArray(deliverable.stages) ? deliverable.stages : [];
    const title = typeof deliverable.title === 'string' && deliverable.title.trim() ? deliverable.title.trim() : 'the deliverable';

    if (input.mode === 'qa-test-plan') {
      const dod = typeof deliverable.contract?.definitionOfDone === 'string' ? deliverable.contract.definitionOfDone : '';
      const cases: QaTestPlanOutput['cases'] =
        stages.length > 0
          ? stages.slice(0, 12).map((s) => {
              const stageTitle = (s.title ?? 'Stage').slice(0, 120);
              return {
                title: `Verify: ${(s.title ?? 'Stage').slice(0, 140)}`,
                steps: [
                  `Exercise the outcome of stage "${stageTitle}" against the contract.`,
                  'Record the observed result.',
                ],
                expected: `The stage outcome satisfies its part of the definition of done (stage is ${s.completed ? 'complete' : 'open'}).`,
              };
            })
          : [
              {
                title: 'Definition of done',
                steps: ['Exercise the deliverable against its definition of done.'],
                expected: (dod || 'The definition of done is met.').slice(0, 500),
              },
            ];
      const output: QaTestPlanOutput = {
        summary: `Test plan for "${title}" covering ${cases.length} ${cases.length === 1 ? 'case' : 'cases'}.`,
        cases,
      };
      return { structured: output, tokensIn: 0, tokensOut: 0 };
    }

    if (input.mode === 'security-risk-review') {
      const open = stages.filter((s) => !s.completed);
      const findings: SecurityRiskReviewOutput['findings'] = open.slice(0, 15).map((s) => {
        const stageTitle = (s.title ?? 'Stage').slice(0, 200);
        return {
          title: `Open stage: ${(s.title ?? 'Stage').slice(0, 140)}`,
          severity: 'medium',
          detail: `Stage "${stageTitle}" is not complete, so its controls have not been exercised.`,
          recommendation: 'Complete the stage and attach evidence before asking for verification.',
        };
      });
      const output: SecurityRiskReviewOutput = {
        risk: open.length === 0 ? 'low' : 'medium',
        summary:
          open.length === 0
            ? `All ${stages.length} stages of "${title}" are complete; no open-stage risk was found in the recorded context.`
            : `${open.length} of ${stages.length} stages of "${title}" are still open.`,
        findings,
      };
      return { structured: output, tokensIn: 0, tokensOut: 0 };
    }

    if (input.mode === 'documentation-draft') {
      const c = deliverable.contract ?? {};
      const text = (v: unknown) => (typeof v === 'string' ? v : '');
      const body = [
        `# ${title}`,
        '',
        `Status: ${typeof deliverable.status === 'string' ? deliverable.status : 'unknown'}`,
        '',
        '## Domain constraint',
        text(c.domainConstraint),
        '',
        '## Architectural boundary',
        text(c.architecturalBoundary),
        '',
        '## Definition of done',
        text(c.definitionOfDone),
        '',
        '## Stages',
        ...(stages.length > 0
          ? stages.map((s, i) => `${i + 1}. ${s.title ?? 'Stage'} — ${s.completed ? 'complete' : 'open'}`)
          : ['No stages are recorded.']),
      ]
        .join('\n')
        .slice(0, 20_000);
      const output: DocumentationDraftOutput = {
        title: `Runbook: ${title}`.slice(0, 160),
        kind: 'runbook',
        body,
      };
      return { structured: output, tokensIn: 0, tokensOut: 0 };
    }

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
