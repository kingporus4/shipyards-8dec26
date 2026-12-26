import type { BuilderProfile } from '../data/shipyardsData';
import type {
  PersonEntity,
  WorkflowDeliverable,
  YardWorkspace,
} from '../data/yardPipelineData';
import type { CreateWorkflowInput } from './yardPipelineLogic';

export type WorkbenchEnd = 'founder' | 'builder';

export type AiModelId =
  | 'hydrogen-high'
  | 'hydrogen-medium'
  | 'hydrogen-low'
  | 'hydrogen-search'
  | 'flash-lite-fast'
  | 'embedding-2';

export type ThinkingDepth = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH';

export interface AiModelPreset {
  id: AiModelId;
  label: string;
  sdkModel: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite' | 'gemini-embedding-2';
  thinkingLevel?: ThinkingDepth;
  useSearchGrounding?: boolean;
  kind: 'generation' | 'embedding';
  speedTier: 'Fastest' | 'Balanced' | 'Deep Reasoning' | 'Web Grounded' | 'Vector Index';
  summary: string;
  recommendedFor: WorkbenchEnd | 'both';
}

export const AI_MODEL_CATALOG: AiModelPreset[] = [
  {
    id: 'hydrogen-high',
    label: 'Gemini 4 Hydrogen · High Reasoning',
    sdkModel: 'gemini-4-hydrogen',
    thinkingLevel: 'HIGH',
    kind: 'generation',
    speedTier: 'Deep Reasoning',
    summary: 'Deep architectural reasoning, edge-case isolation, and root-cause CI triage.',
    recommendedFor: 'both',
  },
  {
    id: 'hydrogen-medium',
    label: 'Gemini 4 Hydrogen · Balanced Studio',
    sdkModel: 'gemini-4-hydrogen',
    thinkingLevel: 'MEDIUM',
    kind: 'generation',
    speedTier: 'Balanced',
    summary: 'Balanced speed and accuracy for specs, test suites, and code review notes.',
    recommendedFor: 'both',
  },
  {
    id: 'hydrogen-low',
    label: 'Gemini 4 Hydrogen · Low Latency',
    sdkModel: 'gemini-4-hydrogen',
    thinkingLevel: 'LOW',
    kind: 'generation',
    speedTier: 'Fastest',
    summary: 'Rapid drafting for PR summaries, commit proof notes, and quick sanity checks.',
    recommendedFor: 'builder',
  },
  {
    id: 'hydrogen-search',
    label: 'Gemini 4 Hydrogen + Web Search Grounding',
    sdkModel: 'gemini-4-hydrogen',
    thinkingLevel: 'MEDIUM',
    useSearchGrounding: true,
    kind: 'generation',
    speedTier: 'Web Grounded',
    summary: 'Verifies live documentation, compliance rules, and API specs with cited URLs.',
    recommendedFor: 'founder',
  },
  {
    id: 'flash-lite-fast',
    label: 'Gemini 3.1 Flash Lite · Instant Triage',
    sdkModel: 'gemini-3.1-flash-lite',
    thinkingLevel: 'MINIMAL',
    kind: 'generation',
    speedTier: 'Fastest',
    summary: 'Sub-second classification, regression checklists, and concise diff audits.',
    recommendedFor: 'both',
  },
  {
    id: 'embedding-2',
    label: 'Gemini Embedding 2 · Semantic Matcher',
    sdkModel: 'gemini-embedding-2',
    kind: 'embedding',
    speedTier: 'Vector Index',
    summary: 'Computes cosine similarity between specs and verified ShipYards builders.',
    recommendedFor: 'founder',
  },
];

export const GENERATION_MODEL_PRESETS = AI_MODEL_CATALOG.filter(
  (m) => m.kind === 'generation'
);

export type AiTaskModeId =
  | 'founder-spec-json'
  | 'founder-constraints'
  | 'founder-acceptance-audit'
  | 'builder-architecture'
  | 'builder-unit-tests'
  | 'builder-ci-diagnosis'
  | 'builder-commit-summary';

export interface AiTaskMode {
  id: AiTaskModeId;
  end: WorkbenchEnd;
  step: string;
  label: string;
  description: string;
  defaultModelId: AiModelId;
  structuredSpecMode?: boolean;
  promptPlaceholder: string;
  quickPrompt: string;
}

