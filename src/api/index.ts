import type { CaseApi } from './CaseApi';
import { createHttpApi } from './httpApi';
import { createMockApi, type MockApi } from './mock/mockApi';

const baseUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;

/** The mock is used unless VITE_API_BASE_URL is set. */
export const mockApi: MockApi | null = baseUrl ? null : createMockApi();
export const api: CaseApi = baseUrl ? createHttpApi(baseUrl) : mockApi!;

export { ApiError } from './CaseApi';
export type { CaseApi } from './CaseApi';
