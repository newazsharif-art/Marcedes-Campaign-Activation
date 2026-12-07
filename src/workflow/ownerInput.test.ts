// Spec 02: the Opus Off-Platform Task dispatch and the owner's confirm with the callback.
import { afterEach, describe, expect, it, vi } from 'vitest';
import sample from '../../contracts/opus-owner-input-dispatch.sample.json';
import {
  createCaseService,
  OPUS_CALLBACK_FAILED,
  OPUS_CLOSED,
  OPUS_DEADLINE_PASSED,
  WorkflowError,
  type CaseStore,
} from './caseService';
import { createMemoryStore } from './memoryStore';
import type { OpusCallback, OpusCallbackBody, OpusCallbackResult, OpusClient } from './opusClient';
import { describeDispatchInputs } from './opusOwnerInput';
import { cleanContent } from './seed';

const SETTINGS = { workflowId: 'b142d75b-fb2b-4184-868d-42830d16ba55', callbackHost: 'operator.opus.com' };
const OWNER = '61e5f95aeb1fb60071977049';
const submission = {
  briefLink: 'https://docs.google.com/document/d/abc/edit',
  campaignName: '140 Years of Innovation',
  ownerJiraAccountId: OWNER,
  hubJiraAccountId: '6405bb460d9b61193c2623f5',
};

type Dispatch = typeof sample & Record<string, unknown>;
/** The sample dispatch for `caseId`, with a known token. */
function dispatchFor(caseId: string, patch: (d: Dispatch) => void = () => {}): Dispatch {
  const d = structuredClone(sample) as Dispatch;
  d.inputs.workflow_input_zp9942a8k.value = caseId;
  d.callback.token = 'tok-1';
  patch(d);
  return d;
}

