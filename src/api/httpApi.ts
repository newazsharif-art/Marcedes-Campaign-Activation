import type { BriefSubmission, CaseRecord, CaseSummary, Decision } from '../domain/case';
import type { CampaignPageRequest } from '../domain/content';
import { ApiError, type CaseApi } from './CaseApi';

/**
 * HTTP client for the real API. Not used until VITE_API_BASE_URL is set.
 * No auth in the demo.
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

  return {
    listCases: () => request<CaseSummary[]>('GET', '/cases'),
    getCase: (caseId) => request<CaseRecord>('GET', `/cases/${id(caseId)}`),
    submitBrief: (input: BriefSubmission) => request<CaseRecord>('POST', '/cases', input),
    confirmFields: (caseId, content: CampaignPageRequest) =>
      request<CaseRecord>('POST', `/cases/${id(caseId)}/confirm`, { content }),
    decide: (caseId, decision: Decision) => request<CaseRecord>('POST', `/cases/${id(caseId)}/decision`, decision),
  };
}
