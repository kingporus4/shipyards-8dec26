import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Compass,
  FolderGit2,
  Layers,
  Search,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import {
  BUILDERS,
  PROJECTS,
  type BuilderProfile,
  type ViewId,
  type YardProject,
} from '../data/shipyardsData';
import type { YardWorkspace } from '../data/yardPipelineData';
import {
  searchCommandEntries,
  type CommandActionEntry,
  type CommandEntry,
} from '../utils/shipyardsLogic';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (view: ViewId) => void;
  onSelectWorkspace?: (workspace: YardWorkspace) => void;
  onExecuteAction?: (actionId: string) => void;
  onInspectBuilder: (builder: BuilderProfile) => void;
  onInspectProject: (project: YardProject) => void;
  actions?: CommandActionEntry[];
  builders?: BuilderProfile[];
  projects?: YardProject[];
  workspaces?: YardWorkspace[];
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function CommandPalette({
  isOpen,
  onClose,
  onNavigate,
  onSelectWorkspace,
  onExecuteAction,
  onInspectBuilder,
  onInspectProject,
  actions = [],
  builders = BUILDERS,
  projects = PROJECTS,
  workspaces = [],
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const results = useMemo(
    () => searchCommandEntries(query, builders, projects, workspaces, actions),
    [query, builders, projects, workspaces, actions]
  );

  // Reset search state and focus input whenever the palette opens
  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  // Keep active index clamped when filtered results shrink
  useEffect(() => {
    if (results.flat.length === 0) {
      setActiveIndex(0);
    } else if (activeIndex >= results.flat.length) {
      setActiveIndex(results.flat.length - 1);
    }
  }, [results.flat.length, activeIndex]);

  // Scroll keyboard-selected option cleanly into view
  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-command-index="${activeIndex}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isOpen]);

  function executeEntry(entry: CommandEntry) {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    onClose();
    if (entry.kind === 'action') {
      onExecuteAction?.(entry.actionId);
    } else if (entry.kind === 'section') {
      onNavigate(entry.viewId);
    } else if (entry.kind === 'workspace') {
      if (onSelectWorkspace) {
        onSelectWorkspace(entry.workspace);
      } else {
        onNavigate('yard');
      }
    } else if (entry.kind === 'builder') {
      onInspectBuilder(entry.builder);
    } else {
      onInspectProject(entry.project);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    if (results.flat.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.flat.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(
        (prev) => (prev - 1 + results.flat.length) % results.flat.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results.flat[activeIndex];
      if (target) {
        executeEntry(target);
      }
    }
  }

  const actionOffset = 0;
  const sectionOffset = results.actions.length;
  const workspaceOffset = sectionOffset + results.sections.length;
  const builderOffset = workspaceOffset + results.workspaces.length;
  const projectOffset = builderOffset + results.builders.length;

  function renderRow(entry: CommandEntry, flatIndex: number) {
    const isActive = flatIndex === activeIndex;
    const Icon =
      entry.kind === 'action'
        ? Zap
        : entry.kind === 'section'
        ? Compass
        : entry.kind === 'workspace'
        ? Layers
        : entry.kind === 'builder'
        ? UserCheck
        : FolderGit2;

    return (
      <button
        key={entry.id}
        id={`cmd-option-${entry.id}`}
        type="button"
        role="option"
        aria-selected={isActive}
        data-command-index={flatIndex}
        onMouseEnter={() => setActiveIndex(flatIndex)}
        onClick={() => executeEntry(entry)}
        className="relative flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors duration-150"
      >
        {isActive && (
          <motion.span
            layoutId="command-active-row"
            transition={{ type: 'spring', stiffness: 520, damping: 40 }}
            aria-hidden="true"
            className="absolute inset-0 border border-white/[0.14] bg-white/[0.06]"
          />
        )}

        <div className="relative z-10 flex min-w-0 items-center gap-3">
          <div
            className={`grid h-8 w-8 shrink-0 place-items-center border transition-colors duration-150 ${
              isActive
                ? 'border-white/[0.24] bg-[#16161B] text-[#FAFAFA]'
                : 'border-white/[0.08] bg-[#0D0D10] text-[#A1A1AA]'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[13.5px] font-medium text-[#FAFAFA]">
              {entry.title}
            </div>
            <div className="truncate text-[12px] text-[#A1A1AA]">
              {entry.subtitle}
            </div>
          </div>
        </div>

        <div className="relative z-10 flex shrink-0 items-center gap-2.5">
          {entry.kind !== 'section' && entry.meta && (
            <span className="font-mono-tabular hidden text-[11.5px] text-[#8B8B94] sm:inline">
              {entry.meta}
            </span>
          )}
          <ArrowRight
            className={`h-3.5 w-3.5 transition-opacity duration-150 ${
              isActive ? 'text-[#FAFAFA] opacity-100' : 'text-[#52525B] opacity-0'
            }`}
            aria-hidden="true"
          />
        </div>
      </button>
    );
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
          onClick={onClose}
          onKeyDown={handleKeyDown}
          className="fixed inset-0 z-[60] flex items-start justify-center bg-[#050507]/75 px-4 pt-[12vh] backdrop-blur-md"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            data-testid="command-palette-dialog"
            initial={{ opacity: 0, scale: 0.98, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[640px] overflow-hidden border border-white/[0.14] bg-[#0D0D10]/95 shadow-[0_24px_80px_-16px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
          >
            {/* Search Input Header */}
            <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3.5">
              <Search
                className="h-4 w-4 shrink-0 text-[#A1A1AA]"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                aria-label="Search ShipYards actions, active Yards, engineers, and shipped launches"
                placeholder="Run an action, jump to a Yard workspace, or inspect an engineer…"
                className="w-full bg-transparent text-[14.5px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setActiveIndex(0);
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear command search"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center border border-transparent text-[#8B8B94] transition-colors hover:border-white/[0.12] hover:bg-white/[0.04] hover:text-[#FAFAFA]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close command palette"
                className="font-mono-tabular shrink-0 border border-white/[0.12] bg-[#111114] px-2 py-0.5 text-[11px] text-[#A1A1AA] transition-colors hover:border-white/[0.24] hover:text-[#FAFAFA]"
              >
                Esc
              </button>
            </div>

            {/* Results List */}
            <div
              ref={listRef}
              role="listbox"
              aria-label="Command results"
              className="max-h-[min(56vh,420px)] overflow-y-auto p-2"
            >
              {results.flat.length === 0 ? (
                <div
                  data-testid="command-empty-state"
                  className="px-4 py-10 text-center"
                >
                  <p className="text-[14px] font-medium text-[#FAFAFA]">
                    No matching actions, workspaces, engineers, or launches
                  </p>
                  <p className="mt-1 text-[12.5px] text-[#71717A]">
                    Try searching a domain like Fintech, an action like deliverable,
                    an active Yard, or a profile like #021.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {results.actions.length > 0 && (
                    <div>
                      <div className="px-3 pt-1 pb-1.5 text-[11px] font-medium text-[#8B8B94]">
                        Quick Actions
                      </div>
                      <div className="space-y-0.5">
                        {results.actions.map((act, idx) =>
                          renderRow(act, actionOffset + idx)
                        )}
                      </div>
                    </div>
                  )}

                  {results.sections.length > 0 && (
                    <div>
                      <div className="px-3 pt-1 pb-1.5 text-[11px] font-medium text-[#8B8B94]">
                        Sections
                      </div>
                      <div className="space-y-0.5">
                        {results.sections.map((sec, idx) =>
                          renderRow(sec, sectionOffset + idx)
                        )}
                      </div>
                    </div>
                  )}

                  {results.workspaces.length > 0 && (
                    <div>
                      <div className="px-3 pt-1 pb-1.5 text-[11px] font-medium text-[#8B8B94]">
                        Active Yards
                      </div>
                      <div className="space-y-0.5">
                        {results.workspaces.map((ws, idx) =>
                          renderRow(ws, workspaceOffset + idx)
                        )}
                      </div>
                    </div>
                  )}

                  {results.builders.length > 0 && (
                    <div>
                      <div className="px-3 pt-1 pb-1.5 text-[11px] font-medium text-[#8B8B94]">
                        Builders
                      </div>
                      <div className="space-y-0.5">
                        {results.builders.map((b, idx) =>
                          renderRow(b, builderOffset + idx)
                        )}
                      </div>
                    </div>
                  )}

                  {results.projects.length > 0 && (
                    <div>
                      <div className="px-3 pt-1 pb-1.5 text-[11px] font-medium text-[#8B8B94]">
                        Shipped Showcase
                      </div>
                      <div className="space-y-0.5">
                        {results.projects.map((p, idx) =>
                          renderRow(p, projectOffset + idx)
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer Keyboard Hints */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#09090B] px-4 py-2.5 text-[11.5px] text-[#8B8B94]">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="font-mono-tabular border border-white/[0.12] bg-[#111114] px-1.5 py-0.5 text-[10.5px] text-[#D4D4D8]">
                    ↑↓
                  </kbd>
                  Navigate
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="font-mono-tabular border border-white/[0.12] bg-[#111114] px-1.5 py-0.5 text-[10.5px] text-[#D4D4D8]">
                    ↵
                  </kbd>
                  Run / Open
                </span>
              </div>
              <span className="font-mono-tabular text-[11px] text-[#8B8B94]">
                {results.flat.length} results
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
