/**
 * The Opus Case API as the case service needs it (spec 01). Interface only, so
 * the service stays free of Node APIs and can run in the browser mock. The
 * HTTP implementation is server/opus/httpOpusClient.ts, which also maps these
 * inputs to the workflow's input variable names.
 */

/** Values sent to the workflow when a brief is submitted. */
export interface OpusCaseInputs {
  briefLink: string;
  ownerJiraAccountId: string;
  hubJiraAccountId: string;
}

export interface OpusClient {
  /** POST /api/v1/case. Returns the Opus case ID. */
  initiateCase(input: { title: string; description: string }): Promise<{ caseId: string }>;
  /** POST /api/v1/case/{caseId}/execute. Resolves once the run is queued. */
  executeCase(caseId: string, inputs: OpusCaseInputs): Promise<void>;
  /** POST /api/v1/case/{caseId}/cancel. */
  cancelCase(caseId: string): Promise<void>;
}
