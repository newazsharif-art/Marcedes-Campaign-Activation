/**
 * The case workflow (steps 1–6) behind the API contract, independent of storage.
 * Used by the browser mock (localStorage) and by the Vercel API (Redis).
 *
 * With an OpusClient (spec 01), submit starts a real Opus case (Initiate +
 * Execute, sending our case ID) and the case waits in Waiting for AI
 * validation until the Opus Off-Platform Task posts the validated brief
 * (spec 02, receiveOwnerInputTask). Confirming then calls the task's callback
 * and the case waits in Creating PDF and ticket until the approval task posts
 * the Draft Jira ticket (spec 03, receiveApprovalTask). Deciding then calls that
 * task's callback and the case becomes Live (approved) or Cancelled.
 * Without a client, the Opus steps are simulated. Each pending
 * step is stored on the case with a due time and applied when the case is next
 * read, so this works in serverless functions (no timers between requests):
 *
 *   submit  → Waiting for AI validation → +3.6 s Waiting for owner input
 *             (or Cancelled if the link contains "not-shared")
 *   confirm → Creating PDF and ticket → +2.6 s Waiting for approval (Draft ticket)
 *   decide  → Approved (ticket Open, assigned to hub) or Cancelled (ticket Cancelled)
 *
 * Steps are applied with the step's due time as their timestamp, so two readers
 * applying the same step produce the same record.
 */
import { LIMITS, OPUS_APPROVAL_DEADLINE_MS, OPUS_OWNER_INPUT_DEADLINE_MS, PATTERNS } from '../config/limits.js';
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
import { WorkflowError } from './errors.js';
import type { OpusClient, OpusTaskSettings } from './opusClient';
import { parseApprovalDispatch } from './opusApproval.js';
import { parseOwnerInputDispatch } from './opusOwnerInput.js';
import { APPROVAL_TASK, OWNER_INPUT_TASK } from './opusWorkflow.js';

export { WorkflowError };

export type SimStep = 'finishValidating' | 'createTicket';

/** Off-Platform Task details from an Opus dispatch (specs 02 and 03). Storage-only: never sent to the browser. */
export interface OpusTask {
  executionId: string;
  callbackUrl: string;
  callbackTokenHeader: string;
  /** Single-use secret. Null once the callback has succeeded. */
  callbackToken: string | null;
  outputNames: string[];
  receivedAt: string;
  /** receivedAt + 24 h: the Opus task deadline. */
  deadlineAt: string;
  callbackSentAt: string | null;
}

/** A case as stored: the API record plus storage-only fields. */
export interface StoredCase extends CaseRecord {
  /** The next simulated Opus step, if any. */
  pending?: { step: SimStep; dueAt: number } | null;
  /** The owner input task (spec 02). */
  opusTask?: OpusTask | null;
  /** The approval task (spec 03). */
  approvalTask?: OpusTask | null;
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
  /** The case started as this Opus case, if any. */
  findByOpusCaseId(opusCaseId: string): Promise<StoredCase | null>;
  /** Takes a short-lived lock on a case. False if it is already held. */
  lock(id: string, ttlMs: number): Promise<boolean>;
  unlock(id: string): Promise<void>;
  /** Deletes everything. */
  clear(): Promise<void>;
}

export const STEP_MS: Record<SimStep, number> = { finishValidating: 3600, createTicket: 2600 };

export const OPUS_START_FAILED = "Couldn't start the Opus workflow. Try again in a few minutes.";
export const OPUS_CALLBACK_FAILED = "Couldn't send the confirmed fields to Opus. Try again in a few minutes.";
export const OPUS_CLOSED = 'Opus no longer accepts input for this case. Submit the brief again to start a new case.';
export const OPUS_DEADLINE_PASSED = 'The 24-hour window for this case has passed. Submit the brief again to start a new case.';
export const OPUS_DECISION_FAILED = "Couldn't send your decision to Opus. Try again in a few minutes.";
export const OPUS_DECISION_CLOSED = 'Opus no longer accepts a decision for this case. Check the case in Opus.';
export const OPUS_DECISION_DEADLINE_PASSED = 'The 24-hour window for this decision has passed. Submit the brief again to start a new case.';
const CALLBACK_LOCK_MS = 30_000;
export const SEED_LAST_NUMBER = 1045;

type CheckedDecision = { decision: 'approve' } | { decision: 'reject'; reason: string };

