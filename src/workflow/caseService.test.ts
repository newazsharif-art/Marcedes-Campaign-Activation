import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCaseService, OPUS_START_FAILED, STEP_MS, type StoredCase, WorkflowError } from './caseService';
import { createMemoryStore } from './memoryStore';
import type { OpusCaseInputs, OpusClient } from './opusClient';

const submission = {
  briefLink: '  https://docs.google.com/document/d/abc/edit  ',
  campaignName: ' 140 Years of Innovation ',
  ownerJiraAccountId: ' 61e5f95aeb1fb60071977049 ',
  hubJiraAccountId: '6405bb460d9b61193c2623f5',
};

function fakeOpus(overrides: Partial<OpusClient> = {}) {
  const calls = {
    initiate: [] as { title: string; description: string }[],
    execute: [] as [string, OpusCaseInputs][],
    cancel: [] as string[],
  };
  const client: OpusClient = {
    initiateCase: overrides.initiateCase ?? (async (input) => (calls.initiate.push(input), { caseId: 'opus-case-1' })),
    executeCase: overrides.executeCase ?? (async (id, inputs) => void calls.execute.push([id, inputs])),
    cancelCase: overrides.cancelCase ?? (async (id) => void calls.cancel.push(id)),
    sendCallback: overrides.sendCallback ?? (async () => ({ ok: true })),
  };
  return { client, calls };
}

async function rejectsWith(p: Promise<unknown>, status: number, message?: string) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(WorkflowError);
  expect((err as WorkflowError).status).toBe(status);
  if (message) expect((err as WorkflowError).message).toBe(message);
}

describe('submitBrief with Opus', () => {
  afterEach(() => vi.restoreAllMocks());

  it('initiates and executes an Opus case with the trimmed form values', async () => {
    const { client, calls } = fakeOpus();
    const svc = createCaseService(createMemoryStore(), Date.now, client);
    const c = await svc.submitBrief(submission);

    expect(c.id).toBe('CA-1046');
    expect(calls.initiate).toEqual([{ title: 'CA-1046 · 140 Years of Innovation', description: 'Campaign page brief submitted from Campaign Activation.' }]);
    expect(calls.execute).toEqual([
      [
        'opus-case-1',
        {
          caseId: 'CA-1046',
          briefLink: 'https://docs.google.com/document/d/abc/edit',
          ownerJiraAccountId: '61e5f95aeb1fb60071977049',
          hubJiraAccountId: '6405bb460d9b61193c2623f5',
        },
      ],
    ]);
    expect(calls.cancel).toEqual([]);
    expect(c).toMatchObject({ status: 'waitingForAiValidation', opusCaseId: 'opus-case-1' });
    expect(c.activity.map((a) => a.text)).toEqual(['Submitted the brief.', 'Started Opus case opus-case-1. Waiting for AI validation.']);
  });

  it('stays in Waiting for AI validation and can be found by the Opus case ID', async () => {
    let clock = Date.parse('2026-12-07T02:00:00Z');
    const store = createMemoryStore();
    const svc = createCaseService(store, () => clock, fakeOpus().client);
    const c = await svc.submitBrief(submission);

    clock += 60 * 60_000;
    expect((await svc.getCase(c.id)).status).toBe('waitingForAiValidation');
    const stored = await store.findByOpusCaseId('opus-case-1');
    expect(stored?.id).toBe(c.id);
    expect(stored?.pending).toBeNull();
  });

  it('returns 502 and saves nothing when Initiate fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client, calls } = fakeOpus({
      initiateCase: async () => {
        throw new Error('HTTP 401');
      },
    });
    const store = createMemoryStore();
    const svc = createCaseService(store, Date.now, client);
    await rejectsWith(svc.submitBrief(submission), 502, OPUS_START_FAILED);
    expect(calls.cancel).toEqual([]);
    expect((await store.list()).some((c) => c.campaignName === '140 Years of Innovation' && c.id === 'CA-1046')).toBe(false);
  });

  it('cancels the Opus case, returns 502 and saves nothing when Execute fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client, calls } = fakeOpus({
      executeCase: async () => {
        throw new Error('HTTP 500');
      },
    });
    const store = createMemoryStore();
    const svc = createCaseService(store, Date.now, client);
    await rejectsWith(svc.submitBrief(submission), 502, OPUS_START_FAILED);
    expect(calls.cancel).toEqual(['opus-case-1']);
    expect(await store.get('CA-1046')).toBeNull();
  });

  it('still returns 502 when the cancel fails too', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client } = fakeOpus({
      executeCase: async () => {
        throw new Error('HTTP 500');
      },
      cancelCase: async () => {
        throw new Error('HTTP 503');
      },
    });
    const svc = createCaseService(createMemoryStore(), Date.now, client);
    await rejectsWith(svc.submitBrief(submission), 502, OPUS_START_FAILED);
    expect(errors.mock.calls.some(([m]) => String(m).includes('orphaned'))).toBe(true);
  });
});

describe('submitBrief without Opus (simulation)', () => {
  it('waits for AI validation, then for the owner', async () => {
    let clock = Date.parse('2026-12-07T02:00:00Z');
    const svc = createCaseService(createMemoryStore(), () => clock);
    const c = await svc.submitBrief(submission);
    expect(c).toMatchObject({ status: 'waitingForAiValidation', opusCaseId: null });

    clock += STEP_MS.finishValidating - 1;
    expect((await svc.getCase(c.id)).status).toBe('waitingForAiValidation');
    clock += 1;
    expect((await svc.getCase(c.id)).status).toBe('waitingForOwnerInput');
  });

  it('rejects the old field names', async () => {
    const svc = createCaseService(createMemoryStore());
    const old = { briefLink: submission.briefLink, campaignName: 'X', ownerEmail: 'po@example.com', hubEmail: 'hub@example.com' };
    await rejectsWith(svc.submitBrief(old as never), 422);
  });
});

describe('records saved before spec 01', () => {
  it('are read with the new field names, status and opusCaseId', async () => {
    const store = createMemoryStore();
    const svc = createCaseService(store);
    await svc.listCases(); // seeds
    const legacy = {
      ...(await store.get('CA-1045'))!,
      ownerEmail: 'owner@example.com',
      hubEmail: 'hub@example.com',
      status: 'validating',
    } as Record<string, unknown>;
    delete legacy.ownerJiraAccountId;
    delete legacy.hubJiraAccountId;
    delete legacy.opusCaseId;
    await store.put(legacy as unknown as StoredCase);

    const c = (await svc.getCase('CA-1045')) as unknown as Record<string, unknown>;
    expect(c).toMatchObject({ ownerJiraAccountId: 'owner@example.com', hubJiraAccountId: 'hub@example.com', status: 'waitingForAiValidation', opusCaseId: null });
    expect(c.ownerEmail).toBeUndefined();
    expect(c.hubEmail).toBeUndefined();
    expect((await store.get('CA-1045')) as unknown as Record<string, unknown>).not.toHaveProperty('ownerEmail');
  });
});
