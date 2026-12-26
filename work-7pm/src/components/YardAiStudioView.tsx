import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Columns2,
  Copy,
  Cpu,
  ExternalLink,
  Layers,
  Loader2,
  MessageSquarePlus,
  Play,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import type { BuilderProfile } from '../data/shipyardsData';
import type {
  DeliverableReviewVerdict,
  PersonEntity,
  YardWorkspace,
} from '../data/yardPipelineData';
import {
  AI_MODEL_CATALOG,
  GENERATION_MODEL_PRESETS,
  appendAiRunHistory,
  buildWorkflowInputFromAiDraft,
  getAiModelPreset,
  getModesForEnd,
  serializeDeliverableContext,
  type AiModelId,
  type AiRunResult,
  type AiTaskModeId,
  type SemanticMatchCandidate,
  type WorkbenchEnd,
} from '../utils/aiWorkbenchLogic';
import type { CreateWorkflowInput } from '../utils/yardPipelineLogic';
import { MagneticButton } from './MagneticButton';
import {
  CaliperFrame,
  PRECISION_EASE,
  PRECISION_SPRING,
} from './PrecisionPrimitives';

interface YardAiStudioViewProps {
  yard: YardWorkspace;
  people: PersonEntity[];
  actingPerson: PersonEntity;
  actingRole: string | null;
  builders: BuilderProfile[];
  initialWorkflowId?: string | null;
  onCreateDeliverableFromAi: (input: CreateWorkflowInput) => { error?: string; workflowId?: string };
  onAddReviewNoteFromAi: (
    workflowId: string,
    verdict: DeliverableReviewVerdict,
    note: string
  ) => { error?: string };
  onLogAiActivity: (summary: string) => void;
  onInspectBuilder: (builder: BuilderProfile) => void;
}

const STUDIO_HISTORY_STORAGE_KEY = 'shipyards_ai_studio_history_v1';

