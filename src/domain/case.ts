import type { CampaignPageRequest } from './content';
import type { Findings } from './findings';

/** The 7 case statuses. There is no "Failed" status. */
export type CaseStatus =
  | 'submitted'
  | 'validating'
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
  /** Email of the assignee; null while the ticket is Draft (unassigned). */
  assignee: string | null;
}

/** Who wrote an activity entry: Opus, the market team (submitter) or a person by email. */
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
  ownerEmail: string;
  hubEmail: string;
  market?: string;
  locale?: string;
  /** YYYY-MM-DD */
  goLive?: string;
}

/** Case record. Not part of the content JSON. */
export interface CaseRecord extends BriefSubmission {
  id: string;
  status: CaseStatus;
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
  submitted: 'Submitted',
  validating: 'Validating',
  waitingForOwnerInput: 'Waiting for owner input',
  creatingPdfAndTicket: 'Creating PDF and ticket',
  waitingForApproval: 'Waiting for approval',
  approved: 'Approved (ticket Open)',
  cancelled: 'Cancelled',
};

/** Dashboard / filter groups. */
export type StatusGroup = 'inProgress' | 'ownerInput' | 'approval' | 'approved' | 'cancelled';

export const STATUS_GROUPS: { key: StatusGroup; label: string; statuses: CaseStatus[] }[] = [
  { key: 'inProgress', label: 'In progress', statuses: ['submitted', 'validating', 'creatingPdfAndTicket'] },
  { key: 'ownerInput', label: 'Waiting for owner input', statuses: ['waitingForOwnerInput'] },
  { key: 'approval', label: 'Waiting for approval', statuses: ['waitingForApproval'] },
  { key: 'approved', label: 'Approved', statuses: ['approved'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
];

export function groupOf(status: CaseStatus): StatusGroup {
  return STATUS_GROUPS.find((g) => g.statuses.includes(status))!.key;
}

export function needsOwnerAction(status: CaseStatus) {
  return status === 'waitingForOwnerInput' || status === 'waitingForApproval';
}
