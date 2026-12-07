import { createCaseService, WorkflowError, type CaseService } from '../src/workflow/caseService.js';
import { createMemoryStore } from '../src/workflow/memoryStore.js';
import { checkBasicAuth, checkOpusWebhookSecret } from './auth.js';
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
 *   POST /api/opus/owner-input      Opus Off-Platform Task dispatch (spec 02): no basic auth,
 *                                   checked with the X-Opus-Webhook-Secret header instead
 */
export const OPUS_OWNER_INPUT_PATH = '/api/opus/owner-input';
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

/** Spec 02: the Opus Off-Platform Task dispatch. Answers Opus only with { received, caseId }. */
async function handleOwnerInputDispatch(request: Request): Promise<Response> {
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
    const { caseId, changed } = await getService().receiveOwnerInputTask(body);
    console.info(`[opus] Owner input task for ${caseId}${changed ? '' : ' (repeat, no change)'}.`);
    return json(200, { received: true, caseId });
  } catch (err) {
    if (err instanceof WorkflowError) {
      console.warn(`[opus] Owner input dispatch refused (${err.status}): ${err.message}`);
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
  if (path === OPUS_OWNER_INPUT_PATH) return handleOwnerInputDispatch(request);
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
