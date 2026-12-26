import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import {
  YARD_ROLES,
  type PersonEntity,
  type YardMember,
} from '../data/yardPipelineData';
import type {
  CreateWorkflowInput,
  CreateYardInput,
  YardRole,
} from '../utils/yardPipelineLogic';
import { MagneticButton } from './MagneticButton';

interface CreateYardModalProps {
  isOpen: boolean;
  actingPerson: PersonEntity;
  onClose: () => void;
  onCreate: (input: CreateYardInput) => { error?: string };
}

const DOMAIN_SUGGESTIONS = [
  'Real Estate',
  'Fintech',
  'Healthcare',
  'Commerce',
  'Logistics',
  'Education',
  'AI Tools',
  'SaaS',
];

const AI_TOOL_OPTIONS = [
  'Gemini 4 Hydrogen + Cursor',
  'Gemini 3.1 Flash-Lite + Cursor',
  'Claude + Cursor',
  'Claude Code + Cursor',
  'Copilot + Cursor',
  'v0 + Cursor',
  'Claude + Python',
];

export function CreateYardModal({
  isOpen,
  actingPerson,
  onClose,
  onCreate,
}: CreateYardModalProps) {
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('Real Estate');
  const [tagline, setTagline] = useState('');
  const [repoPath, setRepoPath] = useState('');
  const [creatorRole, setCreatorRole] = useState<YardRole>(
    'Founder / Product owner'
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setDomain('Real Estate');
    setTagline('');
    setRepoPath('');
    setCreatorRole('Founder / Product owner');
    setError(null);
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('new-yard-name')?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = onCreate({
      name,
      domain,
      tagline,
      repoPath,
      creatorPersonId: actingPerson.id,
      creatorRole,
    });
    if (res.error) {
      setError(res.error);
      return;
    }
    onClose();
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-yard-title"
            initial={{ opacity: 0, scale: 0.98, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[560px] overflow-hidden border border-white/[0.12] bg-[#0D0D10] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#09090B] px-6 py-4">
              <span className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
                New Yard Workspace · Acting as {actingPerson.name}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close new Yard modal"
                className="grid h-8 w-8 place-items-center border border-white/[0.1] text-[#A1A1AA] hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              <div>
                <h2
                  id="create-yard-title"
                  className="text-[20px] font-bold tracking-[-0.02em] text-[#FAFAFA]"
                >
                  Establish a shared project Yard
                </h2>
                <p className="mt-1 text-[13.5px] text-[#A1A1AA]">
                  Define the product initiative and your starting role. Invite
                  collaborators in any role after creation.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-yard-name"
                    className="block text-[13px] font-medium text-[#D4D4D8]"
                  >
                    Project / Yard name
                  </label>
                  <input
                    id="new-yard-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="e.g. EstateFlow"
                    className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[14px] text-[#FAFAFA] placeholder-[#71717A] focus:border-[hsl(var(--ring))] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-yard-domain"
                    className="block text-[13px] font-medium text-[#D4D4D8]"
                  >
                    Domain category
                  </label>
                  <select
                    id="new-yard-domain"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[14px] text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
                  >
                    {DOMAIN_SUGGESTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="new-yard-tagline"
                  className="block text-[13px] font-medium text-[#D4D4D8]"
                >
                  What are you building?
                </label>
                <input
                  id="new-yard-tagline"
                  type="text"
                  value={tagline}
                  onChange={(e) => {
                    setTagline(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. AI underwriting & inspection checklists for commercial brokers"
                  className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[14px] text-[#FAFAFA] placeholder-[#71717A] focus:border-[hsl(var(--ring))] focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-yard-role"
                    className="block text-[13px] font-medium text-[#D4D4D8]"
                  >
                    Your role in this Yard
                  </label>
                  <select
                    id="new-yard-role"
                    value={creatorRole}
                    onChange={(e) => setCreatorRole(e.target.value as YardRole)}
                    className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
                  >
                    {YARD_ROLES.map((r) => (
                      <option key={r.role} value={r.role}>
                        {r.role}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="new-yard-repo"
                    className="block text-[13px] font-medium text-[#D4D4D8]"
                  >
                    Linked GitHub repo (optional)
                  </label>
                  <input
                    id="new-yard-repo"
                    type="text"
                    value={repoPath}
                    onChange={(e) => setRepoPath(e.target.value)}
                    placeholder="github.com/org/repo"
                    className="font-mono-tabular mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] placeholder-[#71717A] focus:border-[hsl(var(--ring))] focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <p role="alert" className="text-[13px] font-medium text-[#F59E0B]">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.08] pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-10 items-center rounded-md border border-white/[0.12] px-4 text-[13.5px] font-medium text-[#D4D4D8] hover:bg-white/[0.05]"
                >
                  Cancel
                </button>
                <MagneticButton
                  type="submit"
                  className="inline-flex h-10 items-center rounded-md bg-[#FAFAFA] px-4 text-[13.5px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                >
                  Create Yard
                </MagneticButton>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface AssignWorkflowModalProps {
  isOpen: boolean;
  yardName: string;
  members: YardMember[];
  people: PersonEntity[];
  onClose: () => void;
  onAssign: (input: CreateWorkflowInput) => { error?: string };
}

export function AssignWorkflowModal({
  isOpen,
  yardName,
  members,
  people,
  onClose,
  onAssign,
}: AssignWorkflowModalProps) {
  const [title, setTitle] = useState('');
  const [domainConstraint, setDomainConstraint] = useState('');
  const [architecturalContract, setArchitecturalContract] = useState('');
  const [definitionOfDone, setDefinitionOfDone] = useState('');
  const [assigneePersonId, setAssigneePersonId] = useState(
    members[0]?.personId ?? people[0].id
  );
  const [aiTool, setAiTool] = useState(AI_TOOL_OPTIONS[0]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle('');
    setDomainConstraint('');
    setArchitecturalContract('');
    setDefinitionOfDone('');
    setAssigneePersonId(members[0]?.personId ?? people[0].id);
    setAiTool(AI_TOOL_OPTIONS[0]);
    setError(null);
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('wf-title')?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = onAssign({
      title,
      domainConstraint,
      architecturalContract,
      definitionOfDone,
      assigneePersonId,
      aiTool,
    });
    if (res.error) {
      setError(res.error);
      return;
    }
    onClose();
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="assign-workflow-title"
            initial={{ opacity: 0, scale: 0.98, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-[600px] overflow-y-auto border border-white/[0.12] bg-[#0D0D10] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#09090B] px-6 py-4">
              <span className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
                Scope New Deliverable · {yardName}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close assign deliverable modal"
                className="grid h-8 w-8 place-items-center border border-white/[0.1] text-[#A1A1AA] hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              <div>
                <h2
                  id="assign-workflow-title"
                  className="text-[20px] font-bold tracking-[-0.02em] text-[#FAFAFA]"
                >
                  Scope a workflow deliverable
                </h2>
                <p className="mt-1 text-[13.5px] text-[#A1A1AA]">
                  Define domain failure modes, architectural invariants, and the
                  CI gate before AI implementation begins.
                </p>
              </div>

              <div>
                <label
                  htmlFor="wf-title"
                  className="block text-[13px] font-medium text-[#D4D4D8]"
                >
                  Deliverable title
                </label>
                <input
                  id="wf-title"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. Automated rent-roll anomaly validator"
                  className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[14px] text-[#FAFAFA] placeholder-[#71717A] focus:border-[hsl(var(--ring))] focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="wf-assignee"
                    className="block text-[13px] font-medium text-[#D4D4D8]"
                  >
                    Assign to Yard collaborator
                  </label>
                  <select
                    id="wf-assignee"
                    value={assigneePersonId}
                    onChange={(e) => setAssigneePersonId(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
                  >
                    {members.map((m) => {
                      const person = people.find((p) => p.id === m.personId);
                      return (
                        <option key={m.personId} value={m.personId}>
                          {person?.name ?? m.personId} ({m.role})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="wf-aitool"
                    className="block text-[13px] font-medium text-[#D4D4D8]"
                  >
                    Target AI workflow stack
                  </label>
                  <select
                    id="wf-aitool"
                    value={aiTool}
                    onChange={(e) => setAiTool(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
                  >
                    {AI_TOOL_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="wf-domain-constraint"
                  className="block text-[13px] font-medium text-[#D4D4D8]"
                >
                  01. Domain constraint (failure mode that must hold)
                </label>
                <textarea
                  id="wf-domain-constraint"
                  rows={2}
                  value={domainConstraint}
                  onChange={(e) => {
                    setDomainConstraint(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. Flag overlapping sublease dates and missing CAM cap clauses without rounding drift."
                  className="mt-1.5 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 py-2 text-[13.5px] text-[#FAFAFA] placeholder-[#71717A] focus:border-[hsl(var(--ring))] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="wf-arch-contract"
                  className="block text-[13px] font-medium text-[#D4D4D8]"
                >
                  02. Architectural contract (optional)
                </label>
                <input
                  id="wf-arch-contract"
                  type="text"
                  value={architecturalContract}
                  onChange={(e) => setArchitecturalContract(e.target.value)}
                  placeholder="e.g. Pure validation math in src/domain/validator.ts with explicit API schema."
                  className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] placeholder-[#71717A] focus:border-[hsl(var(--ring))] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="wf-dod"
                  className="block text-[13px] font-medium text-[#D4D4D8]"
                >
                  03. Definition of Done (Verification gate)
                </label>
                <input
                  id="wf-dod"
                  type="text"
                  value={definitionOfDone}
                  onChange={(e) => {
                    setDefinitionOfDone(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. Unit test suite passes across 15 lease fixtures and live preview URL loads."
                  className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] placeholder-[#71717A] focus:border-[hsl(var(--ring))] focus:outline-none"
                />
              </div>

              {error && (
                <p role="alert" className="text-[13px] font-medium text-[#F59E0B]">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.08] pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-10 items-center rounded-md border border-white/[0.12] px-4 text-[13.5px] font-medium text-[#D4D4D8] hover:bg-white/[0.05]"
                >
                  Cancel
                </button>
                <MagneticButton
                  type="submit"
                  className="inline-flex h-10 items-center rounded-md bg-[#FAFAFA] px-4 text-[13.5px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                >
                  Assign Deliverable
                </MagneticButton>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
