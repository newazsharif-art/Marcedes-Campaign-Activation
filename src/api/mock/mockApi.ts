import type { CaseApi } from '../CaseApi';
import { ApiError } from '../CaseApi';
import { createCaseService, WorkflowError } from '../../workflow/caseService.js';
import { createMemoryStore } from '../../workflow/memoryStore.js';

const LATENCY_MS = 150;
const TICK_MS = 500;

/**
 * In-browser API: the shared case workflow (src/workflow/caseService.ts) on
 * localStorage. Used when VITE_API_BASE_URL is not set. A short interval
 * applies due Opus steps and pushes changes to subscribers.
 */
export function createMockApi(storage: Storage | null = typeof localStorage === 'undefined' ? null : localStorage): CaseApi {
  const service = createCaseService(createMemoryStore(storage));
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  let timer: ReturnType<typeof setInterval> | null = null;

  /** Simulated latency, and workflow errors mapped to API errors like the HTTP client throws. */
  async function call<T>(fn: () => Promise<T>, changes = false): Promise<T> {
    await new Promise((r) => setTimeout(r, LATENCY_MS));
    try {
      const result = await fn();
      if (changes) notify();
      return result;
    } catch (e) {
      if (e instanceof WorkflowError) throw new ApiError(e.message, e.status);
      throw e;
    }
  }

  return {
    listCases: () => call(() => service.listCases()),
    getCase: (id) => call(() => service.getCase(id)),
    submitBrief: (input) => call(() => service.submitBrief(input), true),
    confirmFields: (id, content) => call(() => service.confirmFields(id, content), true),
    decide: (id, decision) => call(() => service.decide(id, decision), true),
    reset: () => call(() => service.reset(), true),
    subscribe(listener) {
      listeners.add(listener);
      timer ??= setInterval(() => {
        void service.tick().then((changed) => changed && notify());
      }, TICK_MS);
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
