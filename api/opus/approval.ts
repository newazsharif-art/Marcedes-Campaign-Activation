// Thin Vercel Function: all logic is in server/handler.ts (spec 03).
// POST is the Opus approval task dispatch; GET is a reachability check.
import { handle } from '../../server/handler.js';

export const GET = handle;
export const POST = handle;
