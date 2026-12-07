// Thin Vercel Function: all logic is in server/handler.ts (spec 02).
// POST is the Opus dispatch; GET is a reachability check.
import { handle } from '../../server/handler.js';

export const GET = handle;
export const POST = handle;
