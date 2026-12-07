import { describe, expect, it, vi } from 'vitest';
import { getOpusConfig } from './config';
import { createHttpOpusClient } from './httpOpusClient';

const config = { baseUrl: 'https://operator.example.com', apiKey: 'secret-key', workflowId: 'wf-123' };

function stubFetch(...responses: Response[]) {
  const fn = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => responses.shift() ?? new Response('{}', { status: 500 }));
  return fn;
}
const json = (body: unknown, status = 201) => new Response(JSON.stringify(body), { status });

describe('httpOpusClient', () => {
  it('initiates a case for the configured workflow', async () => {
    const f = stubFetch(json({ caseId: 'case-9' }));
    const client = createHttpOpusClient(config, f as unknown as typeof fetch);
    expect(await client.initiateCase({ title: 'CA-1 · X', description: 'D' })).toEqual({ caseId: 'case-9' });

    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://operator.example.com/api/v1/case');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ 'x-service-key': 'secret-key', 'Content-Type': 'application/json' });
    expect(JSON.parse(init?.body as string)).toEqual({ workflowId: 'wf-123', title: 'CA-1 · X', description: 'D' });
  });

  it('executes with the workflow input variables', async () => {
    const f = stubFetch(json({ success: true, caseId: 'case-9', message: 'Job execution started' }));
    const client = createHttpOpusClient(config, f as unknown as typeof fetch);
    await client.executeCase('case-9', { caseId: 'CA-1046', briefLink: 'https://docs.google.com/document/d/a/edit', ownerJiraAccountId: 'owner-id', hubJiraAccountId: 'hub-id' });

    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://operator.example.com/api/v1/case/case-9/execute');
    expect(JSON.parse(init?.body as string)).toEqual({
      payload: {
        workflow_input_0i3t46uum: { value: 'https://docs.google.com/document/d/a/edit', type: 'str', displayName: 'Campaign Brief Document Link' },
        workflow_input_ab0tjz2d9: { value: 'owner-id', type: 'str', displayName: 'Assignee Account ID - Draft' },
        workflow_input_r6kb98vwy: { value: 'hub-id', type: 'str', displayName: 'Assignee Account ID - Approved' },
        workflow_input_34mff8nxb: { value: 'CA-1046', type: 'str', displayName: 'Case ID' },
      },
    });
  });

  it('cancels a case', async () => {
    const f = stubFetch(new Response(null, { status: 200 }));
    await createHttpOpusClient(config, f as unknown as typeof fetch).cancelCase('case-9');
    expect(f.mock.calls[0][0]).toBe('https://operator.example.com/api/v1/case/case-9/cancel');
  });

  it('throws on success: false, HTTP errors and a missing caseId, without leaking the key', async () => {
    const client = (r: Response) => createHttpOpusClient(config, stubFetch(r) as unknown as typeof fetch);
    await expect(client(json({ success: false, error: { message: 'bad' } })).executeCase('c', { caseId: 'CA-1', briefLink: 'a', ownerJiraAccountId: 'b', hubJiraAccountId: 'c' })).rejects.toThrow();
    const err = await client(json({ message: 'no' }, 401))
      .initiateCase({ title: 't', description: 'd' })
      .catch((e: Error) => e);
    expect((err as Error).message).toBe('POST /api/v1/case: HTTP 401');
    expect((err as Error).message).not.toContain('secret-key');
    await expect(client(json({})).initiateCase({ title: 't', description: 'd' })).rejects.toThrow(/no caseId/);
  });
});

describe('httpOpusClient.sendCallback', () => {
  const cb = { url: 'https://operator.example.com/v1/execution/callback/ex-1', tokenHeader: 'X-Opus-Callback-Token', token: 'tok-1' };
  const body = { status: 'success' as const, output_data: { workflow_output_vgm5txk1m: true } };

  it('posts the bare outputs with the task token and no service key', async () => {
    const f = stubFetch(new Response(null, { status: 200 }));
    expect(await createHttpOpusClient(config, f as unknown as typeof fetch).sendCallback(cb, body)).toEqual({ ok: true });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(cb.url);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'X-Opus-Callback-Token': 'tok-1', 'Content-Type': 'application/json' });
    expect(JSON.parse(init?.body as string)).toEqual(body);
  });

  it('returns the HTTP status or a network failure instead of throwing', async () => {
    const r401 = await createHttpOpusClient(config, stubFetch(new Response('spent', { status: 401 })) as unknown as typeof fetch).sendCallback(cb, body);
    expect(r401).toMatchObject({ ok: false, status: 401 });
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const net = await createHttpOpusClient(config, down as unknown as typeof fetch).sendCallback(cb, body);
    expect(net).toMatchObject({ ok: false, status: null });
    expect(JSON.stringify(net)).not.toContain('tok-1');
  });
});

describe('getOpusConfig', () => {
  it('needs both the key and the workflow ID', () => {
    expect(getOpusConfig({ OPUS_API_KEY: 'k' } as NodeJS.ProcessEnv)).toBeNull();
    expect(getOpusConfig({ OPUS_WORKFLOW_ID: 'w' } as NodeJS.ProcessEnv)).toBeNull();
    expect(getOpusConfig({ OPUS_API_KEY: 'k', OPUS_WORKFLOW_ID: 'w' } as NodeJS.ProcessEnv)).toEqual({ baseUrl: 'https://operator.opus.com', apiKey: 'k', workflowId: 'w' });
    expect(getOpusConfig({ OPUS_API_KEY: 'k', OPUS_WORKFLOW_ID: 'w', OPUS_BASE_URL: 'https://x.example.com/' } as NodeJS.ProcessEnv)?.baseUrl).toBe('https://x.example.com');
  });
});
