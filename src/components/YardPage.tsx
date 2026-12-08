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
    <div className="mx-auto max-w-[1360px] overflow-x-hidden px-5 py-7 sm:px-8 lg:py-9">
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 flex-1">
          <h1
            className="text-[26px] leading-[1.1] font-bold tracking-[-0.025em] text-[#FAFAFA] sm:text-[32px]"
            style={{ textWrap: 'balance' }}
          >
            {mode === 'workspace' ? 'The Yard' : 'Shipped Showcase'}
          </h1>
          <p className="mt-1.5 max-w-[52em] text-[14px] leading-relaxed text-[#A1A1AA]">
            {mode === 'workspace' ? (
              <>
                Scope deliverables, verify CI checks, and sign off on working
                releases with{' '}
                <strong className="font-medium text-[#FAFAFA]">
                  3-phase custody
                </strong>
                .
              </>
            ) : (
              <>
                Verified launches synced directly from connected repositories —{' '}
                <strong className="font-medium text-[#FAFAFA]">
                  active build
                </strong>
                ,{' '}
                <strong className="font-medium text-[#FAFAFA]">
                  live in production
                </strong>
                , or{' '}
                <strong className="font-medium text-[#FAFAFA]">
                  iterating
                </strong>
                .
              </>
            )}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Yard view mode"
          className="inline-flex shrink-0 border border-white/[0.08] bg-[#111114] p-0.5"
        >
          {(
            [
              { id: 'workspace', label: 'Workspaces' },
              {
                id: 'showcase',
                label: `Shipped Showcase (${allShowcaseProjects.length})`,
              },
            ] as const
          ).map((item) => {
            const isSelected = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setMode(item.id)}
                className={`relative inline-flex h-8 shrink-0 items-center whitespace-nowrap px-3.5 text-[13px] font-medium transition-colors ${
                  isSelected
                    ? 'text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="yard-mode-pill"
                    transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                    className="absolute inset-0 bg-[#27272A]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {mode === 'workspace' ? (
        <div className="pt-6">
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
            onGraduateProject={onGraduateProject}
            onInspectBuilder={onInspectBuilder}
            onResetWorkspaceDemo={onResetWorkspaceDemo}
          />
        </div>
      ) : (
        <>
          <div className="my-7 flex flex-wrap items-center justify-between gap-4">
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

          <p className="mt-8 text-[12.5px] text-[#71717A]">
            All listed launches sync directly from connected GitHub repositories
            and CI verification runs.
          </p>
        </>
      )}
    </div>
  );
}
