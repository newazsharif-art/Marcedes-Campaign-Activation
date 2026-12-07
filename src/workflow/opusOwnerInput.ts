/**
 * Parses and checks an Opus Off-Platform Task dispatch (spec 02, section 5).
 * Pure: no storage, no HTTP. Throws WorkflowError with the status the
 * dispatch endpoint returns to Opus.
 */
import { LIMITS, PATTERNS } from '../config/limits.js';
import type { CampaignPageRequest, SectionType } from '../domain/content';
import type { Finding, FindingStatus, Findings } from '../domain/findings';
import { toFormModel } from '../domain/formModel.js';
import { WorkflowError } from './errors.js';
import type { OpusTaskSettings } from './opusClient';
import { DEFAULT_CALLBACK_TOKEN_HEADER, OWNER_INPUT_TASK } from './opusWorkflow.js';

export interface OwnerInputDispatch {
  caseId: string;
  executionId: string;
  callbackUrl: string;
  callbackTokenHeader: string;
  callbackToken: string;
  /** Declared output variable names (keys of expected_output_schema). */
  outputNames: string[];
  content: CampaignPageRequest;
  findings: Findings;
  /** Finding keys dropped because their value was malformed. */
  droppedFindings: string[];
}

const SECTION_TYPES: SectionType[] = ['hero', 'textImage', 'ctaBanner', 'form'];
const FINDING_STATUSES: FindingStatus[] = ['found', 'missing', 'invalid', 'check'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** The variable's value: `inputs.<name>.value`. */
function inputValue(inputs: Obj, name: string): unknown {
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

const BAD_CONTENT = 'The Opus content is not in the expected format.';

function checkContent(content: unknown): CampaignPageRequest {
  if (!isObj(content) || !isObj(content.campaign) || !isObj(content.page) || !Array.isArray(content.sections)) {
    throw new WorkflowError(BAD_CONTENT, 422);
  }
  const { sections } = content;
  if (sections.length < LIMITS.minSections || sections.length > LIMITS.maxSections) throw new WorkflowError(BAD_CONTENT, 422);
  const ids = new Set<string>();
  for (const sec of sections) {
    if (!isObj(sec)) throw new WorkflowError(BAD_CONTENT, 422);
    const id = str(sec.sectionId);
    if (!id || ids.has(id) || !SECTION_TYPES.includes(sec.type as SectionType)) throw new WorkflowError(BAD_CONTENT, 422);
    ids.add(id);
  }
  try {
    toFormModel(content as unknown as CampaignPageRequest);
  } catch {
    throw new WorkflowError(BAD_CONTENT, 422);
  }
  return content as unknown as CampaignPageRequest;
}

function cleanFindings(raw: unknown): { findings: Findings; dropped: string[] } {
  const findings: Findings = {};
  const dropped: string[] = [];
  if (!isObj(raw)) return { findings, dropped };
  for (const [key, f] of Object.entries(raw)) {
    if (isObj(f) && FINDING_STATUSES.includes(f.status as FindingStatus) && typeof f.source === 'string' && typeof f.comment === 'string') {
      findings[key] = { status: f.status, source: f.source, comment: f.comment } as Finding;
    } else {
      dropped.push(key);
    }
  }
  return { findings, dropped };
}

export function parseOwnerInputDispatch(body: unknown, settings: OpusTaskSettings): OwnerInputDispatch {
  if (!isObj(body)) throw new WorkflowError('The dispatch must be a JSON object.', 400);
  if (str(body.workflow_id) !== settings.workflowId) throw new WorkflowError('Unknown workflow.', 400);

  const executionId = str(body.execution_id);
  if (!executionId) throw new WorkflowError('The dispatch has no execution_id.', 400);

  const inputs = isObj(body.inputs) ? body.inputs : {};
  const caseId =
    OWNER_INPUT_TASK.dispatchCaseIdInputs.map((name) => str(inputValue(inputs, name))).find((v) => v.length > 0) ?? '';
  if (!PATTERNS.caseId.test(caseId)) throw new WorkflowError('The dispatch has no case ID.', 400);

  const cb = isObj(body.callback) ? body.callback : {};
  const callbackUrl = checkCallbackUrl(str(cb.url), settings.callbackHost);
  const callbackToken = str(cb.token);
  if (!callbackToken) throw new WorkflowError('The dispatch has no callback token.', 400);
  const callbackTokenHeader = str(cb.token_header) || DEFAULT_CALLBACK_TOKEN_HEADER;
  if (!/^[A-Za-z0-9-]+$/.test(callbackTokenHeader)) throw new WorkflowError('The callback token header is not valid.', 400);

  const outputNames = isObj(body.expected_output_schema) ? Object.keys(body.expected_output_schema) : [];

  const rawValue = inputValue(inputs, OWNER_INPUT_TASK.validationInput);
  let result: unknown = rawValue;
  if (typeof rawValue === 'string') {
    try {
      result = JSON.parse(rawValue);
    } catch {
      throw new WorkflowError('The validation result is not valid JSON.', 422);
    }
  }
  if (!isObj(result)) throw new WorkflowError('The dispatch has no validation result.', 422);
  if (result.outcome !== 'ok') throw new WorkflowError('Opus did not return content for the owner.', 422);

  const content = checkContent(result.content);
  const { findings, dropped } = cleanFindings(result.findings);

  return { caseId, executionId, callbackUrl, callbackTokenHeader, callbackToken, outputNames, content, findings, droppedFindings: dropped };
}

/**
 * For logs when a dispatch is refused: the input variable names with their
 * declared type and the JS type of the value. Never the values themselves.
 */
export function describeDispatchInputs(body: unknown): string {
  if (!isObj(body) || !isObj(body.inputs)) return 'no inputs object';
  const parts = Object.entries(body.inputs).map(([name, entry]) => {
    if (!isObj(entry)) return `${name}(not an object)`;
    const declared = typeof entry.type === 'string' ? entry.type : '?';
    const v = entry.value;
    const kind = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
    const shape = typeof v === 'string' ? `${kind}[${v.length}]` : kind;
    return `${name}(${declared}, ${shape})`;
  });
  return parts.length ? parts.join(', ') : 'empty inputs';
}
