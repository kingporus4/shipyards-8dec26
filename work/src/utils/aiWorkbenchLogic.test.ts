import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDERS } from '../data/shipyardsData';
import { INITIAL_YARDS, PEOPLE_DIRECTORY } from '../data/yardPipelineData';
import {
  AI_MODEL_CATALOG,
  appendAiRunHistory,
  buildServerSystemInstruction,
  buildWorkflowInputFromAiDraft,
  computeCosineSimilarity,
  getAiModelPreset,
  getModesForEnd,
  parseStructuredDeliverableDraft,
  rankBuildersByEmbedding,
  serializeDeliverableContext,
  type AiRunResult,
} from './aiWorkbenchLogic';

test('AI_MODEL_CATALOG exposes only standard non-paid Gemini models and valid thinking configurations', () => {
  const paidOnlyModels = new Set([
    'gemini-4-carbon',
    'gemini-4-neon',
    'gemini-4-argon',
    'gemini-3-pro-image',
    'gemini-nano-banana-2.1',
    'gemini-3.1-flash-lite-image',
    'gemini-omni-1.2-flash',
    'genie-4',
    'lyria-3-clip-preview',
    'lyria-3-pro-preview',
  ]);

  assert.ok(AI_MODEL_CATALOG.length >= 6);
  for (const preset of AI_MODEL_CATALOG) {
    assert.equal(paidOnlyModels.has(preset.sdkModel), false);
  }

  assert.equal(getAiModelPreset('hydrogen-high').thinkingLevel, 'HIGH');
  assert.equal(getAiModelPreset('hydrogen-search').useSearchGrounding, true);
  assert.equal(getAiModelPreset('flash-lite-fast').sdkModel, 'gemini-3.1-flash-lite');
});

test('getModesForEnd isolates Founder End and Builder End workflows cleanly', () => {
  const founderModes = getModesForEnd('founder');
  const builderModes = getModesForEnd('builder');

  assert.ok(founderModes.length >= 3);
  assert.ok(builderModes.length >= 4);
  assert.ok(founderModes.every((m) => m.end === 'founder'));
  assert.ok(builderModes.every((m) => m.end === 'builder'));
  assert.ok(founderModes.some((m) => m.structuredSpecMode === true));

  const founderSystem = buildServerSystemInstruction('founder', 'founder-spec-json');
  const builderSystem = buildServerSystemInstruction('builder', 'builder-unit-tests');
  assert.ok(founderSystem.includes('Founder'));
  assert.ok(builderSystem.includes('Software Engineer'));
});

test('serializeDeliverableContext captures bound workflow constraints, commits, and recovery history', () => {
  const yard = INITIAL_YARDS[0];
  const wf = yard.workflows[0];
  const contextText = serializeDeliverableContext(yard, wf, PEOPLE_DIRECTORY);

  assert.ok(contextText.includes(yard.name));
  assert.ok(contextText.includes(wf.title));
  assert.ok(contextText.includes(wf.domainConstraint));
  assert.ok(contextText.includes(wf.definitionOfDone));
  assert.ok(contextText.includes(wf.branchName));

  const workspaceOnly = serializeDeliverableContext(yard, null, PEOPLE_DIRECTORY);
  assert.ok(workspaceOnly.includes('Open Deliverables:'));
});

test('parseStructuredDeliverableDraft validates typed spec JSON and maps cleanly to CreateWorkflowInput', () => {
  const raw = `\`\`\`json
  {
    "title": "Invoice Dispute Freeze Gate",
    "domainConstraint": "Freeze escrow tranches automatically if settlement totals differ by more than 1 cent.",
    "architecturalContract": "Pure TypeScript ledger diff check invoked before payout state change.",
    "definitionOfDone": "Unit tests verify zero-drift currency matching across 10 fixtures.",
    "suggestedRole": "Backend developer",
    "verificationChecklist": ["Assert exact cent diff", "Run CI regression gate"]
  }
  \`\`\``;

  const parsed = parseStructuredDeliverableDraft(raw);
  assert.ok(parsed);
  assert.equal(parsed!.title, 'Invoice Dispute Freeze Gate');
  assert.equal(parsed!.verificationChecklist.length, 2);

  const workflowInput = buildWorkflowInputFromAiDraft(
    parsed!,
    'aarav-mehta',
    'Gemini 4 Hydrogen · Balanced Studio'
  );
  assert.equal(workflowInput.assigneePersonId, 'aarav-mehta');
  assert.equal(workflowInput.aiTool, 'Gemini 4 Hydrogen · Balanced Studio');

  assert.equal(parseStructuredDeliverableDraft('{invalid json'), null);
  assert.equal(parseStructuredDeliverableDraft(JSON.stringify({ title: 'Only title' })), null);
});

test('computeCosineSimilarity and rankBuildersByEmbedding score semantic matches accurately', () => {
  assert.equal(computeCosineSimilarity([1, 0], [1, 0]), 1);
  assert.equal(computeCosineSimilarity([1, 0], [0, 1]), 0);

  const ranked = rankBuildersByEmbedding([1, 0, 0], [
    { builder: BUILDERS[0], vector: [0.9, 0.1, 0] },
    { builder: BUILDERS[1], vector: [0.2, 0.9, 0] },
  ]);

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].builderId, BUILDERS[0].id);
  assert.ok(ranked[0].pctMatch > ranked[1].pctMatch);
});

test('appendAiRunHistory prepends newest runs, deduplicates by id, and enforces history cap', () => {
  const sampleRun = (id: string): AiRunResult => ({
    id,
    timestamp: 'Just now',
    end: 'builder',
    modeId: 'builder-unit-tests',
    modelId: 'hydrogen-medium',
    modelLabel: 'Gemini 4 Hydrogen · Balanced Studio',
    sdkModel: 'gemini-4-hydrogen',
    prompt: 'Write tests',
    text: 'assert.equal(1, 1);',
    latencyMs: 320,
  });

  let history: AiRunResult[] = [];
  for (let i = 1; i <= 20; i += 1) {
    history = appendAiRunHistory(history, sampleRun(`run-${i}`), 16);
  }
  assert.equal(history.length, 16);
  assert.equal(history[0].id, 'run-20');
});