async function setup(callback: (cb: OpusCallback, body: OpusCallbackBody) => Promise<OpusCallbackResult> = async () => ({ ok: true })) {
  let clock = Date.parse('2026-12-07T02:00:00Z');
  const callbacks: [OpusCallback, OpusCallbackBody][] = [];
  const opus: OpusClient = {
    initiateCase: async () => ({ caseId: 'opus-case-1' }),
    executeCase: async () => {},
    cancelCase: async () => {},
    sendCallback: async (cb, body) => {
      callbacks.push([cb, body]);
      return callback(cb, body);
    },
  };
  const store = createMemoryStore();
  const svc = createCaseService(store, () => clock, opus, SETTINGS);
  const c = await svc.submitBrief(submission);
  return { svc, store, callbacks, id: c.id, tick: (ms: number) => (clock += ms) };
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

const confirmed = () => cleanContent('140 Years of Innovation', 'Malaysia', 'en-MY', '2026-12-24', '140-years');

describe('Off-Platform Task dispatch', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps the sample to Waiting for owner input', async () => {
    const { svc, id, tick } = await setup();
    expect(id).toBe('CA-1046');
    tick(5000);
    expect(await svc.receiveOwnerInputTask(dispatchFor(id))).toEqual({ caseId: id, changed: true });

    const c = await svc.getCase(id);
    expect(c.status).toBe('waitingForOwnerInput');
    expect(c.content?.sections).toHaveLength(10);
    expect(Object.keys(c.findings)).toHaveLength(17);
    expect(c).toMatchObject({ market: 'Malaysia', locale: 'en-MY', goLive: '2026-12-24', campaignName: '140 Years of Innovation' });
    expect(c.opusExecutionId).toBe('9c8096bc-8859-4d23-8628-3be4658d7f49');
    expect(c.ownerInputDeadline).toBe('2026-12-08T02:00:05.000Z');
    expect(c.activity.at(-1)?.text).toBe('Extracted 10 sections. Flagged 2 fields and 15 to check. Waiting for the product owner to confirm.');
  });

  it('never exposes the callback token', async () => {
    const { svc, id, store } = await setup();
    await svc.receiveOwnerInputTask(dispatchFor(id));
    const record = await svc.getCase(id);
    expect(record).not.toHaveProperty('opusTask');
    expect(JSON.stringify(record)).not.toContain('tok-1');
    expect(JSON.stringify(await svc.listCases())).not.toContain('tok-1');
    expect((await store.get(id))?.opusTask?.callbackToken).toBe('tok-1');
  });

  it('refuses bad dispatches and stores nothing', async () => {
    const { svc, id } = await setup();
    const cases: [Dispatch | unknown, number][] = [
      [dispatchFor(id, (d) => (d.workflow_id = 'other')), 400],
      [dispatchFor(id, (d) => (d.inputs.workflow_input_zp9942a8k.value = '')), 400],
      [dispatchFor(id, (d) => (d.inputs.workflow_input_zp9942a8k.value = 'CA-1046; drop')), 400],
      [dispatchFor('CA-9999'), 404],
      [dispatchFor('CA-1044'), 409], // seed case, not an Opus case
      [dispatchFor(id, (d) => (d.callback.url = 'https://evil.example.com/cb')), 400],
      [dispatchFor(id, (d) => (d.callback.url = 'http://operator.opus.com/v1/execution/callback/x')), 400],
      [dispatchFor(id, (d) => (d.callback.token = '')), 400],
      [dispatchFor(id, (d) => (d.inputs.workflow_input_linn6vjjn.value = '{not json')), 422],
      [dispatchFor(id, (d) => (d.inputs.workflow_input_linn6vjjn.value = JSON.stringify({ outcome: 'cancel', cancelReason: 'x' }))), 422],
      [dispatchFor(id, (d) => (d.inputs.workflow_input_linn6vjjn.value = JSON.stringify({ outcome: 'ok', content: { campaign: {}, page: {} } }))), 422],
      ['not an object', 400],
    ];
    for (const [body, status] of cases) expect(await statusOf(svc.receiveOwnerInputTask(body))).toBe(status);
    const c = await svc.getCase(id);
    expect(c.status).toBe('waitingForAiValidation');
    expect(c.content).toBeNull();
  });

  it('falls back to the submit variable for the case ID', async () => {
    const { svc, id } = await setup();
    const d = dispatchFor(id) as Record<string, any>;
    const { workflow_input_zp9942a8k, ...rest } = d.inputs;
    d.inputs = { ...rest, workflow_input_34mff8nxb: workflow_input_zp9942a8k };
    expect(await svc.receiveOwnerInputTask(d)).toEqual({ caseId: id, changed: true });
  });

  it('describes the dispatch inputs without their values', () => {
    const line = describeDispatchInputs(dispatchFor('CA-1046'));
    expect(line).toContain('workflow_input_zp9942a8k(str, string[7])');
    expect(line).toContain('workflow_input_linn6vjjn(json_string, string[');
    expect(line).not.toContain('CA-1046');
  });

  it('answers a repeated dispatch without changing the case', async () => {
    const { svc, id } = await setup();
    await svc.receiveOwnerInputTask(dispatchFor(id));
    const before = await svc.getCase(id);
    expect(await svc.receiveOwnerInputTask(dispatchFor(id))).toEqual({ caseId: id, changed: false });
    expect((await svc.getCase(id)).activity).toHaveLength(before.activity.length);
  });

  it('refuses a dispatch with another execution ID once the case has moved on', async () => {
    const { svc, id } = await setup();
    await svc.receiveOwnerInputTask(dispatchFor(id));
    await svc.confirmFields(id, confirmed());
    expect(await statusOf(svc.receiveOwnerInputTask(dispatchFor(id, (d) => (d.execution_id = 'other-exec'))))).toBe(409);
  });

  it('drops malformed findings', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { svc, id } = await setup();
    const inner = JSON.parse(sample.inputs.workflow_input_linn6vjjn.value);
    inner.findings['S1.title'] = { status: 'wrong', source: 'x', comment: 'y' };
    inner.findings['S2.title'] = { status: 'check', source: null, comment: 'y' };
    await svc.receiveOwnerInputTask(dispatchFor(id, (d) => (d.inputs.workflow_input_linn6vjjn.value = JSON.stringify(inner))));
    const { findings } = await svc.getCase(id);
    expect(Object.keys(findings)).toHaveLength(17);
    expect(findings['S1.title']).toBeUndefined();
  });

  it('is unavailable without Opus', async () => {
    const svc = createCaseService(createMemoryStore());
    expect(await statusOf(svc.receiveOwnerInputTask(dispatchFor('CA-1046')))).toBe(503);
  });
});

