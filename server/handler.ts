import { createCaseService, WorkflowError, type CaseService } from '../src/workflow/caseService.js';
import { createMemoryStore } from '../src/workflow/memoryStore.js';
import { checkBasicAuth, checkOpusWebhookSecret, OPUS_WEBHOOK_HEADER, safeEqual } from './auth.js';
import { getOpusConfig, getOpusWebhookSecret } from './opus/config.js';
import { createHttpOpusClient } from './opus/httpOpusClient.js';
import { createRedisStore } from './redisStore.js';

/**
 * HTTP layer for the API contract (docs/API-CONTRACT.md), shared by the
 * functions under api/. Routes:
 *
 *   GET  /api/cases                 POST /api/cases
 *   GET  /api/cases/{id}
 *   POST /api/cases/{id}/confirm    POST /api/cases/{id}/decision
 *   POST /api/reset                 (demo only: restores the seed data)
 *   POST /api/opus/owner-input      Opus Off-Platform Task dispatch, owner input (spec 02)
 *   POST /api/opus/approval         Opus Off-Platform Task dispatch, approval (spec 03)
 *                                   Both skip basic auth and are checked with the
 *                                   X-Opus-Webhook-Secret header instead.
 *   GET  on either Opus route       reachability check: 200, no data; every call is logged
 */
export const OPUS_OWNER_INPUT_PATH = '/api/opus/owner-input';
export const OPUS_APPROVAL_PATH = '/api/opus/approval';

/** The Opus dispatch routes and the service method each one calls. */
const DISPATCH_ROUTES: Record<
  string,
  { task: string; receive: (svc: CaseService, body: unknown) => Promise<{ caseId: string; changed: boolean; ownerInputSkipped?: boolean }> }
> = {
  [OPUS_OWNER_INPUT_PATH]: { task: 'Owner input', receive: (svc, body) => svc.receiveOwnerInputTask(body) },
  [OPUS_APPROVAL_PATH]: { task: 'Approval', receive: (svc, body) => svc.receiveApprovalTask(body) },
};
const MAX_DISPATCH_BYTES = 1024 * 1024;

let service: CaseService | null = null;
/**
 * Redis, except `CASE_STORE=memory` (local `npm run dev:api` without Redis; data is lost on restart).
 * Real Opus when OPUS_API_KEY and OPUS_WORKFLOW_ID are set, otherwise simulated Opus steps.
 */
function getService(): CaseService {
  if (service) return service;
  const store = process.env.CASE_STORE === 'memory' ? createMemoryStore() : createRedisStore();
  const opusConfig = getOpusConfig();
  console.info(opusConfig ? `[opus] Real Opus, workflow ${opusConfig.workflowId}.` : '[opus] OPUS_API_KEY / OPUS_WORKFLOW_ID not set: simulating Opus.');
  service = createCaseService(
    store,
    Date.now,
    opusConfig ? createHttpOpusClient(opusConfig) : null,
    opusConfig ? { workflowId: opusConfig.workflowId, callbackHost: new URL(opusConfig.baseUrl).hostname } : null,
  );
  return service;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

async function readBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new WorkflowError('The request body must be JSON.', 400);
  }
}

/** Finds the case ID in /api/cases/{id}[/action]; falls back to the `id` query parameter Vercel adds for [id] routes. */
function caseIdOf(url: URL): string | null {
  const m = /^\/api\/cases\/([^/]+)/.exec(url.pathname);
  const fromPath = m ? decodeURIComponent(m[1]) : null;
  if (fromPath && !fromPath.startsWith('[')) return fromPath;
  return url.searchParams.get('id');
}

/**
 * One log line per call to the dispatch route, before any check, so a refused
 * call (wrong secret, wrong method) still shows in the logs. Never logs header
 * values or the body: only whether the secret header is present and matches.
 */
function logDispatchArrival(request: Request, url: URL, path: string) {
  const secret = getOpusWebhookSecret();
  const given = request.headers.get(OPUS_WEBHOOK_HEADER);
  const secretState = given === null ? 'missing' : secret && safeEqual(given, secret) ? 'ok' : 'wrong';
  const query = [...url.searchParams.keys()].join(',') || '-';
  console.info(
    `[opus] ${request.method} ${path} arrived: secret header ${secretState}, ` +
      `content-type ${request.headers.get('content-type') ?? '-'}, user-agent ${request.headers.get('user-agent') ?? '-'}, query keys ${query}`,
  );
}

/** Specs 02 and 03: an Opus Off-Platform Task dispatch. Answers Opus only with { received, caseId }. */
async function handleDispatch(request: Request, path: string): Promise<Response> {
  const url = new URL(request.url);
  const route = DISPATCH_ROUTES[path];
  logDispatchArrival(request, url, path);
  // GET: reachability check only (e.g. to see whether Opus can call the app). Returns no case data.
  if (request.method === 'GET') return json(200, { ok: true, message: `Opus ${route.task.toLowerCase()} endpoint is reachable. Send the dispatch as POST.` });
  if (request.method !== 'POST') return json(405, { message: `${request.method} is not allowed here.` });
  const denied = checkOpusWebhookSecret(request, getOpusWebhookSecret());
  if (denied) return denied;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_DISPATCH_BYTES) throw new WorkflowError('The request body is too large.', 400);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new WorkflowError('The request body must be JSON.', 400);
    }
    const { caseId, changed, ownerInputSkipped } = await route.receive(getService(), body);
    console.info(`[opus] ${route.task} task for ${caseId}${ownerInputSkipped ? ' (owner input skipped)' : ''}${changed ? '' : ' (repeat, no change)'}.`);
    return json(200, { received: true, caseId });
  } catch (err) {
    if (err instanceof WorkflowError) {
      console.warn(`[opus] ${route.task} dispatch refused (${err.status}): ${err.message}`);
      return json(err.status, { message: err.message });
    }
    console.error(err);
    return json(500, { message: 'Server error.' });
  }
}

export async function handle(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;
  if (DISPATCH_ROUTES[path]) return handleDispatch(request, path);
  const denied = checkBasicAuth(request);
  if (denied) return denied;
  try {
    const svc = getService();

    if (path === '/api/cases') {
      if (method === 'GET') return json(200, await svc.listCases());
      if (method === 'POST') return json(201, await svc.submitBrief((await readBody(request)) as never));
    } else if (path === '/api/reset') {
      if (method === 'POST') {
        await svc.reset();
        return json(200, { ok: true });
      }
    } else if (path.startsWith('/api/cases/')) {
      const id = caseIdOf(url);
      if (!id) return json(404, { message: 'Not found.' });
      if (path.endsWith('/confirm')) {
        if (method === 'POST') {
          const body = (await readBody(request)) as { content?: unknown };
          if (!body || typeof body !== 'object' || !body.content) throw new WorkflowError('Send { "content": … }.', 422);
          return json(200, await svc.confirmFields(id, body.content as never));
        }
      } else if (path.endsWith('/decision')) {
        if (method === 'POST') return json(200, await svc.decide(id, (await readBody(request)) as never));
      } else if (method === 'GET') {
        return json(200, await svc.getCase(id));
      }
    } else {
      return json(404, { message: 'Not found.' });
    }
    return json(405, { message: `${method} is not allowed here.` });
  } catch (err) {
    if (err instanceof WorkflowError) return json(err.status, { message: err.message });
    console.error(err);
    return json(500, { message: err instanceof Error ? err.message : 'Server error.' });
  }
}
