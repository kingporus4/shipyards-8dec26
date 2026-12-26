import { useState } from 'react';
import { motion } from 'motion/react';
import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import {
  BUILDERS,
  PROJECTS,
  YARD_CATEGORIES,
  type BuilderProfile,
  type ProjectCategory,
  type YardProject,
} from '../data/shipyardsData';
import type { YardWorkspace as YardWorkspaceModel } from '../data/yardPipelineData';
import type { PlatformSession } from '../utils/authLogic';
import { filterYardProjects } from '../utils/shipyardsLogic';
import { ProjectCard } from './ProjectCard';
import { YardWorkspace, type YardExternalCommand } from './YardWorkspace';

export type YardPageMode = 'workspace' | 'showcase';

interface YardPageProps {
  session?: PlatformSession | null;
  yards: YardWorkspaceModel[];
  onYardsChange: React.Dispatch<React.SetStateAction<YardWorkspaceModel[]>>;
  activeYardId: string;
  onSelectYardId: (yardId: string) => void;
  graduatedProjects: YardProject[];
  builders?: BuilderProfile[];
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
  mode?: YardPageMode;
  externalCommand?: YardExternalCommand;
  onModeChange?: (mode: YardPageMode) => void;
  onGraduateProject: (project: YardProject) => void;
  onInspectProject: (project: YardProject) => void;
  onInspectBuilder: (builder: BuilderProfile) => void;
  onResetWorkspaceDemo: () => void;
}

export function YardPage({
  session = null,
  yards,
  onYardsChange,
  activeYardId,
  onSelectYardId,
  graduatedProjects,
  builders = BUILDERS,
  customTelemetry,
  mode: controlledMode,
  externalCommand = null,
  onModeChange,
  onGraduateProject,
  onInspectProject,
  onInspectBuilder,
  onResetWorkspaceDemo,
}: YardPageProps) {
  const [internalMode, setInternalMode] = useState<YardPageMode>('workspace');
  const mode = controlledMode ?? internalMode;
  const setMode = (nextMode: YardPageMode) => {
    setInternalMode(nextMode);
    onModeChange?.(nextMode);
  };
  const [activeCategory, setActiveCategory] = useState<ProjectCategory>('all');
  const allShowcaseProjects = [...graduatedProjects, ...PROJECTS];
  const filteredProjects = filterYardProjects(
    allShowcaseProjects,
    activeCategory
  );

  return (
    <div className="mx-auto max-w-[1360px] overflow-x-hidden px-5 py-6 sm:px-8">
      {mode === 'workspace' ? (
        <YardWorkspace
          session={session}
          yards={yards}
          onYardsChange={onYardsChange}
          activeYardId={activeYardId}
          onSelectYardId={onSelectYardId}
          graduatedProjects={graduatedProjects}
          builders={builders}
          customTelemetry={customTelemetry}
          externalCommand={externalCommand}
          showcaseCount={allShowcaseProjects.length}
          onOpenShowcase={() => setMode('showcase')}
          onGraduateProject={onGraduateProject}
          onInspectBuilder={onInspectBuilder}
          onResetWorkspaceDemo={onResetWorkspaceDemo}
        />
      ) : (
        <>
          <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMode('workspace')}
                className="mb-2 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                ← Back to Projects
              </button>
              <h1
                className="text-[24px] leading-[1.15] font-semibold tracking-[-0.02em] text-[#FAFAFA] sm:text-[28px]"
                style={{ textWrap: 'balance' }}
              >
                Shipped Showcase ({allShowcaseProjects.length})
              </h1>
              <p className="mt-1 max-w-[52em] text-[13.5px] leading-relaxed text-[#A1A1AA]">
                Verified launches synced directly from connected repositories and CI runs.
              </p>
            </div>
          </div>

          <div className="my-6 flex flex-wrap items-center justify-between gap-4">
            <div
              role="group"
              aria-label="Filter projects by category"
              className="inline-flex flex-wrap border border-white/[0.08] bg-[#111114] p-0.5"
            >
              {YARD_CATEGORIES.map((category) => {
                const isActive = activeCategory === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setActiveCategory(category.id)}
                    className={`relative inline-flex h-8 shrink-0 items-center whitespace-nowrap px-3.5 text-[13px] font-medium transition-colors ${
                      isActive
                        ? 'text-[#FAFAFA]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="yard-filter-pill"
                        transition={{
                          type: 'spring',
                          stiffness: 480,
                          damping: 38,
                        }}
                        className="absolute inset-0 bg-[#27272A]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{category.label}</span>
                  </button>
                );
              })}
            </div>

            <span className="font-mono-tabular text-[12.5px] text-[#71717A]">
              {filteredProjects.length}{' '}
              {filteredProjects.length === 1 ? 'project' : 'projects'} shown
            </span>
          </div>

          {filteredProjects.length > 0 ? (
            <div
              data-testid="yard-grid"
              className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"
            >
              {filteredProjects.map((project, index) => (
                <motion.div
                  key={`${activeCategory}-${project.id}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.2,
                    delay: Math.min(index * 0.035, 0.14),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="flex [&>*]:w-full"
                >
                  <ProjectCard project={project} onInspect={onInspectProject} />
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="border border-white/[0.08] bg-[#09090B] p-10 text-center">
              <p className="text-[15px] text-[#A1A1AA]">
                No projects match this category yet.
              </p>
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className="mt-4 inline-flex h-9 items-center border border-white/[0.12] px-4 text-[13.5px] font-medium text-[#FAFAFA] hover:bg-white/[0.06]"
              >
                Reset filter
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
