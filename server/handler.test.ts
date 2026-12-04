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
      ownerEmail: 'po@example.com',
      hubEmail: 'hub@example.com',
    });
    expect(created.status).toBe(201);
    expect(created.body.id).toBe('CA-1046');
    expect(created.body.pending).toBeUndefined(); // storage-only field is not exposed

    clock += 1500;
    expect((await call('GET', '/api/cases/CA-1046')).body.status).toBe('validating');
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
