import type { BriefSubmission, CaseRecord, CaseSummary, Decision } from '../domain/case';
import type { CampaignPageRequest } from '../domain/content';

/**
 * Frontend API contract. Screens use only this interface. The mock
 * implements it now; the Opus integration implements the same REST endpoints
 * (see docs/API-CONTRACT.md) and the HTTP client maps them 1:1.
 *
 *   POST /cases                 submitBrief     (step 1)
 *   GET  /cases                 listCases
 *   GET  /cases/{id}            getCase
 *   POST /cases/{id}/confirm    confirmFields   (step 3)
 *   POST /cases/{id}/decision   decide          (step 5)
 */
export interface CaseApi {
  listCases(): Promise<CaseSummary[]>;
  getCase(id: string): Promise<CaseRecord>;
  submitBrief(input: BriefSubmission): Promise<CaseRecord>;
  confirmFields(id: string, content: CampaignPageRequest): Promise<CaseRecord>;
  decide(id: string, decision: Decision): Promise<CaseRecord>;
  /**
   * Called whenever any case changes. Optional: implementations without
   * push updates leave it out and the UI polls instead.
   */
  subscribe?(listener: () => void): () => void;
  /** Demo only: restores the seed cases (POST /reset). */
  reset?(): Promise<void>;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