/** Checks the decision body before anything else happens (no Opus call for a bad body). */
function checkDecision(decision: Decision): CheckedDecision {
  if (decision?.decision === 'approve') return { decision: 'approve' };
  if (decision?.decision === 'reject') {
    const reason = typeof decision.reason === 'string' ? decision.reason.trim() : '';
    if (reason.length < LIMITS.rejectReasonMin) throw new WorkflowError('Give a reason for rejecting.', 422);
    return { decision: 'reject', reason };
  }
  throw new WorkflowError('Decision must be "approve" or "reject".', 422);
}

const iso = (ms: number) => new Date(ms).toISOString();

function log(c: StoredCase, at: number, actor: string, text: string) {
  const stamp = iso(at);
  c.activity.push({ at: stamp, actor, text });
  c.updatedAt = stamp;
}

/** A stored case as it may look when saved before spec 01. */
type LegacyCase = Omit<StoredCase, 'status' | 'pending' | 'opusCaseId' | 'opusExecutionId' | 'ownerInputDeadline' | 'approvalDeadline' | 'ownerInputSkipped'> & {
  ownerEmail?: string;
  hubEmail?: string;
  status: string;
  pending?: { step: string; dueAt: number } | null;
  opusCaseId?: string | null;
  opusExecutionId?: string | null;
  ownerInputDeadline?: string | null;
  approvalDeadline?: string | null;
  ownerInputSkipped?: boolean;
};

/**
 * Brings a record saved before spec 01 up to date: `ownerEmail` / `hubEmail`
 * become the Jira account ID fields, `submitted` / `validating` become
 * `waitingForAiValidation`, and `opusCaseId` defaults to null. Returns true if
 * the record changed.
 */
export function upgrade(record: StoredCase): boolean {
  const c = record as unknown as LegacyCase;
  let changed = false;
  if (c.ownerEmail !== undefined) {
    c.ownerJiraAccountId ??= c.ownerEmail;
    delete c.ownerEmail;
    changed = true;
  }
  if (c.hubEmail !== undefined) {
    c.hubJiraAccountId ??= c.hubEmail;
    delete c.hubEmail;
    changed = true;
  }
  if (c.status === 'submitted' || c.status === 'validating') {
    c.status = 'waitingForAiValidation';
    changed = true;
  }
  if (c.pending?.step === 'startValidating') {
    c.pending = { step: 'finishValidating', dueAt: c.pending.dueAt + 2400 };
    changed = true;
  }
  if (c.opusCaseId === undefined) {
    c.opusCaseId = null;
    changed = true;
  }
  if (c.opusExecutionId === undefined) {
    c.opusExecutionId = null;
    changed = true;
  }
  if (c.ownerInputDeadline === undefined) {
    c.ownerInputDeadline = null;
    changed = true;
  }
  if (c.approvalDeadline === undefined) {
    c.approvalDeadline = null;
    changed = true;
  }
  if (c.ownerInputSkipped === undefined) {
    c.ownerInputSkipped = false;
    changed = true;
  }
  return changed;
}

