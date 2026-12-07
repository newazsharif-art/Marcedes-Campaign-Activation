import type { OpusCaseInputs } from '../../src/workflow/opusClient.js';
import { OWNER_INPUT_TASK } from '../../src/workflow/opusWorkflow.js';

/**
 * Input variables of the published Opus workflow, as Execute Case expects them.
 * The variable names belong to the workflow: if its inputs change, change them here.
 */
export const WORKFLOW_INPUTS: Record<keyof OpusCaseInputs, { variable: string; displayName: string }> = {
  briefLink: { variable: 'workflow_input_0i3t46uum', displayName: 'Campaign Brief Document Link' },
  ownerJiraAccountId: { variable: 'workflow_input_ab0tjz2d9', displayName: 'Assignee Account ID - Draft' },
  hubJiraAccountId: { variable: 'workflow_input_r6kb98vwy', displayName: 'Assignee Account ID - Approved' },
  /** Our case ID, passed back in the Off-Platform Task dispatch (spec 02). */
  caseId: { variable: OWNER_INPUT_TASK.submitCaseIdInput, displayName: 'Case ID' },
};

export type OpusVariable = { value: string; type: 'str'; displayName: string };

/** The Execute Case `payload`: one string variable per input. */
export function toExecutePayload(inputs: OpusCaseInputs): Record<string, OpusVariable> {
  const payload: Record<string, OpusVariable> = {};
  for (const key of Object.keys(WORKFLOW_INPUTS) as (keyof OpusCaseInputs)[]) {
    const { variable, displayName } = WORKFLOW_INPUTS[key];
    payload[variable] = { value: inputs[key], type: 'str', displayName };
  }
  return payload;
}
