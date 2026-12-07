/**
 * Variable names of the published Opus workflow used by the Off-Platform Task
 * (spec 02). They belong to the workflow: if it changes, change them here.
 * The Execute Case inputs (spec 01) are in server/opus/workflowInputs.ts.
 */
export const OWNER_INPUT_TASK = {
  /** Our case ID, sent on submit and passed through to the task. */
  caseIdInput: 'workflow_input_34mff8nxb',
  /** json_string: the validation agent's output ({ outcome, content, findings, summary }). */
  validationInput: 'workflow_input_linn6vjjn',
  outputs: {
    /** json_string: the confirmed content JSON. */
    verifiedBrief: 'workflow_output_kmqc8zx1s',
    /** bool: the owner completed the review. */
    reviewStatus: 'workflow_output_vgm5txk1m',
    /** str: Jira account ID of the user assigned to the checking task (the product owner). */
    assigneeAccountId: 'workflow_output_r835jdkp7',
  },
} as const;

export const DEFAULT_CALLBACK_TOKEN_HEADER = 'X-Opus-Callback-Token';