/** Applies every pending step that is due by `now`. Returns true if the case changed. */
export function advance(c: StoredCase, now: number): boolean {
  let changed = upgrade(c);
  while (c.pending && c.pending.dueAt <= now) {
    const { step, dueAt } = c.pending;
    c.pending = null;
    changed = true;
    if (step === 'finishValidating') {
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
export function toRecord({ pending: _pending, opusTask: _opusTask, approvalTask: _approvalTask, ...rest }: StoredCase): CaseRecord {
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
  if (!s(input.ownerJiraAccountId)) throw new WorkflowError('Enter the product owner Jira account ID.', 422);
  if (!s(input.hubJiraAccountId)) throw new WorkflowError('Enter the hub person Jira account ID.', 422);
  if (s(input.locale) && !PATTERNS.locale.test(s(input.locale))) throw new WorkflowError('Use language-country for the locale, for example en-MY.', 422);
  if (s(input.goLive) && !PATTERNS.date.test(s(input.goLive))) throw new WorkflowError('Use YYYY-MM-DD for the go-live date.', 422);
}

/**
 * Starts the Opus case: Initiate, then Execute. If Execute fails, cancels the
 * initiated case. Any failure becomes a 502 with OPUS_START_FAILED. No retries,
 * so a failed submit never leaves two running Opus cases.
 */
async function startOpusCase(opus: OpusClient, id: string, input: BriefSubmission): Promise<string> {
  let caseId: string;
  try {
    ({ caseId } = await opus.initiateCase({
      title: `${id} · ${input.campaignName.trim()}`,
      description: 'Campaign page brief submitted from Campaign Activation.',
    }));
  } catch (err) {
    console.error(`[opus] Initiate Case failed for ${id}: ${(err as Error).message}`);
    throw new WorkflowError(OPUS_START_FAILED, 502);
  }
  try {
    await opus.executeCase(caseId, {
      caseId: id,
      briefLink: input.briefLink.trim(),
      ownerJiraAccountId: input.ownerJiraAccountId.trim(),
      hubJiraAccountId: input.hubJiraAccountId.trim(),
    });
  } catch (err) {
    console.error(`[opus] Execute Case failed for ${id} (Opus case ${caseId}): ${(err as Error).message}`);
    try {
      await opus.cancelCase(caseId);
    } catch (cancelErr) {
      console.error(`[opus] Cancel Case failed; Opus case ${caseId} is orphaned: ${(cancelErr as Error).message}`);
    }
    throw new WorkflowError(OPUS_START_FAILED, 502);
  }
  return caseId;
}

/**
 * `opus`: the Opus client, or null to simulate the Opus steps.
 * `opusTask`: what an Off-Platform Task dispatch is checked against (spec 02); null when Opus is not configured.
 */
export function createCaseService(
  store: CaseStore,
  now: () => number = Date.now,
  opus: OpusClient | null = null,
  opusTask: OpusTaskSettings | null = null,
) {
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

  /**
   * Calls a task's callback under the case lock, sending only declared outputs.
   * Maps a refusal to `closed` (409) and any other failure to `failed` (502).
   * On success, calls `save` with the time, still under the lock.
   */
  async function sendTaskCallback(
    c: StoredCase,
    task: OpusTask,
    values: Record<string, unknown>,
    messages: { busy: string; failed: string; closed: string },
    save: (t: number) => Promise<void>,
  ): Promise<void> {
    if (!opus) throw new WorkflowError(messages.failed, 502);
    if (!(await store.lock(c.id, CALLBACK_LOCK_MS))) throw new WorkflowError(messages.busy, 409);
    try {
      const output_data: Record<string, unknown> = {};
      for (const [name, value] of Object.entries(values)) {
        if (task.outputNames.length === 0 || task.outputNames.includes(name)) output_data[name] = value;
        else console.warn(`[opus] ${c.id}: output ${name} is not declared by the task; not sent.`);
      }
      const result = await opus.sendCallback(
        { url: task.callbackUrl, tokenHeader: task.callbackTokenHeader, token: task.callbackToken! },
        { status: 'success', output_data },
      );
      if (!result.ok) {
        console.error(`[opus] Callback failed for ${c.id} (execution ${task.executionId}): ${result.reason}`);
        if (result.status === 401 || result.status === 404) throw new WorkflowError(messages.closed, 409);
        throw new WorkflowError(messages.failed, 502);
      }
      await save(now());
    } finally {
      await store.unlock(c.id);
    }
  }

  /** Spec 02, section 7: call the owner input task callback, then save. Nothing is saved if Opus refuses. */
  async function confirmWithOpus(c: StoredCase, content: CampaignPageRequest): Promise<CaseRecord> {
    const task = c.opusTask!;
    if (now() > Date.parse(task.deadlineAt)) throw new WorkflowError(OPUS_DEADLINE_PASSED, 409);
    const { outputs } = OWNER_INPUT_TASK;
    await sendTaskCallback(
      c,
      task,
      {
        [outputs.verifiedBrief]: JSON.stringify(content),
        [outputs.reviewStatus]: true,
        [outputs.assigneeAccountId]: c.ownerJiraAccountId,
      },
      { busy: 'This case is already being submitted.', failed: OPUS_CALLBACK_FAILED, closed: OPUS_CLOSED },
      async (t) => {
        c.content = structuredClone(content);
        c.status = 'creatingPdfAndTicket';
        c.pending = null;
        c.opusTask = { ...task, callbackToken: null, callbackSentAt: iso(t) };
        log(c, t, c.ownerJiraAccountId, 'Confirmed the fields and submitted them.');
        log(c, t, OPUS, 'Received the confirmed fields. Creating the structured PDF and the Draft ticket.');
        await store.put(c);
      },
    );
    return toRecord(c);
  }

  /** Approve or reject: the same change for simulated and Opus cases. */
  function applyDecision(c: StoredCase, decision: CheckedDecision, t: number) {
    const jira = c.jira!;
    if (decision.decision === 'approve') {
      c.status = 'approved';
      c.jira = { ...jira, status: 'Open', assignee: c.hubJiraAccountId };
      c.approval = { by: c.ownerJiraAccountId, at: iso(t) };
    } else {
      c.status = 'cancelled';
      c.jira = { ...jira, status: 'Cancelled' };
      c.cancellation = { by: 'owner', reason: decision.reason, at: iso(t) };
    }
  }

  /** Spec 03, section 7: call the approval task callback with the decision, then save. */
  async function decideWithOpus(c: StoredCase, decision: CheckedDecision): Promise<CaseRecord> {
    const task = c.approvalTask!;
    if (now() > Date.parse(task.deadlineAt)) throw new WorkflowError(OPUS_DECISION_DEADLINE_PASSED, 409);
    const approve = decision.decision === 'approve';
    await sendTaskCallback(
      c,
      task,
      { [APPROVAL_TASK.outputs.approved]: approve },
      { busy: 'This case is already being decided.', failed: OPUS_DECISION_FAILED, closed: OPUS_DECISION_CLOSED },
      async (t) => {
        applyDecision(c, decision, t);
        c.pending = null;
        c.approvalTask = { ...task, callbackToken: null, callbackSentAt: iso(t) };
        const key = c.jira!.key;
        if (approve) {
          log(c, t, c.ownerJiraAccountId, 'Approved.');
          log(c, t, OPUS, `Received the approval. Opening ${key} and assigning it to ${c.hubJiraAccountId}.`);
        } else {
          log(c, t, c.ownerJiraAccountId, `Rejected. Reason: “${c.cancellation!.reason}”`);
          log(c, t, OPUS, `Received the rejection. Cancelling ${key}.`);
        }
        await store.put(c);
      },
    );
    return toRecord(c);
  }

  return {
    /**
     * Spec 02, section 6: the Opus Off-Platform Task posts the validated brief.
     * Moves the case to Waiting for owner input. A repeat of the same dispatch changes nothing.
     */
    async receiveOwnerInputTask(body: unknown): Promise<{ caseId: string; changed: boolean }> {
      if (!opus || !opusTask) throw new WorkflowError('Opus is not configured.', 503);
      const d = parseOwnerInputDispatch(body, opusTask);
      for (const key of d.droppedFindings) console.warn(`[opus] ${d.caseId}: dropped malformed finding ${key}.`);
      await ensureSeeded();
      const c = await store.get(d.caseId);
      if (!c) throw new WorkflowError(`No case ${d.caseId}.`, 404);
      advance(c, now());
      if (!c.opusCaseId) throw new WorkflowError(`${d.caseId} is not an Opus case.`, 409);
      if (c.status !== 'waitingForAiValidation') {
        if (c.opusTask?.executionId === d.executionId) return { caseId: c.id, changed: false };
        throw new WorkflowError('This case is not waiting for AI validation.', 409);
      }
      const t = now();
      const at = iso(t);
      const deadlineAt = iso(t + OPUS_OWNER_INPUT_DEADLINE_MS);
      c.content = d.content;
      c.findings = d.findings;
      const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
      c.market = text(d.content.campaign.market) || c.market;
      c.locale = text(d.content.campaign.locale) || c.locale;
      c.goLive = text(d.content.campaign.goLive) || c.goLive;
      c.status = 'waitingForOwnerInput';
      c.pending = null;
      c.opusExecutionId = d.executionId;
      c.ownerInputDeadline = deadlineAt;
      c.opusTask = {
        executionId: d.executionId,
        callbackUrl: d.callbackUrl,
        callbackTokenHeader: d.callbackTokenHeader,
        callbackToken: d.callbackToken,
        outputNames: d.outputNames,
        receivedAt: at,
        deadlineAt,
        callbackSentAt: null,
      };
      const { flagged, checks } = countFindings(c.findings);
      log(
        c,
        t,
        OPUS,
        `Extracted ${d.content.sections.length} sections. Flagged ${flagged} fields and ${checks} to check. Waiting for the product owner to confirm.`,
      );
      await store.put(c);
      return { caseId: c.id, changed: true };
    },

    /**
     * Spec 03, section 6: the Opus approval task posts the Draft Jira ticket.
     * Moves the case to Waiting for approval. A repeat of the same dispatch changes nothing.
     * Section 16: for a clean brief Opus skips owner input, so the case may still be
     * waiting for AI validation (with no owner input task); that is accepted too.
     */
    async receiveApprovalTask(body: unknown): Promise<{ caseId: string; changed: boolean; ownerInputSkipped?: boolean }> {
      if (!opus || !opusTask) throw new WorkflowError('Opus is not configured.', 503);
      const d = parseApprovalDispatch(body, opusTask);
      await ensureSeeded();
      const c = await store.get(d.caseId);
      if (!c) throw new WorkflowError(`No case ${d.caseId}.`, 404);
      advance(c, now());
      if (!c.opusCaseId) throw new WorkflowError(`${d.caseId} is not an Opus case.`, 409);
      const skipped = c.status === 'waitingForAiValidation' && !c.opusTask;
      if (c.status !== 'creatingPdfAndTicket' && !skipped) {
        const after = c.status === 'waitingForApproval' || c.status === 'approved' || c.status === 'cancelled';
        if (after && c.approvalTask?.executionId === d.executionId) return { caseId: c.id, changed: false };
        throw new WorkflowError('This case is not creating the PDF and ticket.', 409);
      }
      const t = now();
      const at = iso(t);
      const deadlineAt = iso(t + OPUS_APPROVAL_DEADLINE_MS);
      c.jira = { key: d.jiraKey, status: 'Draft', url: d.jiraUrl, assignee: null };
      c.status = 'waitingForApproval';
      if (skipped) {
        c.ownerInputSkipped = true;
        c.opusExecutionId = d.executionId;
        log(c, t, OPUS, 'Found no issues in the brief. Skipped the owner check.');
      }
      c.pending = null;
      c.approvalDeadline = deadlineAt;
      c.approvalTask = {
        executionId: d.executionId,
        callbackUrl: d.callbackUrl,
        callbackTokenHeader: d.callbackTokenHeader,
        callbackToken: d.callbackToken,
        outputNames: d.outputNames,
        receivedAt: at,
        deadlineAt,
        callbackSentAt: null,
      };
      log(c, t, OPUS, `Created Draft ticket ${d.jiraKey}. Waiting for approval.`);
      await store.put(c);
      return { caseId: c.id, changed: true, ownerInputSkipped: skipped };
    },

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
      const id = `CA-${num}`;
      const opusCaseId = opus ? await startOpusCase(opus, id, input) : null;
      const t = now();
      const at = iso(t);
      const opt = (v?: string) => v?.trim() || undefined;
      const c: StoredCase = {
        id,
        briefLink: input.briefLink.trim(),
        campaignName: input.campaignName.trim(),
        ownerJiraAccountId: input.ownerJiraAccountId.trim(),
        hubJiraAccountId: input.hubJiraAccountId.trim(),
        market: opt(input.market),
        locale: opt(input.locale),
        goLive: opt(input.goLive),
        status: 'waitingForAiValidation',
        opusCaseId,
        opusExecutionId: null,
        ownerInputDeadline: null,
        approvalDeadline: null,
        ownerInputSkipped: false,
        createdAt: at,
        updatedAt: at,
        activity: [
          { at, actor: MARKET_TEAM, text: 'Submitted the brief.' },
          {
            at,
            actor: OPUS,
            text: opusCaseId ? `Started Opus case ${opusCaseId}. Waiting for AI validation.` : 'Started extracting and validating the brief.',
          },
        ],
        content: null,
        findings: {},
        jira: null,
        pdfUrl: null,
        approval: null,
        cancellation: null,
        pending: opusCaseId ? null : { step: 'finishValidating', dueAt: t + STEP_MS.finishValidating },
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
      if (c.opusTask?.callbackToken) return confirmWithOpus(c, content);
      const t = now();
      c.content = structuredClone(content);
      c.status = 'creatingPdfAndTicket';
      log(c, t, c.ownerJiraAccountId, 'Confirmed the fields and submitted them.');
      c.pending = { step: 'createTicket', dueAt: t + STEP_MS.createTicket };
      await store.put(c);
      return toRecord(c);
    },

    async decide(id: string, decision: Decision): Promise<CaseRecord> {
      const c = await load(id);
      if (c.status !== 'waitingForApproval' || !c.jira) throw new WorkflowError('This case is not waiting for approval.', 409);
      const checked = checkDecision(decision);
      if (c.approvalTask?.callbackToken) return decideWithOpus(c, checked);
      const t = now();
      applyDecision(c, checked, t);
      if (checked.decision === 'approve') {
        log(c, t, c.ownerJiraAccountId, `Approved. ${c.jira.key} is Open and assigned to ${c.hubJiraAccountId}.`);
      } else {
        log(c, t, c.ownerJiraAccountId, `Rejected. ${c.jira.key} was cancelled. Reason: “${checked.reason}”`);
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
