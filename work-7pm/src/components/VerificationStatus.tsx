import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import type { WorkflowDeliverable } from '../data/yardPipelineData';
import { deriveVerificationStatus } from '../utils/yardPipelineLogic';

interface VerificationStatusProps {
  workflow: WorkflowDeliverable;
  isRunning?: boolean;
  showCheckRatio?: boolean;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function VerificationStatus({
  workflow,
  isRunning = false,
  showCheckRatio = true,
}: VerificationStatusProps) {
  const info = deriveVerificationStatus(workflow, isRunning);
  const isEmerald = info.tone === 'emerald';

  const toneClasses = isEmerald
    ? 'border-[hsl(var(--emerald-500)/0.34)] bg-[hsl(var(--emerald-500)/0.1)] text-[hsl(var(--emerald-300))]'
    : 'border-[hsl(var(--amber-500)/0.34)] bg-[hsl(var(--amber-500)/0.1)] text-[hsl(var(--amber-400))]';

  const dividerClasses = isEmerald
    ? 'border-[hsl(var(--emerald-500)/0.28)]'
    : 'border-[hsl(var(--amber-500)/0.28)]';

  function renderIcon() {
    if (info.state === 'running') {
      return <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />;
    }
    if (info.state === 'passed') {
      return workflow.status === 'Verified' ? (
        <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
      );
    }
    if (info.state === 'attention') {
      return <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />;
    }
    return <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />;
  }

  return (
    <motion.span
      key={info.state}
      initial={{ opacity: 0.72, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.18, ease: EASE_OUT }}
      role="status"
      aria-live="polite"
      title={info.pipelineDetail}
      data-testid={`verification-status-${workflow.id}`}
      data-verification-state={info.state}
      data-verification-tone={info.tone}
      className={`font-mono-tabular inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border px-2 py-0.5 text-[11px] font-medium leading-tight ${toneClasses}`}
    >
      {renderIcon()}
      <span>{info.label}</span>
      {showCheckRatio && (
        <span
          className={`border-l pl-1.5 text-[10.5px] opacity-85 ${dividerClasses}`}
        >
          {info.checksCompleted}/{info.checksTotal}
        </span>
      )}
    </motion.span>
  );
}
