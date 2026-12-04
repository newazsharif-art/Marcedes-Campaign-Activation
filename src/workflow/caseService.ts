/**
 * The case workflow (steps 1–6) behind the API contract, independent of storage.
 * Used by the browser mock (localStorage) and by the Vercel API (Redis).
 *
 * The Opus steps are simulated. Each pending step is stored on the case with a
 * due time and applied when the case is next read, so this works in serverless
 * functions (no timers between requests):
 *
 *   submit  → +1.2 s Validating → +2.4 s Waiting for owner input
 *                                 (or Cancelled if the link contains "not-shared")
 *   confirm → Creating PDF and ticket → +2.6 s Waiting for approval (Draft ticket)
 *   decide  → Approved (ticket Open, assigned to hub) or Cancelled (ticket Cancelled)
 *
 * Steps are applied with the step's due time as their timestamp, so two readers
 * applying the same step produce the same record.
 */
import { LIMITS, PATTERNS } from '../config/limits.js';
import type { BriefSubmission, CaseRecord, CaseSummary, Decision } from '../domain/case';
import type { CampaignPageRequest } from '../domain/content';
import { countFindings } from '../domain/findings.js';
import { toFormModel } from '../domain/formModel.js';
import { validateForm } from '../domain/validate.js';
import {
  CANNOT_OPEN_REASON,
  MARKET_TEAM,
  OPUS,
  jiraKeyFor,
  jiraUrl,
  pdfUrlFor,
  sampleContent,
  sampleFindings,
  seedCases,
} from './seed.js';

export type SimStep = 'startValidating' | 'finishValidating' | 'createTicket';

/** A case as stored: the API record plus the next simulated Opus step, if any. */
export interface StoredCase extends CaseRecord {
  pending?: { step: SimStep; dueAt: number } | null;
}

/** Storage the service needs. Implementations: memory/localStorage (browser mock), Redis (Vercel API). */
export interface CaseStore {
  get(id: string): Promise<StoredCase | null>;
  list(): Promise<StoredCase[]>;
  put(c: StoredCase): Promise<void>;
  /** Next case number, atomically. */
  nextNumber(): Promise<number>;
  /** Writes the seed data once; no-op if the store already has data. */
  seedIfEmpty(cases: StoredCase[], lastNumber: number): Promise<void>;
  /** Deletes everything. */
  clear(): Promise<void>;
}

export const STEP_MS: Record<SimStep, number> = { startValidating: 1200, finishValidating: 2400, createTicket: 2600 };
export const SEED_LAST_NUMBER = 1045;

/** Error with an HTTP status, matching the API contract (404, 409, 422). */
export class WorkflowError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const iso = (ms: number) => new Date(ms).toISOString();

function log(c: StoredCase, at: number, actor: string, text: string) {
  const stamp = iso(at);
  c.activity.push({ at: stamp, actor, text });
  c.updatedAt = stamp;
}

/** Applies every pending step that is due by `now`. Returns true if the case changed. */
export function advance(c: StoredCase, now: number): boolean {
  let changed = false;
  while (c.pending && c.pending.dueAt <= now) {
    const { step, dueAt } = c.pending;
    c.pending = null;
    changed = true;
    if (step === 'startValidating') {
      c.status = 'validating';
      log(c, dueAt, OPUS, 'Started extracting and validating the brief.');
      c.pending = { step: 'finishValidating', dueAt: dueAt + STEP_MS.finishValidating };
    } else if (step === 'finishValidating') {
      if (/not-shared/i.test(c.briefLink)) {
        c.status = 'cancelled';
        c.cancellation = { by: 'opus', reason: CANNOT_OPEN_REASON, at: iso(dueAt) };
        log(c, dueAt, OPUS, "Couldn't open the brief file. Cancelled the case.");
      } else {
        // Every new brief is "read" as the 140 Years sample, with the submitted campaign values.
        const content = sampleContent();
        content.campaign = {
          name: c.campaignName,
          market: c.market || content.campaign.market,
          locale: c.locale || content.campaign.locale,
          goLive: c.goLive || content.campaign.goLive,
        };
        c.content = content;
        c.findings = sampleFindings();
        c.status = 'waitingForOwnerInput';
        const { flagged, checks } = countFindings(c.findings);
        log(
          c,
          dueAt,
          OPUS,
          `Extracted ${content.sections.length} sections. Flagged ${flagged} fields and ${checks} to check. Waiting for the product owner to confirm.`,
        );
      }
    } else {
      const key = jiraKeyFor(Number(c.id.replace('CA-', '')));
      c.jira = { key, status: 'Draft', url: jiraUrl(key), assignee: null };
      c.pdfUrl = pdfUrlFor(c.id);
      c.status = 'waitingForApproval';
      log(c, dueAt, OPUS, `Created Draft ticket ${key} with the structured PDF attached. Waiting for approval.`);
    }
  }
  return changed;
}

/** Strips storage-only fields. */
export function toRecord({ pending: _pending, ...rest }: StoredCase): CaseRecord {
  return rest;
}

export function toSummary(c: StoredCase): CaseSummary {
  const { content: _content, findings: _findings, ...rest } = toRecord(c);
  return rest;
}

