import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

interface RevisionValue {
  /** Bumped after any mutation so lists outside the current screen (sidebar counts, overview) refetch. */
  revision: number;
  bump(): void;
}

const RevisionContext = createContext<RevisionValue | null>(null);

export function RevisionProvider({ children }: { children: ReactNode }) {
  const [revision, setRevision] = useState(0);
  const bump = useCallback(() => setRevision((r) => r + 1), []);
  const value = useMemo<RevisionValue>(() => ({ revision, bump }), [revision, bump]);
  return <RevisionContext.Provider value={value}>{children}</RevisionContext.Provider>;
}

export function useRevision(): RevisionValue {
  const value = useContext(RevisionContext);
  if (!value) throw new Error('useRevision must be used inside RevisionProvider');
  return value;
}
