import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import type { BuilderProfile, YardProject } from '../data/shipyardsData';
import type { YardWorkspace } from '../data/yardPipelineData';
import { getBuilderTrustTelemetry } from './founderOnboardingLogic';

export interface FooterPlatformMetrics {
  activeYards: number;
  verifiedBuilders: number;
  liveSandboxUrls: number;
  shippedLaunches: number;
  verifiedSignals: number;
}

export interface EmailValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function computeFooterPlatformMetrics({
  yards,
  builders,
  customTelemetry,
  graduatedProjects,
  baseProjects,
}: {
  yards: YardWorkspace[];
  builders: BuilderProfile[];
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
  graduatedProjects: YardProject[];
  baseProjects: YardProject[];
}): FooterPlatformMetrics {
  const uniqueShowcaseIds = new Set<string>([
    ...baseProjects.map((p) => p.id),
    ...graduatedProjects.map((p) => p.id),
  ]);

  const liveSandboxUrls = builders.reduce((sum, builder) => {
    const telemetry = getBuilderTrustTelemetry(builder.id, customTelemetry);
    return sum + telemetry.cliTracker.activeConcurrency;
  }, 0);

  const yardSignals = yards.reduce(
    (sum, yard) =>
      sum +
      yard.workflows.reduce((wfSum, wf) => wfSum + wf.commits.length, 0),
    0
  );
  const projectSignals = [...baseProjects, ...graduatedProjects].reduce(
    (sum, proj) => sum + proj.commits.length,
    0
  );

  return {
    activeYards: yards.length,
    verifiedBuilders: builders.length,
    liveSandboxUrls,
    shippedLaunches: uniqueShowcaseIds.size,
    verifiedSignals: yardSignals + projectSignals,
  };
}

export function validateDispatchEmail(rawEmail: string): EmailValidationResult {
  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized) {
    return {
      valid: false,
      normalized,
      error: 'Enter a work or engineering email address.',
    };
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!emailPattern.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Use a valid email format (e.g. founder@company.com).',
    };
  }

  return {
    valid: true,
    normalized,
  };
}