export const AI_TASK_MODES: AiTaskMode[] = [
  {
    id: 'founder-spec-json',
    end: 'founder',
    step: '01.',
    label: 'Generate Deliverable Spec',
    description:
      'Turns a product goal into a typed deliverable (Domain Constraint, Architectural Boundary, Definition of Done) you can apply straight to The Yard.',
    defaultModelId: 'hydrogen-medium',
    structuredSpecMode: true,
    promptPlaceholder:
      'Describe the feature or customer workflow you want to scope into a verifiable deliverable…',
    quickPrompt:
      'Scope a multi-currency invoice dispute workflow that freezes escrow automatically when settlement CSV totals mismatch.',
  },
  {
    id: 'founder-constraints',
    end: 'founder',
    step: '02.',
    label: 'Audit Domain Failure Modes',
    description:
      'Identifies hidden regulatory, edge-case, and concurrency traps before engineering starts.',
    defaultModelId: 'hydrogen-high',
    promptPlaceholder:
      'Paste a workflow brief or select an active deliverable to stress-test edge cases…',
    quickPrompt:
      'Identify the top 5 domain failure modes and concurrency traps in the bound deliverable before sign-off.',
  },
  {
    id: 'founder-acceptance-audit',
    end: 'founder',
    step: '03.',
    label: 'Review & Escrow Gate Checklist',
    description:
      'Produces strict acceptance verification checks backed by live staging URL and regression criteria.',
    defaultModelId: 'hydrogen-search',
    promptPlaceholder:
      'Ask what checks must pass before approving Phase 2/3 escrow release…',
    quickPrompt:
      'Draft an objective founder sign-off checklist and PR review note for this deliverable.',
  },
  {
    id: 'builder-architecture',
    end: 'builder',
    step: '01.',
    label: 'Decompose Pure Boundary',
    description:
      'Separates deterministic state machines and TypeScript domain rules cleanly from React rendering.',
    defaultModelId: 'hydrogen-high',
    promptPlaceholder:
      'Describe the logic or module boundary you need to structure cleanly…',
    quickPrompt:
      'Design a pure TypeScript module boundary (types, invariants, state transitions) decoupled from UI components for this deliverable.',
  },
  {
    id: 'builder-unit-tests',
    end: 'builder',
    step: '02.',
    label: 'Synthesize node:test Suite',
    description:
      'Generates deterministic boundary and regression unit tests using node:test and node:assert/strict.',
    defaultModelId: 'hydrogen-medium',
    promptPlaceholder:
      'Specify functions or failure cases to cover in deterministic unit tests…',
    quickPrompt:
      'Write a focused node:test unit test suite covering happy paths, rounding/boundary cases, and invalid state guards.',
  },
  {
    id: 'builder-ci-diagnosis',
    end: 'builder',
    step: '03.',
    label: 'Diagnose CI Regression',
    description:
      'Traces failing checks, log symptoms, or type mismatches to a minimal verified patch plan.',
    defaultModelId: 'hydrogen-high',
    promptPlaceholder:
      'Paste failing CI output, stack trace, or regression trigger…',
    quickPrompt:
      'Analyze the regression history and failing invariants on this deliverable and propose the exact minimal fix + verification command.',
  },
  {
    id: 'builder-commit-summary',
    end: 'builder',
    step: '04.',
    label: 'Draft Commit & Proof Note',
    description:
      'Formats concise commit summaries and founder-ready verification evidence.',
    defaultModelId: 'flash-lite-fast',
    promptPlaceholder:
      'Summarize what changed and what automated checks passed…',
    quickPrompt:
      'Draft a crisp commit message and architectural proof note summarizing verified invariants for the active branch.',
  },
];

export interface StructuredDeliverableDraft {
  title: string;
  domainConstraint: string;
  architecturalContract: string;
  definitionOfDone: string;
  suggestedRole: string;
  verificationChecklist: string[];
}

export interface GroundingCitation {
  title: string;
  uri: string;
}

export interface AiRunResult {
  id: string;
  timestamp: string;
  end: WorkbenchEnd;
  modeId: AiTaskModeId;
  modelId: AiModelId;
  modelLabel: string;
  sdkModel: string;
  thinkingLevel?: ThinkingDepth;
  prompt: string;
  boundWorkflowId?: string;
  boundWorkflowTitle?: string;
  text: string;
  structuredSpec?: StructuredDeliverableDraft | null;
  citations?: GroundingCitation[];
  latencyMs: number;
  usage?: {
    promptTokens?: number;
    outputTokens?: number;
  };
}

export interface SemanticMatchCandidate {
  builderId: string;
  builderName: string;
  berth: string;
  domain: string;
  similarityScore: number;
  pctMatch: number;
}

export function getAiModelPreset(modelId: AiModelId): AiModelPreset {
  return (
    AI_MODEL_CATALOG.find((m) => m.id === modelId) ?? AI_MODEL_CATALOG[0]
  );
}

export function getModesForEnd(end: WorkbenchEnd): AiTaskMode[] {
  return AI_TASK_MODES.filter((m) => m.end === end);
}

