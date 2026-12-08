// Spec 03: the Opus approval Off-Platform Task dispatch and the owner's decision with the callback.
import { afterEach, describe, expect, it, vi } from 'vitest';
import sample from '../../contracts/opus-owner-input-dispatch.sample.json';
import {
  createCaseService,
  OPUS_DECISION_CLOSED,
  OPUS_DECISION_DEADLINE_PASSED,
  OPUS_DECISION_FAILED,
  WorkflowError,
} from './caseService';
import { createMemoryStore } from './memoryStore';
import type { OpusCallback, OpusCallbackBody, OpusCallbackResult, OpusClient } from './opusClient';
import { APPROVAL_TASK } from './opusWorkflow';
import { cleanContent } from './seed';

const SETTINGS = { workflowId: 'b142d75b-fb2b-4184-868d-42830d16ba55', callbackHost: 'operator.opus.com' };
const OWNER = '61e5f95aeb1fb60071977049';
const HUB = '6405bb460d9b61193c2623f5';
const EXECUTION = '9c8096bc-8859-4d23-8628-3be4658d7f49';
const JIRA_URL = 'https://growthops.atlassian.net/jira/browse/OPUSDEMO-10';
const APPROVED = APPROVAL_TASK.outputs.approved;
/** The Jira node's output as Opus sends it (from the real dispatch, 2026-12-08). */
const TICKET = {
  summary: '140 Years of Innovation | Mercedes-Benz',
  priority: 'Lowest',
  issueType: '',
  description: 'This is a brand anniversary page celebrating 140 years of Mercedes-Benz.\n\nFull details are in the attached briefing PDF.',
  issueKeyOrId: 'OPUSDEMO-10',
  assigneeAccountId: '61e5f95aeb1fb60071977049',
  issueUrl: JIRA_URL,
};
const submission = {
  briefLink: 'https://docs.google.com/document/d/abc/edit',
  campaignName: '140 Years of Innovation',
  ownerJiraAccountId: OWNER,
  hubJiraAccountId: HUB,
};

type Inputs = Record<string, { type: string; value: string }>;
interface ApprovalBody {
  execution_id: string;
  workflow_id: string;
  inputs: Inputs;
  callback: { url: string; token: string; token_header: string };
  expected_output_schema: Record<string, unknown>;
}

/** An approval dispatch shaped like spec 03, section 5: our case ID and the Jira ticket as a json_string. */
function approvalFor(caseId: string, ticket: Record<string, unknown> = {}, patch: (d: ApprovalBody) => void = () => {}): ApprovalBody {
  const d: ApprovalBody = {
    execution_id: EXECUTION,
    workflow_id: SETTINGS.workflowId,
    inputs: {
      [APPROVAL_TASK.caseIdInput]: { type: 'str', value: caseId },
      [APPROVAL_TASK.jiraTicketInput]: { type: 'json_string', value: JSON.stringify({ ...TICKET, ...ticket }) },
    },
    callback: { url: `https://operator.opus.com/v1/execution/callback/${EXECUTION}`, token: 'tok-2', token_header: 'X-Opus-Callback-Token' },
    expected_output_schema: { [APPROVED]: { type: 'bool', display_name: 'Ticket Review Result', is_nullable: true } },
  };
  patch(d);
  return d;
}

function ownerInputFor(caseId: string) {
  const d = structuredClone(sample);
  d.inputs.workflow_input_ugpipnbd1.value = caseId;
  d.callback.token = 'tok-1';
  return d;
}

const confirmed = () => cleanContent('140 Years of Innovation', 'Malaysia', 'en-MY', '2026-12-24', '140-years');