function validateSubmission(input: BriefSubmission) {
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  if (!PATTERNS.driveLink.test(s(input?.briefLink))) throw new WorkflowError('Paste a Google Drive link to the Word brief.', 422);
  if (!s(input.campaignName)) throw new WorkflowError('Enter the campaign name.', 422);
  if (!PATTERNS.email.test(s(input.ownerEmail))) throw new WorkflowError('Enter a valid product owner email address.', 422);
  if (!PATTERNS.email.test(s(input.hubEmail))) throw new WorkflowError('Enter a valid hub person email address.', 422);
  if (s(input.locale) && !PATTERNS.locale.test(s(input.locale))) throw new WorkflowError('Use language-country for the locale, for example en-MY.', 422);
  if (s(input.goLive) && !PATTERNS.date.test(s(input.goLive))) throw new WorkflowError('Use YYYY-MM-DD for the go-live date.', 422);
}

export function createCaseService(store: CaseStore, now: () => number = Date.now) {
  let seeded = false;
  async function ensureSeeded() {
    if (seeded) return;
    await store.seedIfEmpty(seedCases(now()), SEED_LAST_NUMBER);
    seeded = true;
  }

  async function load(id: string): Promise<StoredCase> {
    await ensureSeeded();
    const c = await store.get(id);
    if (!c) throw new WorkflowError(`Case ${id} not found.`, 404);
    if (advance(c, now())) await store.put(c);
    return c;
  }

  return {
    async listCases(): Promise<CaseSummary[]> {
      await ensureSeeded();
      const all = await store.list();
      const t = now();
      await Promise.all(all.filter((c) => advance(c, t)).map((c) => store.put(c)));
      return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(toSummary);
    },

    async getCase(id: string): Promise<CaseRecord> {
      return toRecord(await load(id));
    },

    async submitBrief(input: BriefSubmission): Promise<CaseRecord> {
      validateSubmission(input);
      await ensureSeeded();
      const num = await store.nextNumber();
      const t = now();
      const at = iso(t);
      const opt = (v?: string) => v?.trim() || undefined;
      const c: StoredCase = {
        id: `CA-${num}`,
        briefLink: input.briefLink.trim(),
        campaignName: input.campaignName.trim(),
        ownerEmail: input.ownerEmail.trim(),
        hubEmail: input.hubEmail.trim(),
        market: opt(input.market),
        locale: opt(input.locale),
        goLive: opt(input.goLive),
        status: 'submitted',
        createdAt: at,
        updatedAt: at,
        activity: [{ at, actor: MARKET_TEAM, text: 'Submitted the brief.' }],
        content: null,
        findings: {},
        jira: null,
        pdfUrl: null,
        approval: null,
        cancellation: null,
        pending: { step: 'startValidating', dueAt: t + STEP_MS.startValidating },
      };
      await store.put(c);
      return toRecord(c);
    },

    async confirmFields(id: string, content: CampaignPageRequest): Promise<CaseRecord> {
      const c = await load(id);
      if (c.status !== 'waitingForOwnerInput') throw new WorkflowError('This case is not waiting for the owner to confirm fields.', 409);
      let errorCount: number;
      try {
        errorCount = Object.keys(validateForm(toFormModel(content))).length;
      } catch {
        throw new WorkflowError('The confirmed content is not in the expected format.', 422);
      }
      if (errorCount) throw new WorkflowError(`${errorCount} fields still need a fix.`, 422);
      const t = now();
      c.content = structuredClone(content);
      c.status = 'creatingPdfAndTicket';
      log(c, t, c.ownerEmail, 'Confirmed the fields and submitted them.');
      c.pending = { step: 'createTicket', dueAt: t + STEP_MS.createTicket };
      await store.put(c);
      return toRecord(c);
    },

    async decide(id: string, decision: Decision): Promise<CaseRecord> {
      const c = await load(id);
      if (c.status !== 'waitingForApproval' || !c.jira) throw new WorkflowError('This case is not waiting for approval.', 409);
      const t = now();
      if (decision?.decision === 'approve') {
        c.status = 'approved';
        c.jira = { ...c.jira, status: 'Open', assignee: c.hubEmail };
        c.approval = { by: c.ownerEmail, at: iso(t) };
        log(c, t, c.ownerEmail, `Approved. ${c.jira.key} is Open and assigned to ${c.hubEmail}.`);
      } else if (decision?.decision === 'reject') {
        const reason = typeof decision.reason === 'string' ? decision.reason.trim() : '';
        if (reason.length < LIMITS.rejectReasonMin) throw new WorkflowError('Give a reason for rejecting.', 422);
        c.status = 'cancelled';
        c.jira = { ...c.jira, status: 'Cancelled' };
        c.cancellation = { by: 'owner', reason, at: iso(t) };
        log(c, t, c.ownerEmail, `Rejected. ${c.jira.key} was cancelled. Reason: “${reason}”`);
      } else {
        throw new WorkflowError('Decision must be "approve" or "reject".', 422);
      }
      await store.put(c);
      return toRecord(c);
    },

    /** Applies due steps on all cases. Returns true if any changed (the browser mock uses this to push updates). */
    async tick(): Promise<boolean> {
      await ensureSeeded();
      const all = await store.list();
      const t = now();
      const changed = all.filter((c) => advance(c, t));
      await Promise.all(changed.map((c) => store.put(c)));
      return changed.length > 0;
    },

    /** Restores the seed data. */
    async reset(): Promise<void> {
      await store.clear();
      seeded = false;
      await ensureSeeded();
    },
  };
}

export type CaseService = ReturnType<typeof createCaseService>;
