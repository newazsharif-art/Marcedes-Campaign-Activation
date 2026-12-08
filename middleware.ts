// Vercel Routing Middleware: basic auth for every page and asset (spec 01).
// /api/* is checked again in server/handler.ts, which also covers `npm run dev:api`.
// The Opus Off-Platform Task dispatches (specs 02 and 03) skip basic auth: Opus can't answer the
// login challenge, so server/handler.ts checks its X-Opus-Webhook-Secret header instead.
import { checkBasicAuth } from './server/auth.js';

export const config = { runtime: 'nodejs' };

const OPUS_DISPATCH_PATHS = ['/api/opus/owner-input', '/api/opus/approval'];

export default function middleware(request: Request): Response | undefined {
  if (OPUS_DISPATCH_PATHS.includes(new URL(request.url).pathname.replace(/\/+$/, ''))) return undefined;
  // Returning nothing lets the request continue.
  return checkBasicAuth(request) ?? undefined;
}
