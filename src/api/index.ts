import type { CaseApi } from './CaseApi';
import { createHttpApi } from './httpApi';
import { createMockApi } from './mock/mockApi';

/**
 * VITE_API_BASE_URL set (e.g. `/api` on Vercel): the HTTP API, shared data in Redis.
 * Not set: the in-browser mock, data in this browser only.
 */
const baseUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;

export const usingMock = !baseUrl;
export const api: CaseApi = baseUrl ? createHttpApi(baseUrl) : createMockApi();

export { ApiError } from './CaseApi';
export type { CaseApi } from './CaseApi';
