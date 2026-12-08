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
  // Tolerated: a one-item array around the ticket.
  if (Array.isArray(value) && value.length === 1) value = value[0];
  if (!isObj(value)) {
    console.warn(`[opus] Approval dispatch: Jira ticket input is ${describe(raw)}.`);
    throw new WorkflowError('The dispatch has no Jira ticket.', 422);
  }
  return value;
}

/** Short, safe description of a value for the logs: its type and, for strings, the start. */
function describe(v: unknown): string {
  if (typeof v === 'string') return `a string "${v.slice(0, 120)}${v.length > 120 ? '…' : ''}"`;
  if (Array.isArray(v)) return `an array of ${v.length}`;
  if (isObj(v)) return `an object with fields ${Object.keys(v).join(', ') || '-'}`;
  return v === undefined ? 'missing' : String(v);
}

const URL_FIELDS = ['issueurl', 'url', 'browseurl', 'link'];
const KEY_FIELDS = ['issuekeyorid', 'issuekey', 'key'];

/** A field by name, case-insensitive, on the ticket or on an object one level down (e.g. { issue: {...} }). */
function field(ticket: Record<string, unknown>, names: string[]): unknown {
  const find = (o: Record<string, unknown>) => {
    for (const name of names) {
      const k = Object.keys(o).find((key) => key.toLowerCase() === name);
      if (k !== undefined && str(o[k])) return o[k];
    }
    return undefined;
  };
  const top = find(ticket);
  if (top !== undefined) return top;
  for (const v of Object.values(ticket)) {
    if (isObj(v)) {
      const inner = find(v);
      if (inner !== undefined) return inner;
    }
  }
  return undefined;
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
  const rawUrl = field(ticket, URL_FIELDS);
  let url: URL;
  try {
    url = checkJiraUrl(str(rawUrl));
  } catch (err) {
    console.warn(`[opus] ${caseId}: Jira ticket has fields ${Object.keys(ticket).join(', ') || '-'}; issueUrl is ${describe(rawUrl)}.`);
    throw err;
  }
  const givenKey = str(field(ticket, KEY_FIELDS)).toUpperCase();
  const fromUrl = /\/browse\/([^/?#]+)/.exec(url.pathname)?.[1]?.toUpperCase() ?? '';
  const jiraKey = PATTERNS.jiraKey.test(givenKey) ? givenKey : PATTERNS.jiraKey.test(fromUrl) ? fromUrl : '';
  if (!jiraKey) throw new WorkflowError('The dispatch has no Jira ticket key.', 422);

  if (!envelope.outputNames.includes(APPROVAL_TASK.outputs.approved)) {
    console.warn(`[opus] ${caseId}: approval task declares ${envelope.outputNames.join(', ') || 'no outputs'}, not ${APPROVAL_TASK.outputs.approved}.`);
    throw new WorkflowError('The approval task does not declare the approved output.', 422);
  }

  return { ...envelope, caseId: caseId!, jiraUrl: url.toString(), jiraKey };
}
