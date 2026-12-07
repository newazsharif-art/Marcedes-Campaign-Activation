/**
 * Variable names of the published Opus workflow used by the Off-Platform Task
 * (spec 02). They belong to the workflow: if it changes, change them here.
 * The Execute Case inputs (spec 01) are in server/opus/workflowInputs.ts.
 */
export const OWNER_INPUT_TASK = {
  /** Our case ID, sent to the workflow by Execute Case on submit (spec 01). */
  submitCaseIdInput: 'workflow_input_34mff8nxb',
  /**
   * Inputs of the Off-Platform Task dispatch that may hold our case ID, in the
   * order they are read. The task sends it as workflow_input_zp9942a8k; the
   * submit variable is kept as a fallback.
   */
  dispatchCaseIdInputs: ['workflow_input_zp9942a8k', 'workflow_input_34mff8nxb'],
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
