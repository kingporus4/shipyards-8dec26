import { Database } from 'lucide-react';
import { Chip } from '../../components/ui/Badge.tsx';
import { MODE_LABEL, REDACTION_RULE_LABEL } from '../../lib/describe.ts';
import type { ContextContractsResponse } from '../../lib/types.ts';

/**
 * "Context & data" (M3.3, OD-44): the context contracts per task class, the
 * data classes that stay isolated, the redaction rules, and the provider terms.
 */
export function ContextContractPanel({ data }: { data: ContextContractsResponse }) {
  return (
    <details aria-label="Context and data" className="rounded-[10px] border border-line bg-surface px-4 py-3">
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
        <span className="mono-label text-fg-subtle">Context &amp; data</span>
        <span className="inline-flex items-center gap-1.5 text-[12px] text-fg-muted">
          <Database className="size-3.5" aria-hidden="true" />
          {data.contracts.length} task-class contracts · {data.redactionRules.length} redaction rules ·{' '}
          {data.isolated.length} isolated data classes · provider {data.provider.name}/{data.provider.model}
        </span>
      </summary>
      <div className="mt-4 space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          {data.contracts.map((c) => (
            <div key={c.mode} className="rounded-[8px] border border-line bg-white/[0.03] p-3">
              <p className="text-[12.5px] font-medium text-fg">{MODE_LABEL[c.mode] ?? c.label}</p>
              <ul className="mt-2 space-y-2">
                {c.sources.map((s) => (
                  <li key={s.kind} className="text-[11.5px] leading-relaxed text-fg-muted">
                    <span className="font-medium text-fg">{s.label}</span>{' '}
                    <span className="font-mono text-[10.5px] text-fg-subtle">{s.fields.join(', ')}</span>
                    <br />
                    <span className="text-fg-subtle">
                      {s.scope} · max {s.limit} · {s.versionedBy}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 font-mono text-[10.5px] text-fg-subtle">max {c.maxBytes} bytes of context</p>
            </div>
          ))}
        </div>
        <div>
          <p className="mono-label text-fg-subtle">Redacted before anything is stored or sent</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {data.redactionRules.map((r) => (
              <Chip key={r.kind} tone="neutral">
                {REDACTION_RULE_LABEL[r.kind] ?? r.label}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <p className="mono-label text-fg-subtle">Stays isolated — never sent to a model provider</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {data.isolated.map((item) => (
              <span
                key={item}
                className="inline-flex max-w-full items-center rounded-[4px] border border-line bg-white/[0.03] px-2 py-0.5 text-[11.5px] leading-relaxed text-fg-muted"
              >
                {item}
              </span>
            ))}
          </div>
        </div>
        <div className="space-y-1 text-[11.5px] leading-relaxed text-fg-muted">
          <p className="font-medium text-fg">
            Provider data terms — {data.provider.name}/{data.provider.model}
          </p>
          <p>
            <span className="text-fg-subtle">Sent:</span> {data.provider.sent}
          </p>
          <p>
            <span className="text-fg-subtle">Never sent:</span> {data.provider.neverSent}
          </p>
          <p>
            <span className="text-fg-subtle">Retention:</span> {data.provider.retention}
          </p>
          <p>
            <span className="text-fg-subtle">Redaction:</span> {data.provider.redaction}
          </p>
        </div>
      </div>
    </details>
  );
}