function loadPersistedRuns(yardId: string): AiRunResult[] {
  try {
    const raw = window.localStorage.getItem(
      `${STUDIO_HISTORY_STORAGE_KEY}_${yardId}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AiRunResult[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function YardAiStudioView({
  yard,
  people,
  actingPerson,
  actingRole,
  builders,
  initialWorkflowId = null,
  onCreateDeliverableFromAi,
  onAddReviewNoteFromAi,
  onLogAiActivity,
  onInspectBuilder,
}: YardAiStudioViewProps) {
  const defaultEnd: WorkbenchEnd =
    actingRole === 'Founder / Product owner' ? 'founder' : 'builder';

  const [end, setEnd] = useState<WorkbenchEnd>(defaultEnd);
  const [modeId, setModeId] = useState<AiTaskModeId>(() =>
    defaultEnd === 'founder' ? 'founder-spec-json' : 'builder-architecture'
  );
  const [compareMode, setCompareMode] = useState(false);
  const [primaryModelId, setPrimaryModelId] =
    useState<AiModelId>('hydrogen-medium');
  const [secondaryModelId, setSecondaryModelId] =
    useState<AiModelId>('flash-lite-fast');
  const [boundWorkflowId, setBoundWorkflowId] = useState<string>(
    initialWorkflowId ?? yard.workflows[0]?.id ?? ''
  );
  const [prompt, setPrompt] = useState('');

  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isMatching, setIsMatching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [activeRuns, setActiveRuns] = useState<AiRunResult[]>([]);
  const [runHistory, setRunHistory] = useState<AiRunResult[]>(() =>
    loadPersistedRuns(yard.id)
  );
  const [semanticMatches, setSemanticMatches] = useState<
    SemanticMatchCandidate[]
  >([]);
  const [semanticLatencyMs, setSemanticLatencyMs] = useState<number | null>(
    null
  );
  const [copiedRunId, setCopiedRunId] = useState<string | null>(null);

  const [specAssigneeId, setSpecAssigneeId] = useState<string>(
    () => yard.members[0]?.personId ?? people[0]?.id ?? 'aarav-mehta'
  );

  // Sync when active workspace or deep-linked workflow changes
  useEffect(() => {
    setRunHistory(loadPersistedRuns(yard.id));
    setActiveRuns([]);
    setSemanticMatches([]);
    setErrorMessage(null);
    setActionNotice(null);
    setSpecAssigneeId(yard.members[0]?.personId ?? people[0]?.id ?? 'aarav-mehta');
    if (
      initialWorkflowId &&
      yard.workflows.some((w) => w.id === initialWorkflowId)
    ) {
      setBoundWorkflowId(initialWorkflowId);
    } else {
      setBoundWorkflowId(yard.workflows[0]?.id ?? '');
    }
  }, [yard.id, initialWorkflowId, yard.members, yard.workflows, people]);

  useEffect(() => {
    if (initialWorkflowId && yard.workflows.some((w) => w.id === initialWorkflowId)) {
      setBoundWorkflowId(initialWorkflowId);
    }
  }, [initialWorkflowId, yard.workflows]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        `${STUDIO_HISTORY_STORAGE_KEY}_${yard.id}`,
        JSON.stringify(runHistory)
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [runHistory, yard.id]);

  // Check server model catalog readiness without touching keys
  useEffect(() => {
    let active = true;
    fetch('/api/ai/models')
      .then((res) => res.json())
      .then((data: { configured?: boolean }) => {
        if (active && typeof data.configured === 'boolean') {
          setServerConfigured(data.configured);
        }
      })
      .catch(() => {
        if (active) setServerConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const endModes = useMemo(() => getModesForEnd(end), [end]);
  const activeMode = useMemo(
    () => endModes.find((m) => m.id === modeId) ?? endModes[0],
    [endModes, modeId]
  );

  const boundWorkflow = useMemo(
    () => yard.workflows.find((w) => w.id === boundWorkflowId) ?? null,
    [yard.workflows, boundWorkflowId]
  );

  const contextText = useMemo(
    () => serializeDeliverableContext(yard, boundWorkflow, people),
    [yard, boundWorkflow, people]
  );

  function handleSwitchEnd(nextEnd: WorkbenchEnd) {
    setEnd(nextEnd);
    const nextModes = getModesForEnd(nextEnd);
    const firstMode = nextModes[0];
    setModeId(firstMode.id);
    setPrimaryModelId(firstMode.defaultModelId);
    setErrorMessage(null);
    setActionNotice(null);
  }

  function handleSelectMode(nextModeId: AiTaskModeId) {
    setModeId(nextModeId);
    const found = endModes.find((m) => m.id === nextModeId);
    if (found) {
      setPrimaryModelId(found.defaultModelId);
    }
    setErrorMessage(null);
  }

  async function handleRunAi(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed) {
      setErrorMessage('Enter an engineering prompt or click "Insert quick prompt" first.');
      return;
    }

    setIsRunning(true);
    setErrorMessage(null);
    setActionNotice(null);

    try {
      if (compareMode) {
        const res = await fetch('/api/ai/compare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            end,
            modeId: activeMode.id,
            primaryModelId,
            secondaryModelId,
            prompt: trimmed,
            contextText,
            boundWorkflowId: boundWorkflow?.id,
            boundWorkflowTitle: boundWorkflow?.title,
          }),
        });
        const data = (await res.json()) as {
          runs?: AiRunResult[];
          errors?: Array<{ modelId: string; message: string }>;
          error?: string;
        };

        if (!res.ok || !data.runs || data.runs.length === 0) {
          setErrorMessage(
            data.error ?? 'AI comparison request failed. Check server configuration.'
          );
          return;
        }

        setActiveRuns(data.runs);
        setRunHistory((prev) =>
          data.runs!.reduce((acc, run) => appendAiRunHistory(acc, run), prev)
        );
        onLogAiActivity(
          `Ran ${end === 'founder' ? 'Founder' : 'Builder'} End comparison (${data.runs
            .map((r) => r.modelLabel)
            .join(' vs ')}) on ${boundWorkflow?.title ?? yard.name}`
        );
        if (data.errors && data.errors.length > 0) {
          setErrorMessage(
            `Partial comparison: ${data.errors[0].modelId} returned ${data.errors[0].message}`
          );
        }
      } else {
        const res = await fetch('/api/ai/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            end,
            modeId: activeMode.id,
            modelId: primaryModelId,
            prompt: trimmed,
            contextText,
            boundWorkflowId: boundWorkflow?.id,
            boundWorkflowTitle: boundWorkflow?.title,
          }),
        });
        const data = (await res.json()) as { run?: AiRunResult; error?: string };

        if (!res.ok || !data.run) {
          setErrorMessage(
            data.error ?? 'AI model execution failed. Check server configuration.'
          );
          return;
        }

        setActiveRuns([data.run]);
        setRunHistory((prev) => appendAiRunHistory(prev, data.run!));
        onLogAiActivity(
          `Executed ${data.run.modelLabel} (${end === 'founder' ? 'Founder End' : 'Builder End'} · ${activeMode.label}) in ${data.run.latencyMs}ms`
        );
      }
    } catch {
      setErrorMessage(
        'Could not reach /api/ai endpoint. Ensure the Express server is running.'
      );
    } finally {
      setIsRunning(false);
    }
  }

  async function handleSemanticBuilderMatch() {
    const querySeed =
      prompt.trim() ||
      (boundWorkflow
        ? `${boundWorkflow.title}. ${boundWorkflow.domainConstraint}`
        : `${yard.name} (${yard.domain}): ${yard.tagline}`);

    setIsMatching(true);
    setErrorMessage(null);
    setActionNotice(null);

    try {
      const res = await fetch('/api/ai/match-builders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: querySeed,
          builders: builders.map((b) => ({
            id: b.id,
            name: b.name,
            berth: b.berth,
            domain: b.domain,
            summaryText: `${b.name}. ${b.domain}. ${b.stackSummary}. ${b.evidenceNotes.domain} ${b.evidenceNotes.direction}`,
          })),
        }),
      });
      const data = (await res.json()) as {
        matches?: SemanticMatchCandidate[];
        latencyMs?: number;
        error?: string;
      };
      if (!res.ok || !data.matches) {
        setErrorMessage(
          data.error ?? 'Semantic matching failed via gemini-embedding-2.'
        );
        return;
      }
      setSemanticMatches(data.matches);
      setSemanticLatencyMs(data.latencyMs ?? null);
      setActionNotice(
        `Ranked ${data.matches.length} verified builders via gemini-embedding-2 cosine similarity.`
      );
    } catch {
      setErrorMessage('Could not reach /api/ai/match-builders.');
    } finally {
      setIsMatching(false);
    }
  }

  function handleApplyStructuredSpec(run: AiRunResult) {
    if (!run.structuredSpec) return;
    const wfInput = buildWorkflowInputFromAiDraft(
      run.structuredSpec,
      specAssigneeId,
      run.modelLabel
    );
    const res = onCreateDeliverableFromAi(wfInput);
    if (res.error) {
      setErrorMessage(res.error);
      return;
    }
    setActionNotice(
      `Created deliverable "${run.structuredSpec.title}" inside ${yard.name}.`
    );
  }

  function handleAttachAsReviewNote(run: AiRunResult) {
    if (!boundWorkflow) return;
    const summaryExcerpt =
      run.text.length > 360 ? `${run.text.slice(0, 357)}…` : run.text;
    const res = onAddReviewNoteFromAi(
      boundWorkflow.id,
      'comment',
      `[${run.modelLabel} · ${end === 'founder' ? 'Founder End' : 'Builder End'}] ${summaryExcerpt}`
    );
    if (res.error) {
      setErrorMessage(res.error);
      return;
    }
    setActionNotice(`Posted AI analysis note onto "${boundWorkflow.title}".`);
  }

  const primaryPreset = getAiModelPreset(primaryModelId);

  return (
    <div data-testid="yard-ai-studio" className="space-y-5">
      {/* Top Dual-End Workbench Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-white/[0.08] bg-[#0D0D10] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Select collaboration end"
            className="inline-flex border border-white/[0.08] bg-[#09090B] p-0.5"
          >
            <button
              type="button"
              aria-pressed={end === 'founder'}
              data-testid="ai-end-founder"
              onClick={() => handleSwitchEnd('founder')}
              className={`relative h-8 px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                end === 'founder'
                  ? 'font-semibold text-[#09090B]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {end === 'founder' && (
                <motion.span
                  layoutId="ai-end-pill"
                  transition={PRECISION_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 bg-[#FAFAFA]"
                />
              )}
              <span className="relative z-10">Founder End · Scope &amp; Audit</span>
            </button>
            <button
              type="button"
              aria-pressed={end === 'builder'}
              data-testid="ai-end-builder"
              onClick={() => handleSwitchEnd('builder')}
              className={`relative h-8 px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                end === 'builder'
                  ? 'font-semibold text-[#09090B]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {end === 'builder' && (
                <motion.span
                  layoutId="ai-end-pill"
                  transition={PRECISION_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 bg-[#FAFAFA]"
                />
              )}
              <span className="relative z-10">Builder End · Architect &amp; Fix</span>
            </button>
          </div>

          <button
            type="button"
            aria-pressed={compareMode}
            data-testid="ai-compare-toggle"
            onClick={() => setCompareMode((prev) => !prev)}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 border px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
              compareMode
                ? 'border-[#34D399]/50 bg-[#10B981]/10 text-[#34D399]'
                : 'border-white/[0.12] bg-[#09090B] text-[#D4D4D8] hover:border-white/[0.24]'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
            Compare 2 Models
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="ai-bound-workflow"
            className="text-[11.5px] text-[#71717A]"
          >
            Context
          </label>
          <select
            id="ai-bound-workflow"
            value={boundWorkflowId}
            onChange={(e) => setBoundWorkflowId(e.target.value)}
            className="h-8 max-w-[260px] truncate border border-white/[0.1] bg-[#09090B] px-2.5 text-[12px] text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
          >
            <option value="">Entire {yard.name} Workspace</option>
            {yard.workflows.map((wf) => (
              <option key={wf.id} value={wf.id}>
                {wf.title} ({wf.status})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Hairline 2-Column Engineering Studio */}
      <div className="relative border border-white/[0.08] bg-[#09090B]">
        <CaliperFrame />
        <div className="grid grid-cols-1 lg:grid-cols-[296px_minmax(0,1fr)]">
        {/* Left Rail: Role Workflow Modes + Available Model Suite */}
        <aside className="min-w-0 divide-y divide-white/[0.08] border-b border-white/[0.08] bg-[#0D0D10] lg:border-r lg:border-b-0">
          <div className="p-4">
            <div className="mb-2.5 flex items-center justify-between text-[11.5px] text-[#A1A1AA]">
              <span className="font-medium">
                {end === 'founder'
                  ? 'Founder End Workflows'
                  : 'Builder End Workflows'}
              </span>
              <span className="font-mono-tabular text-[#71717A]">
                {endModes.length} modes
              </span>
            </div>

            <div className="space-y-1">
              {endModes.map((mode) => {
                const selected = activeMode.id === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    data-testid={`ai-mode-${mode.id}`}
                    onClick={() => handleSelectMode(mode.id)}
                    className={`relative flex w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left transition-colors ${
                      selected
                        ? 'text-[#FAFAFA]'
                        : 'text-[#A1A1AA] hover:bg-white/[0.03] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="ai-mode-highlight"
                        transition={PRECISION_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 border border-white/[0.2] bg-[#16161B]"
                      />
                    )}
                    <div className="relative z-10 flex w-full items-center justify-between gap-2 text-[12.5px] font-semibold">
                      <span>
                        {mode.step} {mode.label}
                      </span>
                      {mode.structuredSpecMode && (
                        <span className="font-mono-tabular shrink-0 whitespace-nowrap text-[10.5px] font-medium text-[#34D399]">
                          Emits task
                        </span>
                      )}
                    </div>
                    <p className="relative z-10 text-[11.5px] leading-snug text-[#71717A]">
                      {mode.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-4">
            <div className="mb-2.5 flex items-center justify-between text-[11.5px] text-[#A1A1AA]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                Live Model Catalog
              </span>
              <span className="font-mono-tabular text-[11px] text-[#71717A]">
                {AI_MODEL_CATALOG.length} active
              </span>
            </div>

            <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#09090B]">
              {AI_MODEL_CATALOG.map((model) => {
                const isSelected =
                  model.kind === 'generation' &&
                  (primaryModelId === model.id ||
                    (compareMode && secondaryModelId === model.id));
                return (
                  <button
                    key={model.id}
                    type="button"
                    disabled={model.kind === 'embedding'}
                    onClick={() => {
                      if (model.kind === 'generation') {
                        setPrimaryModelId(model.id);
                      }
                    }}
                    className={`flex w-full flex-col gap-0.5 px-3 py-2 text-left transition-colors disabled:cursor-default ${
                      isSelected
                        ? 'bg-[#141418]'
                        : 'hover:bg-white/[0.02] disabled:hover:bg-transparent'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="truncate text-[12px] font-medium text-[#FAFAFA]">
                        {model.label}
                      </span>
                      <span className="font-mono-tabular shrink-0 text-[10.5px] text-[#34D399]">
                        {model.speedTier}
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug text-[#71717A]">
                      {model.summary}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 text-[11px] text-[#71717A]">
              {serverConfigured === true ? (
                <span className="font-mono-tabular text-[#34D399]">
                  Server router ready · {actingPerson.name}
                </span>
              ) : serverConfigured === false ? (
                <span className="font-mono-tabular text-[#F59E0B]">
                  Server waiting for GEMINI_API_KEY in Secrets
                </span>
              ) : (
                <span className="font-mono-tabular">Checking router status…</span>
              )}
            </div>
          </div>
        </aside>

        {/* Right Canvas: Model Controls, Prompt Execution, Results & Yard Actions */}
        <div className="min-w-0 divide-y divide-white/[0.08]">
          {/* Prompt & Model Form */}
          <form onSubmit={handleRunAi} className="space-y-4 p-5">
            <div className="font-mono-tabular truncate text-[11.5px] text-[#A1A1AA]">
              {boundWorkflow ? (
                <>
                  Bound to{' '}
                  <span className="font-semibold text-[#FAFAFA]">
                    {boundWorkflow.title}
                  </span>{' '}
                  · <code>{boundWorkflow.branchName}</code>
                </>
              ) : (
                <>
                  Context:{' '}
                  <span className="font-semibold text-[#FAFAFA]">
                    {yard.name}
                  </span>{' '}
                  ({yard.domain})
                </>
              )}
            </div>

            {/* Model Selectors */}
            <div
              className={`grid gap-3 ${
                compareMode ? 'sm:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              <div>
                <label
                  htmlFor="ai-primary-model"
                  className="block text-[11.5px] font-medium text-[#A1A1AA]"
                >
                  {compareMode ? 'Primary Model (A)' : 'Active AI Model'}
                </label>
                <select
                  id="ai-primary-model"
                  value={primaryModelId}
                  onChange={(e) => setPrimaryModelId(e.target.value as AiModelId)}
                  className="mt-1.5 h-9 w-full border border-white/[0.1] bg-[#0D0D10] pr-8 pl-3 text-[12.5px] font-medium text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
                >
                  {GENERATION_MODEL_PRESETS.map((m) => (
                    <option key={m.id} value={m.id} className="bg-[#111114]">
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {compareMode && (
                <div>
                  <label
                    htmlFor="ai-secondary-model"
                    className="block text-[11.5px] font-medium text-[#A1A1AA]"
                  >
                    Comparison Model (B)
                  </label>
                  <select
                    id="ai-secondary-model"
                    value={secondaryModelId}
                    onChange={(e) =>
                      setSecondaryModelId(e.target.value as AiModelId)
                    }
                    className="mt-1.5 h-9 w-full border border-white/[0.1] bg-[#0D0D10] pr-8 pl-3 text-[12.5px] font-medium text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
                  >
                    {GENERATION_MODEL_PRESETS.map((m) => (
                      <option key={m.id} value={m.id} className="bg-[#111114]">
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="ai-studio-prompt"
                  className="text-[11.5px] font-medium text-[#A1A1AA]"
                >
                  {activeMode.step} {activeMode.label}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPrompt(activeMode.quickPrompt);
                    setErrorMessage(null);
                  }}
                  className="font-mono-tabular shrink-0 text-[11.5px] font-medium text-[#D4D4D8] underline decoration-white/25 underline-offset-4 hover:text-[#FAFAFA]"
                >
                  Insert quick prompt
                </button>
              </div>
              <textarea
                id="ai-studio-prompt"
                rows={4}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder={activeMode.promptPlaceholder}
                className="w-full border border-white/[0.1] bg-[#0D0D10] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#FAFAFA] placeholder-[#71717A] focus:border-white/[0.3] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="font-mono-tabular text-[11px] text-[#71717A]">
                {primaryPreset.useSearchGrounding
                  ? 'Google Search Grounding active · cites live web sources'
                  : activeMode.structuredSpecMode
                  ? 'Structured JSON schema active · emits Yard-ready deliverable'
                  : `Model: ${primaryPreset.sdkModel} · Depth: ${
                      primaryPreset.thinkingLevel ?? 'AUTO'
                    }`}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isMatching || isRunning}
                  onClick={handleSemanticBuilderMatch}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 border border-white/[0.14] bg-[#0D0D10] px-3 text-[12px] font-medium whitespace-nowrap text-[#FAFAFA] transition-colors hover:border-white/[0.28] hover:bg-[#141418] disabled:opacity-50"
                >
                  {isMatching ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Users className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                  )}
                  Semantic Match (Embedding 2)
                </button>

                <MagneticButton
                  type="submit"
                  disabled={isRunning || isMatching}
                  data-testid="ai-run-submit"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 bg-[#FAFAFA] px-4 text-[12.5px] font-semibold whitespace-nowrap text-[#09090B] transition-colors hover:bg-[#E4E4E7] disabled:opacity-50"
                >
                  {isRunning ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {compareMode ? 'Run Model Comparison' : 'Run AI Model'}
                </MagneticButton>
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                data-testid="ai-error-banner"
                className="flex flex-wrap items-center justify-between gap-2.5 border border-[#F59E0B]/35 bg-[#F59E0B]/[0.07] px-3.5 py-2.5 text-[12px] text-[#F59E0B]"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{errorMessage}</span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {primaryModelId !== 'flash-lite-fast' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPrimaryModelId('flash-lite-fast');
                        setErrorMessage(null);
                      }}
                      className="border border-[#F59E0B]/40 bg-[#0D0D10] px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[#F59E0B] hover:border-[#F59E0B]"
                    >
                      Switch to Flash Lite
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isRunning}
                    className="border border-[#F59E0B]/40 bg-[#0D0D10] px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[#FAFAFA] hover:border-[#FAFAFA]"
                  >
                    Retry
                  </button>
                </div>
              </div>
            )}

            {actionNotice && (
              <p
                role="status"
                className="flex items-center gap-1.5 text-[12px] font-medium text-[#34D399]"
              >
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {actionNotice}
              </p>
            )}
          </form>

          {/* Active Model Output / Side-by-Side Comparison */}
          <AnimatePresence>
            {activeRuns.length > 0 && (
              <motion.div
                key="ai-results-panel"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.22, ease: PRECISION_EASE }}
                data-testid="ai-results-panel"
                className={`grid divide-y divide-white/[0.08] ${
                  activeRuns.length > 1
                    ? 'xl:grid-cols-2 xl:divide-x xl:divide-y-0'
                    : 'grid-cols-1'
                }`}
              >
                {activeRuns.map((run) => (
                <div key={run.id} className="min-w-0 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                    <div>
                      <div className="text-[13px] font-semibold text-[#FAFAFA]">
                        {run.modelLabel}
                      </div>
                      <div className="font-mono-tabular mt-0.5 text-[11px] text-[#71717A]">
                        {run.sdkModel} · {run.latencyMs}ms
                        {typeof run.usage?.outputTokens === 'number'
                          ? ` · ${run.usage.outputTokens} tokens`
                          : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(run.text).catch(() => {});
                        setCopiedRunId(run.id);
                        window.setTimeout(() => setCopiedRunId(null), 1600);
                      }}
                      className="inline-flex h-7 items-center gap-1 border border-white/[0.12] bg-[#0D0D10] px-2.5 text-[11px] font-medium text-[#D4D4D8] hover:border-white/[0.24] hover:text-[#FAFAFA]"
                    >
                      {copiedRunId === run.id ? (
                        <Check className="h-3 w-3 text-[#34D399]" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      {copiedRunId === run.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <pre className="mt-3 max-h-[380px] overflow-y-auto border border-white/[0.06] bg-[#0D0D10] p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-[#E4E4E7]">
                    {run.text}
                  </pre>

                  {/* Grounding Web Citations */}
                  {run.citations && run.citations.length > 0 && (
                    <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-3">
                      <div className="text-[11px] font-medium text-[#A1A1AA]">
                        Verified Web Grounding Sources
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {run.citations.slice(0, 5).map((cite) => (
                          <a
                            key={cite.uri}
                            href={cite.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 border border-white/[0.1] bg-[#0D0D10] px-2 py-1 text-[11px] text-[#34D399] hover:border-[#34D399]/50"
                          >
                            <span className="max-w-[200px] truncate">
                              {cite.title}
                            </span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* End-to-End ShipYards Yard Actions */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.06] pt-3">
                    {run.structuredSpec ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`spec-assign-${run.id}`}
                          className="sr-only"
                        >
                          Assign generated deliverable
                        </label>
                        <select
                          id={`spec-assign-${run.id}`}
                          value={specAssigneeId}
                          onChange={(e) => setSpecAssigneeId(e.target.value)}
                          className="h-8 border border-white/[0.12] bg-[#0D0D10] px-2.5 text-[11.5px] text-[#FAFAFA] focus:outline-none"
                        >
                          {yard.members.map((m) => {
                            const person = people.find((p) => p.id === m.personId);
                            if (!person) return null;
                            return (
                              <option key={m.personId} value={m.personId}>
                                {person.name} ({m.role})
                              </option>
                            );
                          })}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleApplyStructuredSpec(run)}
                          className="inline-flex h-8 shrink-0 items-center gap-1.5 bg-[#34D399] px-3 text-[11.5px] font-semibold whitespace-nowrap text-[#09090B] hover:bg-[#6EE7B7]"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Create Deliverable in {yard.name}
                        </button>
                      </div>
                    ) : (
                      <span className="font-mono-tabular text-[11px] text-[#71717A]">
                        {run.end === 'founder' ? 'Founder End' : 'Builder End'}
                      </span>
                    )}

                    {boundWorkflow && (
                      <button
                        type="button"
                        onClick={() => handleAttachAsReviewNote(run)}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 border border-white/[0.14] bg-[#0D0D10] px-3 text-[11.5px] font-medium whitespace-nowrap text-[#FAFAFA] hover:border-white/[0.28]"
                      >
                        <MessageSquarePlus
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Attach to {boundWorkflow.title}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Semantic Builder Vector Ranking Panel (Gemini Embedding 2) */}
          <AnimatePresence>
            {semanticMatches.length > 0 && (
              <motion.div
                key="ai-semantic-matches"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.22, ease: PRECISION_EASE }}
                data-testid="ai-semantic-matches"
                className="p-5"
              >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#FAFAFA]">
                  <Sparkles
                    className="h-3.5 w-3.5 text-[#34D399]"
                    aria-hidden="true"
                  />
                  Semantic Domain Ranking (gemini-embedding-2)
                </div>
                {semanticLatencyMs !== null && (
                  <span className="font-mono-tabular text-[11px] text-[#71717A]">
                    {semanticLatencyMs}ms vector match
                  </span>
                )}
              </div>

              <div className="grid divide-y divide-white/[0.06] border border-white/[0.08] md:grid-cols-2 md:divide-x lg:grid-cols-3">
                {semanticMatches.slice(0, 6).map((item) => {
                  const matchedProfile = builders.find(
                    (b) => b.id === item.builderId
                  );
                  return (
                    <div
                      key={item.builderId}
                      className="flex flex-col justify-between bg-[#0D0D10] p-3.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-[#FAFAFA]">
                            {item.builderName}
                          </span>
                          <span className="font-mono-tabular text-[12px] font-semibold text-[#34D399]">
                            {item.pctMatch}% match
                          </span>
                        </div>
                        <div className="mt-1 text-[11.5px] text-[#A1A1AA]">
                          {item.domain}
                        </div>
                      </div>

                      <div className="font-mono-tabular mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2 text-[11px] text-[#71717A]">
                        <span>Berth #{item.berth}</span>
                        {matchedProfile && (
                          <button
                            type="button"
                            onClick={() => onInspectBuilder(matchedProfile)}
                            className="inline-flex items-center gap-1 text-[#D4D4D8] hover:text-[#FAFAFA]"
                          >
                            Inspect
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Persistent Run History Strip */}
          {runHistory.length > 0 && (
            <div className="bg-[#0D0D10] p-5">
              <div className="mb-2.5 flex items-center justify-between text-[12px]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#A1A1AA]">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  Saved AI Session History ({runHistory.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRunHistory([]);
                    setActiveRuns([]);
                  }}
                  className="text-[11px] text-[#71717A] hover:text-[#D4D4D8]"
                >
                  Clear history
                </button>
              </div>

              <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#09090B]">
                {runHistory.slice(0, 6).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveRuns([item])}
                    className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[12px] transition-colors hover:bg-white/[0.025]"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-mono-tabular mr-2 text-[11px] text-[#34D399]">
                        {item.end === 'founder' ? 'Founder' : 'Builder'}
                      </span>
                      <span className="truncate font-medium text-[#FAFAFA]">
                        {item.prompt}
                      </span>
                    </div>
                    <span className="font-mono-tabular shrink-0 text-[11px] text-[#71717A]">
                      {item.modelLabel} · {item.latencyMs}ms
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
