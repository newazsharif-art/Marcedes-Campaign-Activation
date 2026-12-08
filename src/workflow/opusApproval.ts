/**
 * Parses and checks the Opus approval Off-Platform Task dispatch (spec 03, section 5).
 * Pure: no storage, no HTTP. Throws WorkflowError with the status the
 * dispatch endpoint returns to Opus.
 */
import { PATTERNS } from '../config/limits.js';
import { WorkflowError } from './errors.js';
import type { OpusTaskSettings } from './opusClient';
import { inputValue, isObj, parseTaskEnvelope, str, type TaskEnvelope } from './opusDispatch.js';
import { APPROVAL_TASK } from './opusWorkflow.js';

export interface ApprovalDispatch extends Omit<TaskEnvelope, 'inputs' | 'caseId'> {
  caseId: string;
  jiraUrl: string;
  jiraKey: string;
}

/** The Jira ticket input: a json_string (or, tolerated, an object). */
function jiraTicket(raw: unknown): Record<string, unknown> {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      throw new WorkflowError('The Jira ticket input is not valid JSON.', 422);
    }
  }
  if (!isObj(value)) throw new WorkflowError('The dispatch has no Jira ticket.', 422);
  return value;
}

function checkJiraUrl(raw: string): URL {
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:') return url;
  } catch {
    // fall through
  }
  throw new WorkflowError('The dispatch has no Jira ticket URL.', 422);
}

export function parseApprovalDispatch(body: unknown, settings: OpusTaskSettings): ApprovalDispatch {
  const { inputs, caseId, ...envelope } = parseTaskEnvelope(body, settings, APPROVAL_TASK.caseIdInput);

  const ticket = jiraTicket(inputValue(inputs, APPROVAL_TASK.jiraTicketInput));
  const url = checkJiraUrl(str(ticket.issueURL));
  const givenKey = str(ticket.issueKeyOrId).toUpperCase();
  const fromUrl = /\/browse\/([^/?#]+)/.exec(url.pathname)?.[1]?.toUpperCase() ?? '';
  const jiraKey = PATTERNS.jiraKey.test(givenKey) ? givenKey : PATTERNS.jiraKey.test(fromUrl) ? fromUrl : '';
  if (!jiraKey) throw new WorkflowError('The dispatch has no Jira ticket key.', 422);

  if (!envelope.outputNames.includes(APPROVAL_TASK.outputs.approved)) {
    console.warn(`[opus] ${caseId}: approval task declares ${envelope.outputNames.join(', ') || 'no outputs'}, not ${APPROVAL_TASK.outputs.approved}.`);
    throw new WorkflowError('The approval task does not declare the approved output.', 422);
  }

  return { ...envelope, caseId: caseId!, jiraUrl: url.toString(), jiraKey };
}
