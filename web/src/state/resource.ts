import { useCallback, useEffect, useRef, useState } from 'react';
import { toApiError, type ApiError } from '../lib/api.ts';
import { useAuth } from './auth.tsx';

export interface Resource<T> {
  data: T | null;
  loading: boolean;
  error: ApiError | null;
  reload(): void;
  setData(update: T | ((prev: T | null) => T | null)): void;
}

interface ResourceState<T> {
  key: string | null;
  data: T | null;
  loading: boolean;
  error: ApiError | null;
}

/**
 * Minimal data-fetching hook: runs `loader` whenever `key` or the session token
 * changes (or `reload()` is called), ignores stale responses, and keeps the
 * previous data on screen while reloading the same key.
 */
export function useResource<T>(key: string | null, loader: (token: string) => Promise<T>): Resource<T> {
  const { session } = useAuth();
  const token = session?.token ?? null;
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<ResourceState<T>>({
    key: null,
    data: null,
    loading: Boolean(key && token),
    error: null,
  });

  useEffect(() => {
    if (!key || !token) {
      setState({ key: null, data: null, loading: false, error: null });
      return;
    }
    let cancelled = false;
    setState((prev) => ({
      key,
      data: prev.key === key ? prev.data : null,
      loading: true,
      error: null,
    }));
    loaderRef
      .current(token)
      .then((data) => {
        if (cancelled) return;
        setState({ key, data, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState((prev) => ({ key, data: prev.key === key ? prev.data : null, loading: false, error: toApiError(err) }));
      });
    return () => {
      cancelled = true;
    };
  }, [key, token, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((update: T | ((prev: T | null) => T | null)) => {
    setState((prev) => ({
      ...prev,
      data: typeof update === 'function' ? (update as (p: T | null) => T | null)(prev.data) : update,
    }));
  }, []);

  return {
    data: state.key === key ? state.data : null,
    loading: state.key === key ? state.loading : Boolean(key && token),
    error: state.key === key ? state.error : null,
    reload,
    setData,
  };
}
