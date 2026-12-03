import { LIMITS } from '../../config/limits';
import type { BriefSubmission, CaseRecord, CaseSummary, Decision } from '../../domain/case';
import type { CampaignPageRequest } from '../../domain/content';
import { countFindings } from '../../domain/findings';
import { toFormModel } from '../../domain/formModel';
import { validateForm } from '../../domain/validate';
import { ApiError, type CaseApi } from '../CaseApi';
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
} from './seed';

/**
 * In-browser mock of the API. Persists to localStorage so a reload keeps the
 * demo state, and simulates the Opus steps with timers:
 *
 *   submit  → (1.2 s) Validating → (2.4 s) Waiting for owner input
 *                                 or Cancelled if the link contains "not-shared"
 *   confirm → Creating PDF and ticket → (2.6 s) Waiting for approval (Draft ticket)
 *   decide  → Approved (ticket Open, assigned to hub) or Cancelled (ticket Cancelled)
 */

const STORAGE_KEY = 'campaign-activation-demo:v1';
const LATENCY_MS = 150;
const STEP_MS = { startValidating: 1200, finishValidating: 2400, createTicket: 2600 };

type SimStep = 'startValidating' | 'finishValidating' | 'createTicket';
interface Stored {
  nextNumber: number;
  cases: CaseRecord[];
  /** Pending simulated Opus steps by case ID. */
  sims: Record<string, { step: SimStep; dueAt: number }>;
}

export interface MockApi extends CaseApi {
  /** Restores the seed data. */
  reset(): void;
}

export function createMockApi(storage: Storage | null = typeof localStorage === 'undefined' ? null : localStorage): MockApi {
  let db: Stored = load();
  const listeners = new Set<() => void>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function fresh(): Stored {
    return { nextNumber: 1046, cases: seedCases(), sims: {} };
  }

  function load(): Stored {
    if (!storage) return fresh();
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Stored;
    } catch {
      // fall through to seed data
    }
    return fresh();
  }

  function save() {
    storage?.setItem(STORAGE_KEY, JSON.stringify(db));
    listeners.forEach((l) => l());
  }

  const delay = <T>(value: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), LATENCY_MS));
  const nowIso = () => new Date().toISOString();

  function find(id: string): CaseRecord {
    const c = db.cases.find((x) => x.id === id);
    if (!c) throw new ApiError(`Case ${id} not found.`, 404);
    return c;
  }

  function log(c: CaseRecord, actor: string, text: string) {
    const at = nowIso();
    c.activity.push({ at, actor, text });
    c.updatedAt = at;
  }

  function schedule(id: string, step: SimStep, ms: number) {
    db.sims[id] = { step, dueAt: Date.now() + ms };
    arm(id);
  }

  function arm(id: string) {
    const sim = db.sims[id];
    if (!sim) return;
    clearTimeout(timers.get(id));
    timers.set(
      id,
      setTimeout(() => runStep(id), Math.max(300, sim.dueAt - Date.now())),
    );
  }

  function runStep(id: string) {
    const sim = db.sims[id];
    timers.delete(id);
    if (!sim) return;
    delete db.sims[id];
    const c = db.cases.find((x) => x.id === id);
    if (!c) return;

    if (sim.step === 'startValidating') {
      c.status = 'validating';
      log(c, OPUS, 'Started extracting and validating the brief.');
      schedule(id, 'finishValidating', STEP_MS.finishValidating);
    } else if (sim.step === 'finishValidating') {
      if (/not-shared/i.test(c.briefLink)) {
        c.status = 'cancelled';
        c.cancellation = { by: 'opus', reason: CANNOT_OPEN_REASON, at: nowIso() };
        log(c, OPUS, "Couldn't open the brief file. Cancelled the case.");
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
          OPUS,
          `Extracted ${content.sections.length} sections. Flagged ${flagged} fields and ${checks} to check. Waiting for the product owner to confirm.`,
        );
      }
    } else if (sim.step === 'createTicket') {
      const key = jiraKeyFor(Number(c.id.replace('CA-', '')));
      c.jira = { key, status: 'Draft', url: jiraUrl(key), assignee: null };
      c.pdfUrl = pdfUrlFor(c.id);
      c.status = 'waitingForApproval';
      log(c, OPUS, `Created Draft ticket ${key} with the structured PDF attached. Waiting for approval.`);
    }
    save();
  }

  // Resume simulated steps that were pending before a reload.
  Object.keys(db.sims).forEach(arm);

  const summary = ({ content: _content, findings: _findings, ...rest }: CaseRecord): CaseSummary => rest;

  return {
    async listCases() {
      return delay(db.cases.map(summary));
    },

    async getCase(id) {
      return delay(find(id));
    },

    async submitBrief(input: BriefSubmission) {
      const num = db.nextNumber++;
      const at = nowIso();
      const c: CaseRecord = {
        id: `CA-${num}`,
        briefLink: input.briefLink.trim(),
        campaignName: input.campaignName.trim(),
        ownerEmail: input.ownerEmail.trim(),
        hubEmail: input.hubEmail.trim(),
        market: input.market?.trim() || undefined,
        locale: input.locale?.trim() || undefined,
        goLive: input.goLive || undefined,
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
      };
      db.cases.push(c);
      schedule(c.id, 'startValidating', STEP_MS.startValidating);
      save();
      return delay(c);
    },

    async confirmFields(id, content: CampaignPageRequest) {
      const c = find(id);
      if (c.status !== 'waitingForOwnerInput') throw new ApiError('This case is not waiting for the owner to confirm fields.', 409);
      const errors = validateForm(toFormModel(content));
      if (Object.keys(errors).length) throw new ApiError(`${Object.keys(errors).length} fields still need a fix.`, 422);
      c.content = structuredClone(content);
      c.status = 'creatingPdfAndTicket';
      log(c, c.ownerEmail, 'Confirmed the fields and submitted them.');
      schedule(id, 'createTicket', STEP_MS.createTicket);
      save();
      return delay(c);
    },

    async decide(id, decision: Decision) {
      const c = find(id);
      if (c.status !== 'waitingForApproval' || !c.jira) throw new ApiError('This case is not waiting for approval.', 409);
      const at = nowIso();
      if (decision.decision === 'approve') {
        c.status = 'approved';
        c.jira = { ...c.jira, status: 'Open', assignee: c.hubEmail };
        c.approval = { by: c.ownerEmail, at };
        log(c, c.ownerEmail, `Approved. ${c.jira.key} is Open and assigned to ${c.hubEmail}.`);
      } else {
        const reason = decision.reason.trim();
        if (reason.length < LIMITS.rejectReasonMin) throw new ApiError('Give a reason for rejecting.', 422);
        c.status = 'cancelled';
        c.jira = { ...c.jira, status: 'Cancelled' };
        c.cancellation = { by: 'owner', reason, at };
        log(c, c.ownerEmail, `Rejected. ${c.jira.key} was cancelled. Reason: “${reason}”`);
      }
      save();
      return delay(c);
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    reset() {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      db = fresh();
      save();
    },
  };
}
