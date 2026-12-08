/**
 * Parses and checks an Opus Off-Platform Task dispatch (spec 02, section 5).
 * Pure: no storage, no HTTP. Throws WorkflowError with the status the
 * dispatch endpoint returns to Opus.
 */
import { LIMITS } from '../config/limits.js';
import type { CampaignPageRequest, SectionType } from '../domain/content';
import type { Finding, FindingStatus, Findings } from '../domain/findings';
import { toFormModel } from '../domain/formModel.js';
import { WorkflowError } from './errors.js';
import type { OpusTaskSettings } from './opusClient';
import { inputValue, isObj, parseTaskEnvelope, str, type TaskEnvelope } from './opusDispatch.js';
import { OWNER_INPUT_TASK } from './opusWorkflow.js';

export interface OwnerInputDispatch extends Omit<TaskEnvelope, 'inputs' | 'caseId'> {
  caseId: string;
  content: CampaignPageRequest;
  findings: Findings;
  /** Finding keys dropped because their value was malformed. */
  droppedFindings: string[];
}

const SECTION_TYPES: SectionType[] = ['hero', 'textImage', 'ctaBanner', 'form'];
const FINDING_STATUSES: FindingStatus[] = ['found', 'missing', 'invalid', 'check'];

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
  const { inputs, caseId, ...envelope } = parseTaskEnvelope(body, settings, OWNER_INPUT_TASK.dispatchCaseIdInput);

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

  return { ...envelope, caseId: caseId!, content, findings, droppedFindings: dropped };
}
