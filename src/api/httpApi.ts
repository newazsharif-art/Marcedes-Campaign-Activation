import type { BriefSubmission, CaseRecord, CaseStatus, CaseSummary, Decision } from '../domain/case';
import type { CampaignPageRequest } from '../domain/content';
import { ApiError, type CaseApi } from './CaseApi';

/** Reload interval while Opus is working on a case (also how fast simulated Opus steps show up). */
const POLL_MS = 3000;
/** Reload interval when nothing is in progress: how long other people's changes can take to appear. */
const IDLE_POLL_MS = 20_000;
/** Keep polling fast this long after the last sign of work (an own action or an active case). */
const FAST_AFTER_ACTIVITY_MS = 10_000;
/** A case Opus is working on, and changed recently (a real Opus step updates within seconds). */
const ACTIVE_STATUSES: CaseStatus[] = ['submitted', 'validating', 'creatingPdfAndTicket'];
const ACTIVE_WINDOW_MS = 2 * 60_000;
const isActive = (c: CaseSummary) => ACTIVE_STATUSES.includes(c.status) && Date.now() - Date.parse(c.updatedAt) < ACTIVE_WINDOW_MS;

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

  // Subscribers reload at once after this client's own changes, and on a poll for other
  // people's changes and for Opus steps (which the server applies when a case is read).
  // The poll is fast only while a case is being worked on; otherwise it is slow.
  const listeners = new Set<() => void>();
  let lastNotify = 0;
  let fastUntil = 0;
  const notify = () => {
    lastNotify = Date.now();
    listeners.forEach((l) => l());
  };
  const keepFast = () => (fastUntil = Date.now() + FAST_AFTER_ACTIVITY_MS);
  /** Fast polling while any case Opus is working on changed recently (the seed case stuck in Validating does not count). */
  const watch = <T extends CaseSummary | CaseSummary[]>(result: T): T => {
    const cases = Array.isArray(result) ? result : [result];
    if (cases.some(isActive)) keepFast();
    return result;
  };
  let timer: ReturnType<typeof setInterval> | null = null;
  const onVisible = () => {
    if (document.visibilityState === 'visible' && Date.now() - lastNotify >= POLL_MS) notify();
  };
  const mutate = async <T>(p: Promise<T>) => {
    const result = await p;
    keepFast();
    notify();
    return result;
  };

  return {
    listCases: async () => watch(await request<CaseSummary[]>('GET', '/cases')),
    getCase: async (caseId) => watch(await request<CaseRecord>('GET', `/cases/${id(caseId)}`)),
    submitBrief: (input: BriefSubmission) => mutate(request<CaseRecord>('POST', '/cases', input)),
    confirmFields: (caseId, content: CampaignPageRequest) =>
      mutate(request<CaseRecord>('POST', `/cases/${id(caseId)}/confirm`, { content })),
    decide: (caseId, decision: Decision) => mutate(request<CaseRecord>('POST', `/cases/${id(caseId)}/decision`, decision)),
    reset: async () => {
      await mutate(request<unknown>('POST', '/reset', {}));
    },
    subscribe(listener) {
      listeners.add(listener);
      if (!timer) {
        timer = setInterval(() => {
          if (document.visibilityState !== 'visible') return;
          const now = Date.now();
          const interval = now < fastUntil ? POLL_MS : IDLE_POLL_MS;
          if (now - lastNotify >= interval - 100) notify();
        }, POLL_MS);
        // Catch up at once when the tab comes back to the front.
        document.addEventListener('visibilitychange', onVisible);
      }
      return () => {
        listeners.delete(listener);
        if (!listeners.size && timer) {
          clearInterval(timer);
          timer = null;
          document.removeEventListener('visibilitychange', onVisible);
        }
      };
    },
  };
}