/** A real Opus case that has been confirmed and is in Creating PDF and ticket. */
async function setup(callback: (cb: OpusCallback, body: OpusCallbackBody) => Promise<OpusCallbackResult> = async () => ({ ok: true })) {
  let clock = Date.parse('2026-12-08T02:00:00Z');
  const callbacks: [OpusCallback, OpusCallbackBody][] = [];
  let answer = async (_cb: OpusCallback, _body: OpusCallbackBody): Promise<OpusCallbackResult> => ({ ok: true });
  const opus: OpusClient = {
    initiateCase: async () => ({ caseId: 'opus-case-1' }),
    executeCase: async () => {},
    cancelCase: async () => {},
    sendCallback: async (cb, body) => {
      callbacks.push([cb, body]);
      return answer(cb, body);
    },
  };
  const store = createMemoryStore();
  const svc = createCaseService(store, () => clock, opus, SETTINGS);
  const { id } = await svc.submitBrief(submission);
  await svc.receiveOwnerInputTask(ownerInputFor(id));
  await svc.confirmFields(id, confirmed());
  callbacks.length = 0;
  answer = callback;
  clock += 60_000;
  return { svc, store, callbacks, id, tick: (ms: number) => (clock += ms) };
}

async function statusOf(p: Promise<unknown>): Promise<number | null> {
  return p.then(
    () => null,
    (e: unknown) => {
      expect(e).toBeInstanceOf(WorkflowError);
      return (e as WorkflowError).status;
    },
  );
}

describe('approval task dispatch', () => {
  afterEach(() => vi.restoreAllMocks());

  it('moves the case to Waiting for approval with the Draft ticket', async () => {
    const { svc, id } = await setup();
    expect((await svc.getCase(id)).status).toBe('creatingPdfAndTicket');
    expect(await svc.receiveApprovalTask(approvalFor(id))).toEqual({ caseId: id, changed: true, ownerInputSkipped: false });

    const c = await svc.getCase(id);
    expect(c.status).toBe('waitingForApproval');
    expect(c.jira).toEqual({ key: 'OPUSDEMO-10', status: 'Draft', url: JIRA_URL, assignee: null });
    expect(c.approvalDeadline).toBe('2026-12-09T02:01:00.000Z');
    expect(c.activity.at(-1)?.text).toBe('Created Draft ticket OPUSDEMO-10. Waiting for approval.');
  });

  it('never exposes the callback token', async () => {
    const { svc, id, store } = await setup();
    await svc.receiveApprovalTask(approvalFor(id));
    const record = await svc.getCase(id);
    expect(record).not.toHaveProperty('approvalTask');
    expect(JSON.stringify(record)).not.toContain('tok-2');
    expect(JSON.stringify(await svc.listCases())).not.toContain('tok-2');
    expect((await store.get(id))?.approvalTask?.callbackToken).toBe('tok-2');
  });

  it('reads the key from issueUrl when issueKeyOrId is not a key', async () => {
    const { svc, id } = await setup();
    await svc.receiveApprovalTask(approvalFor(id, { issueKeyOrId: '10042', issueUrl: 'https://growthops.atlassian.net/browse/OPUSDEMO-11' }));
    expect((await svc.getCase(id)).jira).toMatchObject({ key: 'OPUSDEMO-11', url: 'https://growthops.atlassian.net/browse/OPUSDEMO-11' });
  });

  it('accepts other spellings and shapes of the Jira ticket', async () => {
    const shapes: unknown[] = [
      { issueKey: 'OPUSDEMO-10', issueUrl: JIRA_URL },
      [TICKET],
      { issue: { issueKeyOrId: 'OPUSDEMO-10', issueUrl: JIRA_URL } },
    ];
    for (const shape of shapes) {
      const { svc, id } = await setup();
      await svc.receiveApprovalTask(approvalFor(id, {}, (d) => (d.inputs[APPROVAL_TASK.jiraTicketInput].value = JSON.stringify(shape))));
      expect((await svc.getCase(id)).jira).toMatchObject({ key: 'OPUSDEMO-10', url: JIRA_URL });
    }
  });

  it('refuses bad dispatches and stores nothing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { svc, id } = await setup();
    const cases: [unknown, number][] = [
      [approvalFor(id, {}, (d) => (d.workflow_id = 'other')), 400],
      [approvalFor(id, {}, (d) => (d.callback.url = 'https://evil.example.com/cb')), 400],
      [approvalFor(id, {}, (d) => (d.callback.token = '')), 400],
      [approvalFor(id, {}, (d) => delete d.inputs[APPROVAL_TASK.jiraTicketInput]), 422],
      [approvalFor(id, {}, (d) => (d.inputs[APPROVAL_TASK.jiraTicketInput].value = '{not json')), 422],
      [approvalFor(id, { issueUrl: undefined }), 422],
      [approvalFor(id, { issueUrl: 'javascript:alert(1)' }), 422],
      [approvalFor(id, { issueUrl: 'http://growthops.atlassian.net/jira/browse/OPUSDEMO-10' }), 422],
      [approvalFor(id, { issueKeyOrId: '', issueUrl: 'https://growthops.atlassian.net/jira/your-work' }), 422],
      [approvalFor(id, {}, (d) => (d.inputs[APPROVAL_TASK.caseIdInput].value = '')), 400],
      [approvalFor(id, {}, (d) => delete d.inputs[APPROVAL_TASK.caseIdInput]), 400],
      [approvalFor(id, {}, (d) => (d.expected_output_schema = { other_output: { type: 'bool' } })), 422],
      [approvalFor('CA-9999'), 404],
      [approvalFor('CA-1043'), 409], // seed case, not an Opus case
      ['not an object', 400],
    ];
    for (const [body, status] of cases) expect(await statusOf(svc.receiveApprovalTask(body))).toBe(status);
    const c = await svc.getCase(id);
    expect(c.status).toBe('creatingPdfAndTicket');
    expect(c.jira).toBeNull();
  });

  it('refuses a case that is not creating the PDF and ticket', async () => {
    const store = createMemoryStore();
    const opus: OpusClient = {
      initiateCase: async () => ({ caseId: 'opus-case-1' }),
      executeCase: async () => {},
      cancelCase: async () => {},
      sendCallback: async () => ({ ok: true }),
    };
    const svc = createCaseService(store, () => Date.parse('2026-12-08T02:00:00Z'), opus, SETTINGS);
    const { id } = await svc.submitBrief(submission);
    await svc.receiveOwnerInputTask(ownerInputFor(id));
    expect(await statusOf(svc.receiveApprovalTask(approvalFor(id)))).toBe(409);
  });

  it('answers a repeated dispatch without changing the case, even after the decision', async () => {
    const { svc, id } = await setup();
    await svc.receiveApprovalTask(approvalFor(id));
    const before = await svc.getCase(id);
    expect(await svc.receiveApprovalTask(approvalFor(id))).toEqual({ caseId: id, changed: false });
    expect((await svc.getCase(id)).activity).toHaveLength(before.activity.length);
    await svc.decide(id, { decision: 'approve' });
    expect(await svc.receiveApprovalTask(approvalFor(id))).toEqual({ caseId: id, changed: false });
    expect(await statusOf(svc.receiveApprovalTask(approvalFor(id, {}, (d) => (d.execution_id = 'other-exec'))))).toBe(409);
  });

  it('is unavailable without Opus', async () => {
    const svc = createCaseService(createMemoryStore());
    expect(await statusOf(svc.receiveApprovalTask(approvalFor('CA-1046')))).toBe(503);
  });
});