describe('owner confirm with the Opus callback', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends the confirmed content, then moves to Creating PDF and ticket', async () => {
    const { svc, id, store, callbacks } = await setup();
    await svc.receiveOwnerInputTask(dispatchFor(id));
    const content = confirmed();
    const c = await svc.confirmFields(id, content);

    expect(callbacks).toEqual([
      [
        { url: 'https://operator.opus.com/v1/execution/callback/9c8096bc-8859-4d23-8628-3be4658d7f49', tokenHeader: 'X-Opus-Callback-Token', token: 'tok-1' },
        {
          status: 'success',
          output_data: {
            workflow_output_kmqc8zx1s: JSON.stringify(content),
            workflow_output_vgm5txk1m: true,
            workflow_output_r835jdkp7: OWNER,
          },
        },
      ],
    ]);
    expect(c.status).toBe('creatingPdfAndTicket');
    expect(c.activity.slice(-2).map((a) => a.text)).toEqual([
      'Confirmed the fields and submitted them.',
      'Received the confirmed fields. Creating the structured PDF and the Draft ticket.',
    ]);
    const stored = await store.get(id);
    expect(stored?.pending).toBeNull();
    expect(stored?.opusTask?.callbackToken).toBeNull();
    expect(stored?.opusTask?.callbackSentAt).toBeTruthy();
  });

  it('does not call Opus when the content still fails validation', async () => {
    const { svc, id, callbacks } = await setup();
    await svc.receiveOwnerInputTask(dispatchFor(id));
    const { content } = await svc.getCase(id);
    expect(await statusOf(svc.confirmFields(id, content!))).toBe(422);
    expect(callbacks).toHaveLength(0);
  });

  it('keeps the case and the token when Opus is down, so the owner can retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let result: OpusCallbackResult = { ok: false, status: 503, reason: 'HTTP 503' };
    const { svc, id, store, callbacks } = await setup(async () => result);
    await svc.receiveOwnerInputTask(dispatchFor(id));

    const err = await svc.confirmFields(id, confirmed()).catch((e: WorkflowError) => e);
    expect(err).toMatchObject({ status: 502, message: OPUS_CALLBACK_FAILED });
    expect((await svc.getCase(id)).status).toBe('waitingForOwnerInput');
    expect((await store.get(id))?.opusTask?.callbackToken).toBe('tok-1');

    result = { ok: false, status: null, reason: 'timed out' };
    expect(await statusOf(svc.confirmFields(id, confirmed()))).toBe(502);
    result = { ok: true };
    expect((await svc.confirmFields(id, confirmed())).status).toBe('creatingPdfAndTicket');
    expect(callbacks).toHaveLength(3);
  });

  it('answers 409 when Opus no longer accepts the callback', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { svc, id } = await setup(async () => ({ ok: false, status: 401, reason: 'HTTP 401' }));
    await svc.receiveOwnerInputTask(dispatchFor(id));
    const err = await svc.confirmFields(id, confirmed()).catch((e: WorkflowError) => e);
    expect(err).toMatchObject({ status: 409, message: OPUS_CLOSED });
  });

  it('sends one callback when two confirms arrive at once', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { svc, id, callbacks } = await setup(async () => {
      await gate;
      return { ok: true };
    });
    await svc.receiveOwnerInputTask(dispatchFor(id));
    const first = svc.confirmFields(id, confirmed());
    await new Promise((r) => setTimeout(r, 0));
    expect(await statusOf(svc.confirmFields(id, confirmed()))).toBe(409);
    release();
    expect((await first).status).toBe('creatingPdfAndTicket');
    expect(callbacks).toHaveLength(1);
  });

  it('refuses after the 24-hour deadline without calling Opus', async () => {
    const { svc, id, callbacks, tick } = await setup();
    await svc.receiveOwnerInputTask(dispatchFor(id));
    tick(24 * 60 * 60 * 1000 + 1);
    const err = await svc.confirmFields(id, confirmed()).catch((e: WorkflowError) => e);
    expect(err).toMatchObject({ status: 409, message: OPUS_DEADLINE_PASSED });
    expect(callbacks).toHaveLength(0);
  });

  it('leaves out outputs the task does not declare', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { svc, id, callbacks } = await setup();
    await svc.receiveOwnerInputTask(
      dispatchFor(id, (d) => {
        delete (d.expected_output_schema as Record<string, unknown>).workflow_output_r835jdkp7;
      }),
    );
    await svc.confirmFields(id, confirmed());
    expect(Object.keys(callbacks[0][1].output_data).sort()).toEqual(['workflow_output_kmqc8zx1s', 'workflow_output_vgm5txk1m']);
  });

  it('keeps the simulated path for seed and simulated cases', async () => {
    let clock = Date.parse('2026-12-07T02:00:00Z');
    const store: CaseStore = createMemoryStore();
    const svc = createCaseService(store, () => clock);
    const c = await svc.submitBrief(submission);
    clock += 4000;
    expect((await svc.getCase(c.id)).status).toBe('waitingForOwnerInput');
    const done = await svc.confirmFields(c.id, confirmed());
    expect(done.status).toBe('creatingPdfAndTicket');
    expect((await store.get(c.id))?.pending?.step).toBe('createTicket');
  });
});
