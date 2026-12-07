import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toContent, toFormModel } from '../../domain/formModel';
import { createMockApi } from './mockApi';
import { cleanContent } from '../../workflow/seed';

const submission = {
  briefLink: 'https://drive.google.com/file/d/abc/view',
  campaignName: 'Test Campaign',
  ownerJiraAccountId: 'po@example.com',
  hubJiraAccountId: 'hub@example.com',
  locale: 'en-MY',
};

describe('mock API', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function settle(ms: number) {
    await vi.advanceTimersByTimeAsync(ms);
  }

  it('seeds a case in every status', async () => {
    const api = createMockApi(null);
    const p = api.listCases();
    await settle(200);
    const statuses = new Set((await p).map((c) => c.status));
    expect([...statuses].sort()).toEqual(['approved', 'cancelled', 'waitingForAiValidation', 'waitingForApproval', 'waitingForOwnerInput']);
  });

  it('runs a case through steps 1–6 (approve)', async () => {
    const api = createMockApi(null);
    const sub = api.submitBrief(submission);
    await settle(200);
    const created = await sub;
    expect(created.status).toBe('waitingForAiValidation');
    expect(created.opusCaseId).toBeNull();

    await settle(4000);
    let c = await (async () => {
      const g = api.getCase(created.id);
      await settle(200);
      return g;
    })();
    expect(c.status).toBe('waitingForOwnerInput');
    expect(c.content?.campaign.name).toBe('Test Campaign');
    expect(Object.keys(c.findings)).toHaveLength(12);

    // Confirming the unfixed sample is refused.
    const bad = api.confirmFields(c.id, c.content!);
    const badCheck = expect(bad).rejects.toMatchObject({ status: 422 });
    await settle(200);
    await badCheck;

    const good = cleanContent('Test Campaign', 'Malaysia', 'en-MY', '2026-12-24', 'test');
    const conf = api.confirmFields(c.id, toContent(toFormModel(good)));
    await settle(200);
    expect((await conf).status).toBe('creatingPdfAndTicket');

    await settle(3000);
    const g = api.getCase(c.id);
    await settle(200);
    c = await g;
    expect(c.status).toBe('waitingForApproval');
    expect(c.jira).toMatchObject({ status: 'Draft', assignee: null });

    const d = api.decide(c.id, { decision: 'approve' });
    await settle(200);
    c = await d;
    expect(c.status).toBe('approved');
    expect(c.jira).toMatchObject({ status: 'Open', assignee: 'hub@example.com' });
  });

  it('cancels when Opus cannot open the brief', async () => {
    const api = createMockApi(null);
    const sub = api.submitBrief({ ...submission, briefLink: 'https://drive.google.com/file/d/not-shared/view' });
    await settle(200);
    const created = await sub;
    await settle(4000);
    const g = api.getCase(created.id);
    await settle(200);
    const c = await g;
    expect(c.status).toBe('cancelled');
    expect(c.cancellation?.by).toBe('opus');
    expect(c.jira).toBeNull();
  });

  it('rejects with a reason and cancels the ticket', async () => {
    const api = createMockApi(null);
    const d = api.decide('CA-1043', { decision: 'reject', reason: 'Wrong CTA link.' });
    await settle(200);
    const c = await d;
    expect(c.status).toBe('cancelled');
    expect(c.cancellation).toMatchObject({ by: 'owner', reason: 'Wrong CTA link.' });
    expect(c.jira?.status).toBe('Cancelled');
  });
});