describe('decision with the Opus callback', () => {
  afterEach(() => vi.restoreAllMocks());

  it('approve sends true, then the case is Live with the ticket Open for the hub', async () => {
    const { svc, id, store, callbacks } = await setup();
    await svc.receiveApprovalTask(approvalFor(id));
    const c = await svc.decide(id, { decision: 'approve' });

    expect(callbacks).toEqual([
      [
        { url: `https://operator.opus.com/v1/execution/callback/${EXECUTION}`, tokenHeader: 'X-Opus-Callback-Token', token: 'tok-2' },
        { status: 'success', output_data: { [APPROVED]: true } },
      ],
    ]);
    expect(c.status).toBe('approved');
    expect(c.jira).toMatchObject({ key: 'OPUSDEMO-10', status: 'Open', assignee: HUB });
    expect(c.approval?.by).toBe(OWNER);
    expect(c.activity.slice(-2).map((a) => a.text)).toEqual(['Approved.', `Received the approval. Opening OPUSDEMO-10 and assigning it to ${HUB}.`]);
    const stored = await store.get(id);
    expect(stored?.approvalTask?.callbackToken).toBeNull();
    expect(stored?.approvalTask?.callbackSentAt).toBeTruthy();
  });

  it('reject sends false without the reason, then the case is Cancelled', async () => {
    const { svc, id, callbacks } = await setup();
    await svc.receiveApprovalTask(approvalFor(id));
    const c = await svc.decide(id, { decision: 'reject', reason: 'The CTA link is wrong.' });

    expect(callbacks.map(([, body]) => body)).toEqual([{ status: 'success', output_data: { [APPROVED]: false } }]);
    expect(c.status).toBe('cancelled');
    expect(c.jira?.status).toBe('Cancelled');
    expect(c.cancellation).toMatchObject({ by: 'owner', reason: 'The CTA link is wrong.' });
    expect(c.activity.slice(-2).map((a) => a.text)).toEqual(['Rejected. Reason: “The CTA link is wrong.”', 'Received the rejection. Cancelling OPUSDEMO-10.']);
  });

  it('does not call Opus for a bad decision body', async () => {
    const { svc, id, callbacks } = await setup();
    await svc.receiveApprovalTask(approvalFor(id));
    expect(await statusOf(svc.decide(id, { decision: 'reject', reason: 'no' }))).toBe(422);
    expect(await statusOf(svc.decide(id, { decision: 'maybe' } as never))).toBe(422);
    expect(callbacks).toHaveLength(0);
  });

  it('keeps the case and the token when Opus is down, so the owner can retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let result: OpusCallbackResult = { ok: false, status: 503, reason: 'HTTP 503' };
    const { svc, id, store, callbacks } = await setup(async () => result);
    await svc.receiveApprovalTask(approvalFor(id));

    const err = await svc.decide(id, { decision: 'approve' }).catch((e: WorkflowError) => e);
    expect(err).toMatchObject({ status: 502, message: OPUS_DECISION_FAILED });
    expect((await svc.getCase(id)).status).toBe('waitingForApproval');
    expect((await store.get(id))?.approvalTask?.callbackToken).toBe('tok-2');

    result = { ok: true };
    expect((await svc.decide(id, { decision: 'approve' })).status).toBe('approved');
    expect(callbacks).toHaveLength(2);
  });

  it('answers 409 when Opus no longer accepts the decision', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { svc, id } = await setup(async () => ({ ok: false, status: 401, reason: 'HTTP 401' }));
    await svc.receiveApprovalTask(approvalFor(id));
    const err = await svc.decide(id, { decision: 'approve' }).catch((e: WorkflowError) => e);
    expect(err).toMatchObject({ status: 409, message: OPUS_DECISION_CLOSED });
    expect((await svc.getCase(id)).status).toBe('waitingForApproval');
  });

  it('sends one callback when two decisions arrive at once', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { svc, id, callbacks } = await setup(async () => {
      await gate;
      return { ok: true };
    });
    await svc.receiveApprovalTask(approvalFor(id));
    const first = svc.decide(id, { decision: 'approve' });
    await new Promise((r) => setTimeout(r, 0));
    expect(await statusOf(svc.decide(id, { decision: 'reject', reason: 'Changed my mind.' }))).toBe(409);
    release();
    expect((await first).status).toBe('approved');
    expect(callbacks).toHaveLength(1);
  });

  it('refuses after the 24-hour deadline without calling Opus', async () => {
    const { svc, id, callbacks, tick } = await setup();
    await svc.receiveApprovalTask(approvalFor(id));
    tick(24 * 60 * 60 * 1000 + 1);
    const err = await svc.decide(id, { decision: 'approve' }).catch((e: WorkflowError) => e);
    expect(err).toMatchObject({ status: 409, message: OPUS_DECISION_DEADLINE_PASSED });
    expect(callbacks).toHaveLength(0);
  });

  it('keeps the simulated path for simulated cases', async () => {
    let clock = Date.parse('2026-12-08T02:00:00Z');
    const svc = createCaseService(createMemoryStore(), () => clock);
    const { id } = await svc.submitBrief(submission);
    clock += 5000;
    await svc.getCase(id);
    await svc.confirmFields(id, confirmed());
    clock += 5000;
    expect((await svc.getCase(id)).status).toBe('waitingForApproval');
    const c = await svc.decide(id, { decision: 'approve' });
    expect(c.status).toBe('approved');
    expect(c.approvalDeadline).toBeNull();
    expect(c.activity.at(-1)?.text).toMatch(/^Approved\. .* is Open and assigned to /);
  });
});

