import { useCallback, useEffect, useRef, useState } from 'react';
import type { CaseRecord, CaseSummary } from '../domain/case';
import { api } from './index';

const POLL_MS = 5000;

interface Loadable<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  reload: () => void;
}

/** Loads with `fetcher`, then refreshes on API change events (mock) or by polling (HTTP). */
function useLive<T>(fetcher: () => Promise<T>, deps: unknown[]): Loadable<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fetcher, deps);

  const reload = useCallback(() => {
    const mine = ++seq.current;
    run()
      .then((d) => {
        if (mine !== seq.current) return;
        setData(d);
        setError(undefined);
      })
      .catch((e: Error) => {
        if (mine === seq.current) setError(e);
      })
      .finally(() => {
        if (mine === seq.current) setLoading(false);
      });
  }, [run]);

  useEffect(() => {
    setLoading(true);
    setData(undefined);
    reload();
    if (api.subscribe) return api.subscribe(reload);
    const t = setInterval(reload, POLL_MS);
    return () => clearInterval(t);
  }, [reload]);

  return { data, error, loading, reload };
}

export function useCases() {
  return useLive<CaseSummary[]>(() => api.listCases(), []);
}

export function useCase(id: string | undefined) {
  return useLive<CaseRecord | undefined>(() => (id ? api.getCase(id) : Promise.resolve(undefined)), [id]);
}
