import type { DeliverableStatus } from './lifecycle.ts';

export interface MomentumInput {
  deliverables: Array<{ status: DeliverableStatus; stages: Array<{ completed: boolean }> }>;
}

export interface WorkspaceMomentum {
  totalDeliverables: number;
  verifiedCount: number;
  checksPassingCount: number;
  inBuildCount: number;
  scopedCount: number;
  stepsDone: number;
  stepsTotal: number;
  completionPct: number;
  readinessLabel: string;
  readinessTone: 'emerald' | 'amber' | 'neutral';
}

/**
 * Server-side mirror of the workspace Momentum Strip: every figure is derived
 * from persisted state so the UI never has to compute truth on the client.
 */
export function computeMomentum(input: MomentumInput): WorkspaceMomentum {
  let verifiedCount = 0;
  let checksPassingCount = 0;
  let inBuildCount = 0;
  let scopedCount = 0;
  let stepsDone = 0;
  let stepsTotal = 0;

  for (const d of input.deliverables) {
    switch (d.status) {
      case 'verified':
        verifiedCount += 1;
        break;
      case 'checks_passing':
        checksPassingCount += 1;
        break;
      case 'executing':
        inBuildCount += 1;
        break;
      default:
        scopedCount += 1;
    }
    for (const s of d.stages) {
      stepsTotal += 1;
      if (s.completed) stepsDone += 1;
    }
  }

  const totalDeliverables = input.deliverables.length;
  const completionPct = stepsTotal > 0 ? Math.round((stepsDone / stepsTotal) * 100) : 0;

  let readinessLabel = 'Ready to scope';
  let readinessTone: WorkspaceMomentum['readinessTone'] = 'neutral';
  if (totalDeliverables > 0 && verifiedCount === totalDeliverables) {
    readinessLabel = 'All verified';
    readinessTone = 'emerald';
  } else if (checksPassingCount > 0) {
    readinessLabel = `${checksPassingCount} awaiting sign-off`;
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
    checksPassingCount,
    inBuildCount,
    scopedCount,
    stepsDone,
    stepsTotal,
    completionPct,
    readinessLabel,
    readinessTone,
  };
}