export function serializeDeliverableContext(
  yard: YardWorkspace,
  workflow: WorkflowDeliverable | null,
  people: PersonEntity[]
): string {
  const lines: string[] = [
    `Active Yard: ${yard.name} (${yard.domain})`,
    `Repository: ${yard.repoPath}`,
    `Summary: ${yard.tagline}`,
  ];

  if (!workflow) {
    lines.push(
      `Open Deliverables: ${yard.workflows.filter((w) => w.status !== 'Verified').length}/${yard.workflows.length}`
    );
    return lines.join('\n');
  }

  const owner = people.find((p) => p.id === workflow.assigneePersonId);
  lines.push(
    '',
    `Bound Deliverable: ${workflow.title}`,
    `Branch: ${workflow.branchName} · Status: ${workflow.status} · CI: ${workflow.ciStatus}`,
    `Assigned To: ${owner?.name ?? 'Collaborator'} (${workflow.assigneeRole})`,
    `Domain Constraint: ${workflow.domainConstraint}`,
    `Architectural Boundary: ${workflow.architecturalContract}`,
    `Definition of Done: ${workflow.definitionOfDone}`
  );

  if (workflow.commits.length > 0) {
    lines.push(
      `Recent Commits: ${workflow.commits
        .slice(-3)
        .map((c) => `${c.sha} (${c.message})`)
        .join('; ')}`
    );
  }

  if ((workflow.recoveryLog ?? []).length > 0) {
    const latestRec = workflow.recoveryLog![0];
    lines.push(
      `Latest Regression Log (${latestRec.ciRestored ? 'Restored' : 'Open'}): ${latestRec.trigger} — ${latestRec.diagnosis}`
    );
  }

  return lines.join('\n');
}

export function buildServerSystemInstruction(
  end: WorkbenchEnd,
  modeId: AiTaskModeId
): string {
  const personaDirective =
    end === 'founder'
      ? 'You are assisting a technical Founder / Product Owner inside ShipYards. Focus strictly on domain invariants, failure modes, verifiable acceptance criteria, and objective escrow readiness. Avoid fluff or generic product clichés.'
      : 'You are assisting a vetted Software Engineer inside ShipYards. Focus strictly on pure deterministic module boundaries, TypeScript/Node invariants, executable test suites (node:test), root-cause CI diagnostics, and minimal verified patches.';

  const mode = AI_TASK_MODES.find((m) => m.id === modeId);
  const modeNote = mode
    ? `Active workflow step: ${mode.label} — ${mode.description}`
    : '';

  return [
    personaDirective,
    modeNote,
    'Be direct, concrete, and concise. Anchor recommendations directly to the active Yard repository, deliverable constraints, and automated verification gates.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseStructuredDeliverableDraft(
  rawJson: string
): StructuredDeliverableDraft | null {
  try {
    const cleaned = rawJson
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned) as Partial<StructuredDeliverableDraft>;
    if (!parsed || typeof parsed !== 'object') return null;

    const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
    const domainConstraint =
      typeof parsed.domainConstraint === 'string'
        ? parsed.domainConstraint.trim()
        : '';
    const architecturalContract =
      typeof parsed.architecturalContract === 'string'
        ? parsed.architecturalContract.trim()
        : '';
    const definitionOfDone =
      typeof parsed.definitionOfDone === 'string'
        ? parsed.definitionOfDone.trim()
        : '';

    if (!title || !domainConstraint || !definitionOfDone) {
      return null;
    }

    return {
      title,
      domainConstraint,
      architecturalContract:
        architecturalContract ||
        'Isolate pure domain state transitions and invariants before wiring UI handlers.',
      definitionOfDone,
      suggestedRole:
        typeof parsed.suggestedRole === 'string' && parsed.suggestedRole.trim()
          ? parsed.suggestedRole.trim()
          : 'Backend developer',
      verificationChecklist: Array.isArray(parsed.verificationChecklist)
        ? parsed.verificationChecklist
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .slice(0, 5)
        : [],
    };
  } catch {
    return null;
  }
}

export function buildWorkflowInputFromAiDraft(
  draft: StructuredDeliverableDraft,
  assigneePersonId: string,
  modelLabel: string
): CreateWorkflowInput {
  return {
    title: draft.title,
    domainConstraint: draft.domainConstraint,
    architecturalContract: draft.architecturalContract,
    definitionOfDone: draft.definitionOfDone,
    assigneePersonId,
    aiTool: modelLabel,
  };
}

export function computeCosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

export function rankBuildersByEmbedding(
  queryVector: number[],
  builderVectors: Array<{ builder: BuilderProfile; vector: number[] }>
): SemanticMatchCandidate[] {
  return builderVectors
    .map(({ builder, vector }) => {
      const sim = computeCosineSimilarity(queryVector, vector);
      const clamped = Math.max(0, Math.min(1, sim));
      return {
        builderId: builder.id,
        builderName: builder.name,
        berth: builder.berth,
        domain: builder.domain,
        similarityScore: Number(clamped.toFixed(4)),
        pctMatch: Math.round(clamped * 100),
      };
    })
    .sort((a, b) => b.similarityScore - a.similarityScore);
}

export function appendAiRunHistory(
  history: AiRunResult[],
  nextRun: AiRunResult,
  limit = 16
): AiRunResult[] {
  return [nextRun, ...history.filter((r) => r.id !== nextRun.id)].slice(
    0,
    limit
  );
}
