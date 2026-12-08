import type { CampaignPageRequest } from './content';
import type { Findings } from './findings';

/** The 6 case statuses. There is no "Failed" status. */
export type CaseStatus =
  | 'waitingForAiValidation'
  | 'waitingForOwnerInput'
  | 'creatingPdfAndTicket'
  | 'waitingForApproval'
  | 'approved'
  | 'cancelled';

export type JiraStatus = 'Draft' | 'Open' | 'Cancelled';

export interface JiraTicket {
  key: string;
  status: JiraStatus;
  url: string;
  /** Jira account ID of the assignee; null while the ticket is Draft (unassigned). */
  assignee: string | null;
}

/** Who wrote an activity entry: Opus, the market team (submitter) or a person by Jira account ID. */
export interface ActivityEntry {
  /** ISO 8601 timestamp (UTC). Shown in MYT. */
  at: string;
  actor: string;
  text: string;
}

export interface Cancellation {
  /** `opus`: couldn't open the brief in step 2. `owner`: rejected in step 5. */
  by: 'opus' | 'owner';
  reason: string;
  at: string;
}

export interface Approval {
  by: string;
  at: string;
}

/** Fields entered on the step 1 form. */
export interface BriefSubmission {
  briefLink: string;
  campaignName: string;
  /** Jira account ID of the product owner. Draft ticket assignee in Opus. */
  ownerJiraAccountId: string;
  /** Jira account ID of the hub person. Assigned once the ticket is approved. */
  hubJiraAccountId: string;
  market?: string;
  locale?: string;
  /** YYYY-MM-DD */
  goLive?: string;
}

/** Case record. Not part of the content JSON. */
export interface CaseRecord extends BriefSubmission {
  id: string;
  status: CaseStatus;
  /** Opus case ID from Initiate Case. Null for simulated and seed cases. */
  opusCaseId: string | null;
  /** Opus execution of the Off-Platform Task that asked for owner input (spec 02). Null until it arrives. */
  opusExecutionId: string | null;
  /** ISO time after which Opus no longer accepts the owner's input (dispatch + 24 h). Null when there is no Opus task. */
  ownerInputDeadline: string | null;
  /** ISO time after which Opus no longer accepts the approve/reject decision (dispatch + 24 h, spec 03). Null when there is no Opus approval task. */
  approvalDeadline: string | null;
  /** True when Opus found no issues and went straight to approval without the owner input task (spec 03, section 16). */
  ownerInputSkipped: boolean;
  createdAt: string;
  updatedAt: string;
  activity: ActivityEntry[];
  /** Extracted content (step 2), then the owner-confirmed content (step 3 on). Null until extracted or if Opus cancelled. */
  content: CampaignPageRequest | null;
  findings: Findings;
  jira: JiraTicket | null;
  pdfUrl: string | null;
  approval: Approval | null;
  cancellation: Cancellation | null;
}

/** What GET /cases returns per case: the record without content and findings. */
export type CaseSummary = Omit<CaseRecord, 'content' | 'findings'>;

export type Decision = { decision: 'approve' } | { decision: 'reject'; reason: string };

export const STATUS_LABEL: Record<CaseStatus, string> = {
  waitingForAiValidation: 'Waiting for AI validation',
  waitingForOwnerInput: 'Waiting for owner input',
  creatingPdfAndTicket: 'Creating PDF and ticket',
  waitingForApproval: 'Waiting for approval',
  approved: 'Live',
  cancelled: 'Cancelled',
};

/** Dashboard / filter groups. */
export type StatusGroup = 'inProgress' | 'ownerInput' | 'approval' | 'approved' | 'cancelled';

export const STATUS_GROUPS: { key: StatusGroup; label: string; statuses: CaseStatus[] }[] = [
  { key: 'inProgress', label: 'In progress', statuses: ['waitingForAiValidation', 'creatingPdfAndTicket'] },
  { key: 'ownerInput', label: 'Waiting for owner input', statuses: ['waitingForOwnerInput'] },
  { key: 'approval', label: 'Waiting for approval', statuses: ['waitingForApproval'] },
  { key: 'approved', label: 'Live', statuses: ['approved'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
];

export function groupOf(status: CaseStatus): StatusGroup {
  return STATUS_GROUPS.find((g) => g.statuses.includes(status))!.key;
}

export function needsOwnerAction(status: CaseStatus) {
  return status === 'waitingForOwnerInput' || status === 'waitingForApproval';
}
