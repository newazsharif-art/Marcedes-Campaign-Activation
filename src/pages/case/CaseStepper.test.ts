// Spec 03, section 16: the stepper for a clean brief that skipped owner input.
import { describe, expect, it } from 'vitest';
import { stepStates } from './CaseStepper';

describe('stepStates', () => {
  it('shows Confirm fields as skipped when Opus skipped owner input', () => {
    const steps = stepStates({ status: 'waitingForApproval', cancellation: null, ownerInputSkipped: true });
    expect(steps[2]).toEqual({ state: 'done', sub: 'Skipped: no issues' });
    expect(steps[4]).toEqual({ state: 'current', sub: 'Waiting for product owner' });
  });

  it('shows Confirm fields as done on the normal path', () => {
    expect(stepStates({ status: 'waitingForApproval', cancellation: null, ownerInputSkipped: false })[2]).toEqual({ state: 'done', sub: 'Done' });
  });
});
