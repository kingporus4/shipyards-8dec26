import { ArrowUpRight, GitBranch } from 'lucide-react';
import type { YardProject } from '../data/shipyardsData';

interface ProjectCardProps {
  project: YardProject;
  onInspect: (project: YardProject) => void;
}

export function ProjectCard({ project, onInspect }: ProjectCardProps) {
  return (
    <article className="flex flex-col border border-white/[0.08] bg-[#0D0D10] p-5 transition-colors hover:border-white/[0.16] hover:bg-[#111114]">
      <div className="flex items-center justify-between gap-3 text-[12px] text-[#A1A1AA]">
        <span className="font-mono-tabular text-[#71717A]">
          Berth {project.berthNo} · {project.categoryLabel}
        </span>
        <span
          className={`font-medium ${
            project.warn ? 'text-[#F59E0B]' : 'text-[#34D399]'
          }`}
        >
          {project.state}
        </span>
      </div>

      <h3 className="mt-3 text-[18px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
        {project.title}
      </h3>

      <p className="mt-2 flex-1 text-[14px] leading-relaxed text-[#A1A1AA]">
        {project.description}
      </p>

      <div className="font-mono-tabular mt-4 flex items-center gap-2 text-[12px] text-[#71717A]">
        <GitBranch className="h-3.5 w-3.5 shrink-0 text-[#52525B]" aria-hidden="true" />
        <span className="truncate">{project.stack}</span>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
        <span className="text-[13px] font-medium text-[#D4D4D8]">
          {project.builderName}
        </span>

        <button
          type="button"
          onClick={() => onInspect(project)}
          aria-label={`Inspect ${project.title}`}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.24] hover:bg-white/[0.08]"
        >
          Inspect
          <ArrowUpRight className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
