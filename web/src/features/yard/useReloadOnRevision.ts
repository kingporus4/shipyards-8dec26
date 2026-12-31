import { useEffect, useRef } from 'react';
import { useRevision } from '../../state/revision.tsx';

/** Reloads when another part of the app bumps the revision, keeping current data on screen while refetching. */
export function useReloadOnRevision(reload: () => void): void {
  const { revision } = useRevision();
  const seen = useRef(revision);
  useEffect(() => {
    if (seen.current === revision) return;
    seen.current = revision;
    reload();
  }, [revision, reload]);
}
