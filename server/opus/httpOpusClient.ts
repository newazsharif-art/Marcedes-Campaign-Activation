import type { OpusClient } from '../../src/workflow/opusClient.js';
import type { OpusConfig } from './config.js';
import { toExecutePayload } from './workflowInputs.js';

/** Per-call timeout. No retries: a retried Initiate could start a second Opus case. */
export const OPUS_TIMEOUT_MS = 15_000;

/**
 * The Opus v1 Case API and the Off-Platform Task callback over fetch. Errors carry the HTTP status but never the
 * API key or request headers, so they are safe to log.
 */
export function createHttpOpusClient(config: OpusConfig, fetchImpl: typeof fetch = fetch): OpusClient {
  async function post(path: string, body?: unknown): Promise<unknown> {
    let res: Response;
    try {
      res = await fetchImpl(`${config.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'x-service-key': config.apiKey, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(OPUS_TIMEOUT_MS),
      });
    } catch (err) {
      throw new Error(`POST ${path}: ${(err as Error).name === 'TimeoutError' ? 'timed out' : (err as Error).message}`);
    }
    if (!res.ok) throw new Error(`POST ${path}: HTTP ${res.status}`);
    const text = await res.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`POST ${path}: response is not JSON`);
    }
  }

  return {
    async initiateCase({ title, description }) {
      const data = (await post('/api/v1/case', { workflowId: config.workflowId, title, description })) as { caseId?: unknown };
      if (typeof data.caseId !== 'string' || !data.caseId) throw new Error('POST /api/v1/case: no caseId in the response');
      return { caseId: data.caseId };
    },

    async executeCase(caseId, inputs) {
      const path = `/api/v1/case/${encodeURIComponent(caseId)}/execute`;
      const data = (await post(path, { payload: toExecutePayload(inputs) })) as { success?: unknown; error?: unknown };
      if (data.success !== true || data.error) throw new Error(`POST ${path}: Opus did not start the case`);
    },

    async cancelCase(caseId) {
      await post(`/api/v1/case/${encodeURIComponent(caseId)}/cancel`);
    },

    // Off-Platform Task callback (spec 02): only the task's own token, never x-service-key.
    // The URL comes from the dispatch and was checked to be on the Opus host.
    async sendCallback({ url, tokenHeader, token }, body) {
      let res: Response;
      try {
        res = await fetchImpl(url, {
          method: 'POST',
          headers: { [tokenHeader]: token, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(OPUS_TIMEOUT_MS),
        });
      } catch (err) {
        const reason = (err as Error).name === 'TimeoutError' ? 'timed out' : (err as Error).message;
        return { ok: false, status: null, reason: `callback: ${reason}` };
      }
      if (res.ok) return { ok: true };
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      return { ok: false, status: res.status, reason: `callback: HTTP ${res.status}${detail ? ` ${detail}` : ''}` };
    },
  };
}
