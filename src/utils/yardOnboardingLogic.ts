export type YardSetupStepId = 'github' | 'work-graph' | 'deliverable';

export interface YardSetupStep {
  id: YardSetupStepId;
  index: number;
  title: string;
  description: string;
  actionLabel: string;
  done: boolean;
}

export interface YardSetupSummary {
  steps: YardSetupStep[];
  completedCount: number;
  totalCount: number;
  allDone: boolean;
  progressPct: number;
}

/**
 * Computes the guided first-time setup checklist for the active workspace from
 * real user actions rather than mock progress flags.
 */
export function computeYardSetupChecklist(params: {
  githubChecked: boolean;
  visitedWorkGraph: boolean;
  hasDeliverableActivity: boolean;
}): YardSetupSummary {
  const steps: YardSetupStep[] = [
    {
      id: 'github',
      index: 1,
      title: 'Check GitHub sync',
      description: 'Verify live branch and commit status for the linked repository.',
      actionLabel: 'Check repo',
      done: params.githubChecked,
    },
    {
      id: 'work-graph',
      index: 2,
      title: 'Explore workflow tree',
      description: 'Open the visual dependency map with zoom, pan, and minimap.',
      actionLabel: 'Open map',
      done: params.visitedWorkGraph,
    },
    {
      id: 'deliverable',
      index: 3,
      title: 'Review a deliverable',
      description: 'Inspect a task, run checks, or add a new scoped step.',
      actionLabel: 'View board',
      done: params.hasDeliverableActivity,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const totalCount = steps.length;

  return {
    steps,
    completedCount,
    totalCount,
    allDone: completedCount === totalCount,
    progressPct: Math.round((completedCount / totalCount) * 100),
  };
}
