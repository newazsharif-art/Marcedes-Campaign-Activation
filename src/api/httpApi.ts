import type { BriefSubmission, CaseRecord, CaseSummary, Decision } from '../domain/case';
import type { CampaignPageRequest } from '../domain/content';
import { ApiError, type CaseApi } from './CaseApi';

/** How often open pages reload while visible. Also how fast simulated Opus steps show up. */
const POLL_MS = 3000;

/**
 * HTTP client for the API (Vercel functions + Redis, later the Opus integration).
 * Used when VITE_API_BASE_URL is set. No auth in the demo.
 */
export function createHttpApi(baseUrl: string): CaseApi {
  const base = baseUrl.replace(/\/$/, '');

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(base + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      let message = `${method} ${path} failed (${res.status})`;
      try {
        const data = (await res.json()) as { message?: string };
        if (data.message) message = data.message;
      } catch {
        // keep the default message
      }
      throw new ApiError(message, res.status);
    }
    return (await res.json()) as T;
  }

  const id = (x: string) => encodeURIComponent(x);

  // Subscribers are told to reload after this client's own changes (at once) and on a poll
  // (for other people's changes and for Opus steps, which the server applies when a case is read).
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  let timer: ReturnType<typeof setInterval> | null = null;
  const mutate = async <T>(p: Promise<T>) => {
    const result = await p;
    notify();
    return result;
  };

  return {
    listCases: () => request<CaseSummary[]>('GET', '/cases'),
    getCase: (caseId) => request<CaseRecord>('GET', `/cases/${id(caseId)}`),
    submitBrief: (input: BriefSubmission) => mutate(request<CaseRecord>('POST', '/cases', input)),
    confirmFields: (caseId, content: CampaignPageRequest) =>
      mutate(request<CaseRecord>('POST', `/cases/${id(caseId)}/confirm`, { content })),
    decide: (caseId, decision: Decision) => mutate(request<CaseRecord>('POST', `/cases/${id(caseId)}/decision`, decision)),
    reset: async () => {
      await mutate(request<unknown>('POST', '/reset', {}));
    },
    subscribe(listener) {
      listeners.add(listener);
      timer ??= setInterval(() => {
        if (document.visibilityState === 'visible') notify();
      }, POLL_MS);
      return () => {
        listeners.delete(listener);
        if (!listeners.size && timer) {
          clearInterval(timer);
          timer = null;
        }
      };
    },
  };
}
