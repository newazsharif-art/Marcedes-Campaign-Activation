// Vercel Routing Middleware: basic auth for every page and asset (spec 01).
// /api/* is checked again in server/handler.ts, which also covers `npm run dev:api`.
import { checkBasicAuth } from './server/auth.js';

export const config = { runtime: 'nodejs' };

export default function middleware(request: Request): Response | undefined {
  // Returning nothing lets the request continue.
  return checkBasicAuth(request) ?? undefined;
}
