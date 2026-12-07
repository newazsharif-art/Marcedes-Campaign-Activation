// Vercel Routing Middleware: basic auth for every page and asset (spec 01).
// /api/* is checked again in server/handler.ts, which also covers `npm run dev:api`.
// The Opus Off-Platform Task dispatch (spec 02) skips basic auth: Opus can't answer the
// login challenge, so server/handler.ts checks its X-Opus-Webhook-Secret header instead.
import { checkBasicAuth } from './server/auth.js';

export const config = { runtime: 'nodejs' };

const OPUS_OWNER_INPUT_PATH = '/api/opus/owner-input';

export default function middleware(request: Request): Response | undefined {
  if (new URL(request.url).pathname.replace(/\/+$/, '') === OPUS_OWNER_INPUT_PATH) return undefined;
  // Returning nothing lets the request continue.
  return checkBasicAuth(request) ?? undefined;
}