describe('clean brief: owner input skipped (spec 03, section 16)', () => {
  /** A real Opus case right after submit: still waiting for AI validation, no owner input task. */
  async function submitted(callback: () => Promise<OpusCallbackResult> = async () => ({ ok: true })) {
    let clock = Date.parse('2026-12-08T02:00:00Z');
    const callbacks: OpusCallbackBody[] = [];
    const opus: OpusClient = {
      initiateCase: async () => ({ caseId: 'opus-case-1' }),
      executeCase: async () => {},
      cancelCase: async () => {},
      sendCallback: async (_cb, body) => {
        callbacks.push(body);
        return callback();
      },
    };
    const svc = createCaseService(createMemoryStore(), () => clock, opus, SETTINGS);
    const { id } = await svc.submitBrief(submission);
    clock += 120_000;
    return { svc, id, callbacks };
  }

  it('moves the case from Waiting for AI validation to Waiting for approval', async () => {
    const { svc, id } = await submitted();
    expect((await svc.getCase(id)).status).toBe('waitingForAiValidation');
    expect(await svc.receiveApprovalTask(approvalFor(id))).toEqual({ caseId: id, changed: true, ownerInputSkipped: true });

    const c = await svc.getCase(id);
    expect(c).toMatchObject({ status: 'waitingForApproval', ownerInputSkipped: true, content: null, findings: {}, opusExecutionId: EXECUTION });
    expect(c.jira).toEqual({ key: 'OPUSDEMO-10', status: 'Draft', url: JIRA_URL, assignee: null });
    expect(c.approvalDeadline).toBe('2026-12-09T02:02:00.000Z');
    expect(c.activity.slice(-2).map((a) => a.text)).toEqual([
      'Found no issues in the brief. Skipped the owner check.',
      'Created Draft ticket OPUSDEMO-10. Waiting for approval.',
    ]);
  });

  it('answers a repeated dispatch without changing the case', async () => {
    const { svc, id } = await submitted();
    await svc.receiveApprovalTask(approvalFor(id));
    const before = (await svc.getCase(id)).activity.length;
    expect((await svc.receiveApprovalTask(approvalFor(id))).changed).toBe(false);
    expect((await svc.getCase(id)).activity).toHaveLength(before);
  });

  it('approves and rejects as usual', async () => {
    const a = await submitted();
    await a.svc.receiveApprovalTask(approvalFor(a.id));
    expect((await a.svc.decide(a.id, { decision: 'approve' })).status).toBe('approved');
    expect(a.callbacks).toEqual([{ status: 'success', output_data: { [APPROVED]: true } }]);

    const r = await submitted();
    await r.svc.receiveApprovalTask(approvalFor(r.id));
    const c = await r.svc.decide(r.id, { decision: 'reject', reason: 'Wrong hero image.' });
    expect(c).toMatchObject({ status: 'cancelled', cancellation: { by: 'owner', reason: 'Wrong hero image.' } });
    expect(r.callbacks).toEqual([{ status: 'success', output_data: { [APPROVED]: false } }]);
  });

  it('refuses an owner input dispatch after the skip', async () => {
    const { svc, id } = await submitted();
    await svc.receiveApprovalTask(approvalFor(id));
    expect(await statusOf(svc.receiveOwnerInputTask(ownerInputFor(id)))).toBe(409);
    expect((await svc.getCase(id)).content).toBeNull();
  });

  it('keeps ownerInputSkipped false on the normal path', async () => {
    const { svc, id } = await setup();
    await svc.receiveApprovalTask(approvalFor(id));
    expect((await svc.getCase(id)).ownerInputSkipped).toBe(false);
  });
});
