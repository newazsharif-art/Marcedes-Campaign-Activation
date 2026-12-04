import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { CaseRecord, CaseSummary } from '../domain/case';
import { api } from './index';

/** Fallback poll for an API without subscribe (both built-in clients have it). */
const POLL_MS = 5000;

interface Loadable<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  reload: () => void;
}

/** Loads with `fetcher`, then reloads whenever the API says something may have changed. */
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

const CasesContext = createContext<Loadable<CaseSummary[]> | null>(null);

/** Loads the case list once for the whole app (menu, dashboard, cases list share it). */
export function CasesProvider({ children }: { children: ReactNode }) {
  const cases = useLive<CaseSummary[]>(() => api.listCases(), []);
  return <CasesContext.Provider value={cases}>{children}</CasesContext.Provider>;
}

export function useCases(): Loadable<CaseSummary[]> {
  const ctx = useContext(CasesContext);
  if (!ctx) throw new Error('useCases must be used inside <CasesProvider>.');
  return ctx;
}

export function useCase(id: string | undefined) {
  return useLive<CaseRecord | undefined>(() => (id ? api.getCase(id) : Promise.resolve(undefined)), [id]);
}
