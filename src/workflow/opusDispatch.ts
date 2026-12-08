/**
 * The envelope every Opus Off-Platform Task dispatch shares (specs 02 and 03):
 * workflow ID, execution ID, callback and declared outputs, plus our case ID.
 * Pure: no storage, no HTTP. Throws WorkflowError with the status the dispatch
 * endpoint returns to Opus.
 */
import { PATTERNS } from '../config/limits.js';
import { WorkflowError } from './errors.js';
import type { OpusTaskSettings } from './opusClient';
import { DEFAULT_CALLBACK_TOKEN_HEADER } from './opusWorkflow.js';

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
export const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export interface TaskEnvelope {
  /** Our case ID; null when the task sends none (`caseIdInput` null). */
  caseId: string | null;
  executionId: string;
  callbackUrl: string;
  callbackTokenHeader: string;
  callbackToken: string;
  /** Declared output variable names (keys of expected_output_schema). */
  outputNames: string[];
  /** `inputs` of the dispatch, as sent. */
  inputs: Obj;
}

/** The variable's value: `inputs.<name>.value`. */
export function inputValue(inputs: Obj, name: string): unknown {
  const entry = inputs[name];
  return isObj(entry) ? entry.value : undefined;
}

function checkCallbackUrl(raw: string, host: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WorkflowError('The callback URL is not valid.', 400);
  }
  if (url.protocol !== 'https:' || url.hostname !== host) throw new WorkflowError('The callback URL is not on the Opus host.', 400);
  return url.toString();
}

/** Checks the envelope and reads our case ID from the input `caseIdInput` (if given). */
export function parseTaskEnvelope(body: unknown, settings: OpusTaskSettings, caseIdInput: string | null): TaskEnvelope {
  if (!isObj(body)) throw new WorkflowError('The dispatch must be a JSON object.', 400);
  if (str(body.workflow_id) !== settings.workflowId) throw new WorkflowError('Unknown workflow.', 400);

  const executionId = str(body.execution_id);
  if (!executionId) throw new WorkflowError('The dispatch has no execution_id.', 400);

  const inputs = isObj(body.inputs) ? body.inputs : {};
  const caseId = caseIdInput ? str(inputValue(inputs, caseIdInput)) : null;
  if (caseIdInput && !PATTERNS.caseId.test(caseId!)) {
    console.warn(`[opus] Dispatch ${executionId}: no case ID in input ${caseIdInput}. Inputs sent: ${Object.keys(inputs).join(', ') || '-'}.`);
    throw new WorkflowError('The dispatch has no case ID.', 400);
  }

  const cb = isObj(body.callback) ? body.callback : {};
  const callbackUrl = checkCallbackUrl(str(cb.url), settings.callbackHost);
  const callbackToken = str(cb.token);
  if (!callbackToken) throw new WorkflowError('The dispatch has no callback token.', 400);
  const callbackTokenHeader = str(cb.token_header) || DEFAULT_CALLBACK_TOKEN_HEADER;
  if (!/^[A-Za-z0-9-]+$/.test(callbackTokenHeader)) throw new WorkflowError('The callback token header is not valid.', 400);

  const outputNames = isObj(body.expected_output_schema) ? Object.keys(body.expected_output_schema) : [];

  return { caseId, executionId, callbackUrl, callbackTokenHeader, callbackToken, outputNames, inputs };
}
