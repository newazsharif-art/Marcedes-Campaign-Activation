/**
 * The Opus APIs as the case service needs them (specs 01 and 02). Interface
 * only, so the service stays free of Node APIs and can run in the browser
 * mock. The HTTP implementation is server/opus/httpOpusClient.ts, which also
 * maps these inputs to the workflow's input variable names.
 */

/** Values sent to the workflow when a brief is submitted. */
export interface OpusCaseInputs {
  /** Our case ID (CA-<n>). Opus passes it back in the Off-Platform Task dispatch (spec 02). */
  caseId: string;
  briefLink: string;
  ownerJiraAccountId: string;
  hubJiraAccountId: string;
}

/** Where and how to return an Off-Platform Task result (from the dispatch). */
export interface OpusCallback {
  url: string;
  tokenHeader: string;
  /** Single-use secret. */
  token: string;
}

export interface OpusCallbackBody {
  status: 'success';
  /** Bare values keyed by declared output variable name. */
  output_data: Record<string, unknown>;
}

/** `status` is the HTTP status, or null for a network error or timeout. */
export type OpusCallbackResult = { ok: true } | { ok: false; status: number | null; reason: string };

export interface OpusClient {
  /** POST /api/v1/case. Returns the Opus case ID. */
  initiateCase(input: { title: string; description: string }): Promise<{ caseId: string }>;
  /** POST /api/v1/case/{caseId}/execute. Resolves once the run is queued. */
  executeCase(caseId: string, inputs: OpusCaseInputs): Promise<void>;
  /** POST /api/v1/case/{caseId}/cancel. */
  cancelCase(caseId: string): Promise<void>;
  /** POST to an Off-Platform Task callback URL. Never throws for HTTP or network errors. */
  sendCallback(cb: OpusCallback, body: OpusCallbackBody): Promise<OpusCallbackResult>;
}

/** What the service needs to check an Off-Platform Task dispatch. */
export interface OpusTaskSettings {
  workflowId: string;
  /** Host the callback URL must be on, e.g. operator.opus.com. */
  callbackHost: string;
}
