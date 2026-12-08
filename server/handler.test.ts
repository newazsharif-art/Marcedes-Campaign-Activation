import { describe, expect, it, vi } from 'vitest';
import { createMemoryStore } from '../src/workflow/memoryStore.js';
import { cleanContent } from '../src/workflow/seed.js';

// The handler on an in-memory store instead of Redis; same CaseStore interface.
vi.mock('./redisStore.js', () => ({ createRedisStore: () => createMemoryStore() }));

const { handle } = await import('./handler.js');

let clock = Date.parse('2026-12-04T02:00:00Z');
vi.spyOn(Date, 'now').mockImplementation(() => clock);

const BASE = 'https://demo.example.com';
async function call(method: string, path: string, body?: unknown) {
  const res = await handle(
    new Request(BASE + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return { status: res.status, body: (await res.json()) as any };
}

describe('API handler', () => {
  it('seeds on first use and lists cases', async () => {
    const { status, body } = await call('GET', '/api/cases');
    expect(status).toBe(200);
    expect(body.map((c: { id: string }) => c.id).sort()).toEqual(['CA-1040', 'CA-1041', 'CA-1042', 'CA-1043', 'CA-1044', 'CA-1045']);
    expect(body[0].content).toBeUndefined(); // summaries only
  });

  it('runs a new case through all steps, advancing Opus steps on read', async () => {
    const created = await call('POST', '/api/cases', {
      briefLink: 'https://drive.google.com/file/d/x/view',
      campaignName: 'API Test',
      ownerJiraAccountId: 'po@example.com',
      hubJiraAccountId: 'hub@example.com',
    });
    expect(created.status).toBe(201);
    expect(created.body.id).toBe('CA-1046');
    expect(created.body.pending).toBeUndefined(); // storage-only field is not exposed

    expect(created.body.status).toBe('waitingForAiValidation');
    clock += 1500;
    expect((await call('GET', '/api/cases/CA-1046')).body.status).toBe('waitingForAiValidation');
    clock += 3000;
    const waiting = await call('GET', '/api/cases/CA-1046');
    expect(waiting.body.status).toBe('waitingForOwnerInput');
    expect(waiting.body.activity.map((a: { text: string }) => a.text)).toHaveLength(3);

    const bad = await call('POST', '/api/cases/CA-1046/confirm', { content: waiting.body.content });
    expect(bad.status).toBe(422);

    const ok = await call('POST', '/api/cases/CA-1046/confirm', { content: cleanContent('API Test', 'Malaysia', 'en-MY', '2026-12-24', 'api-test') });
    expect(ok.body.status).toBe('creatingPdfAndTicket');

    clock += 3000;
    const review = await call('GET', '/api/cases/CA-1046');
    expect(review.body.status).toBe('waitingForApproval');
    expect(review.body.jira.status).toBe('Draft');

    const early = await call('POST', '/api/cases/CA-1046/decision', { decision: 'reject', reason: 'no' });
    expect(early.status).toBe(422);
    const decided = await call('POST', '/api/cases/CA-1046/decision', { decision: 'approve' });
    expect(decided.body.status).toBe('approved');
    expect(decided.body.jira).toMatchObject({ status: 'Open', assignee: 'hub@example.com' });

    const again = await call('POST', '/api/cases/CA-1046/decision', { decision: 'approve' });
    expect(again.status).toBe(409);
  });

  it('returns the contract errors', async () => {
    expect((await call('GET', '/api/cases/CA-9999')).status).toBe(404);
    expect((await call('POST', '/api/cases', { briefLink: 'nope' })).status).toBe(422);
    expect((await call('DELETE', '/api/cases')).status).toBe(405);
    const res = await handle(new Request(BASE + '/api/cases', { method: 'POST', body: '{not json' }));
    expect(res.status).toBe(400);
  });

  it('reads the case ID from the query when Vercel passes the [id] route pattern', async () => {
    const { status, body } = await call('GET', '/api/cases/[id]?id=CA-1044');
    expect(status).toBe(200);
    expect(body.id).toBe('CA-1044');
  });

  it('reset restores the seed', async () => {
    expect((await call('POST', '/api/reset', {})).status).toBe(200);
    const { body } = await call('GET', '/api/cases');
    expect(body).toHaveLength(6);
  });
});

describe('basic authentication', () => {
  const env = { BASIC_AUTH_USER: 'team', BASIC_AUTH_PASSWORD: 'pa:ss' };
  const basic = (u: string, p: string) => 'Basic ' + btoa(`${u}:${p}`);
  const get = (authorization?: string) =>
    handle(new Request(BASE + '/api/cases', { headers: authorization ? { authorization } : undefined }));

  it('asks for the login when it is missing or wrong', async () => {
    vi.stubEnv('BASIC_AUTH_USER', env.BASIC_AUTH_USER);
    vi.stubEnv('BASIC_AUTH_PASSWORD', env.BASIC_AUTH_PASSWORD);
    try {
      for (const res of [await get(), await get(basic('team', 'wrong')), await get(basic('other', 'pa:ss')), await get('Bearer x')]) {
        expect(res.status).toBe(401);
        expect(res.headers.get('WWW-Authenticate')).toMatch(/^Basic realm=/);
      }
      expect((await get(basic('team', 'pa:ss'))).status).toBe(200);
      const reset = await handle(new Request(BASE + '/api/reset', { method: 'POST' }));
      expect(reset.status).toBe(401);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('is off when the variables are not set', async () => {
    vi.stubEnv('BASIC_AUTH_USER', '');
    vi.stubEnv('BASIC_AUTH_PASSWORD', '');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect((await get()).status).toBe(200);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});


describe('Opus Off-Platform Task dispatch (spec 02)', () => {
  const dispatch = (headers: Record<string, string>, body: unknown = { workflow_id: 'x' }) =>
    handle(new Request(BASE + '/api/opus/owner-input', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }));

  it('needs the webhook secret, not the basic auth login', async () => {
    vi.stubEnv('BASIC_AUTH_USER', 'team');
    vi.stubEnv('BASIC_AUTH_PASSWORD', 'pw');
    vi.stubEnv('OPUS_WEBHOOK_SECRET', 'hook-secret');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect((await dispatch({})).status).toBe(401);
      expect((await dispatch({ 'X-Opus-Webhook-Secret': 'wrong' })).status).toBe(401);
      const ok = await dispatch({ 'X-Opus-Webhook-Secret': 'hook-secret' });
      // Past auth: without Opus config the service answers 503, never a basic auth challenge.
      expect(ok.status).toBe(503);
      expect(ok.headers.get('WWW-Authenticate')).toBeNull();
      const notJson = await handle(
        new Request(BASE + '/api/opus/owner-input', { method: 'POST', headers: { 'X-Opus-Webhook-Secret': 'hook-secret' }, body: '{nope' }),
      );
      expect(notJson.status).toBe(400);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('answers GET as a reachability check and logs every call without secrets', async () => {
    vi.stubEnv('OPUS_WEBHOOK_SECRET', 'hook-secret');
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const res = await handle(new Request(BASE + '/api/opus/owner-input?probe=1', { headers: { 'X-Opus-Webhook-Secret': 'hook-secret' } }));
      expect(res.status).toBe(200);
      expect((await res.json()).ok).toBe(true);
      const line = info.mock.calls.map(([m]) => String(m)).find((m) => m.includes('arrived'))!;
      expect(line).toContain('GET /api/opus/owner-input arrived: secret header ok');
      expect(line).toContain('query keys probe');
      expect(line).not.toContain('hook-secret');
      expect((await handle(new Request(BASE + '/api/opus/owner-input', { method: 'PUT' }))).status).toBe(405);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('is closed when the secret is not configured', async () => {
    vi.stubEnv('OPUS_WEBHOOK_SECRET', '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await dispatch({ 'X-Opus-Webhook-Secret': '' })).status).toBe(503);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('Opus approval task dispatch (spec 03)', () => {
  const dispatch = (headers: Record<string, string>) =>
    handle(new Request(BASE + '/api/opus/approval', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{"workflow_id":"x"}' }));

  it('needs the webhook secret, not the basic auth login', async () => {
    vi.stubEnv('BASIC_AUTH_USER', 'team');
    vi.stubEnv('BASIC_AUTH_PASSWORD', 'pw');
    vi.stubEnv('OPUS_WEBHOOK_SECRET', 'hook-secret');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect((await dispatch({})).status).toBe(401);
      const ok = await dispatch({ 'X-Opus-Webhook-Secret': 'hook-secret' });
      expect(ok.status).toBe(503); // past auth; no Opus config in tests
      expect(ok.headers.get('WWW-Authenticate')).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('answers GET as a reachability check', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const res = await handle(new Request(BASE + '/api/opus/approval'));
    expect(res.status).toBe(200);
    expect((await res.json()).message).toContain('approval endpoint is reachable');
    expect(info.mock.calls.some(([m]) => String(m).includes('GET /api/opus/approval arrived'))).toBe(true);
  });
});
