import type { YardWorkspace } from '../data/yardPipelineData';

export interface WorkspaceMomentum {
  totalDeliverables: number;
  verifiedCount: number;
  ciPassingCount: number;
  inBuildCount: number;
  scopedCount: number;
  stepsDone: number;
  stepsTotal: number;
  completionPct: number;
  escrowReleasedUsd: number;
  escrowTotalUsd: number;
  escrowPct: number;
  readinessLabel: string;
  readinessTone: 'emerald' | 'amber' | 'neutral';
}

export function computeWorkspaceMomentum(yard: YardWorkspace): WorkspaceMomentum {
  const totalDeliverables = yard.workflows.length;

  let verifiedCount = 0;
  let ciPassingCount = 0;
  let inBuildCount = 0;
  let scopedCount = 0;
  let stepsDone = 0;
  let stepsTotal = 0;

  for (const wf of yard.workflows) {
    if (wf.status === 'Verified') verifiedCount += 1;
    else if (wf.status === 'Checks Passing') ciPassingCount += 1;
    else if (wf.status === 'Executing') inBuildCount += 1;
    else scopedCount += 1;

    for (const stage of wf.stages) {
      stepsTotal += 1;
      if (stage.completed) stepsDone += 1;
    }
  }

  const completionPct =
    stepsTotal > 0 ? Math.round((stepsDone / stepsTotal) * 100) : 0;

  const escrowTotalUsd = yard.escrow?.totalBudgetUsd ?? 0;
  const escrowReleasedUsd = yard.escrow
    ? yard.escrow.phases
        .filter((p) => p.state === 'Released')
        .reduce((sum, p) => sum + p.amountUsd, 0)
    : 0;
  const escrowPct =
    escrowTotalUsd > 0
      ? Math.round((escrowReleasedUsd / escrowTotalUsd) * 100)
      : 0;

  const isDisputed =
    yard.escrow?.escrowStatus === 'Dispute Hold · Funds Protected';

  let readinessLabel = 'Ready to scope';
  let readinessTone: 'emerald' | 'amber' | 'neutral' = 'neutral';

  if (isDisputed) {
    readinessLabel = 'Escrow hold';
    readinessTone = 'amber';
  } else if (totalDeliverables > 0 && verifiedCount === totalDeliverables) {
    readinessLabel = 'All verified';
    readinessTone = 'emerald';
  } else if (ciPassingCount > 0) {
    readinessLabel = `${ciPassingCount} awaiting sign-off`;
    readinessTone = 'emerald';
  } else if (inBuildCount > 0) {
    readinessLabel = `${inBuildCount} in build`;
    readinessTone = 'amber';
  } else if (totalDeliverables > 0) {
    readinessLabel = `${scopedCount} scoped`;
    readinessTone = 'neutral';
  }

  return {
    totalDeliverables,
    verifiedCount,
    ciPassingCount,
    inBuildCount,
    scopedCount,
    stepsDone,
    stepsTotal,
    completionPct,
    escrowReleasedUsd,
    escrowTotalUsd,
    escrowPct,
    readinessLabel,
    readinessTone,
  };
}
