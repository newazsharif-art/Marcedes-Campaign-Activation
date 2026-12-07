/**
 * HTTP basic authentication for the pages and /api/* (spec 01). One shared
 * login from BASIC_AUTH_USER / BASIC_AUTH_PASSWORD. Off when either is unset,
 * for local development and tests. Used by server/handler.ts (API) and
 * middleware.ts (pages, on Vercel).
 */
const REALM = 'Campaign Activation';

let warned = false;

function credentials(env: NodeJS.ProcessEnv): { user: string; password: string } | null {
  const user = env.BASIC_AUTH_USER;
  const password = env.BASIC_AUTH_PASSWORD;
  if (!user || !password) {
    if (!warned) {
      warned = true;
      console.warn('[auth] BASIC_AUTH_USER / BASIC_AUTH_PASSWORD not set: basic authentication is off.');
    }
    return null;
  }
  return { user, password };
}

/** Constant-time string comparison, so a wrong guess takes as long as a nearly right one. */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function decodeBasic(header: string | null): { user: string; password: string } | null {
  const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header ?? '');
  if (!m) return null;
  try {
    const bytes = Uint8Array.from(atob(m[1]), (ch) => ch.charCodeAt(0));
    const decoded = new TextDecoder().decode(bytes);
    const i = decoded.indexOf(':');
    return i < 0 ? null : { user: decoded.slice(0, i), password: decoded.slice(i + 1) };
  } catch {
    return null;
  }
}

/** A 401 response asking for the login, or null when the request may continue. */
export function checkBasicAuth(request: Request, env: NodeJS.ProcessEnv = process.env): Response | null {
  const expected = credentials(env);
  if (!expected) return null;
  const given = decodeBasic(request.headers.get('authorization'));
  // Evaluate both comparisons so the time taken does not reveal which one failed.
  const userOk = safeEqual(given?.user ?? '', expected.user);
  const passwordOk = safeEqual(given?.password ?? '', expected.password);
  if (given && userOk && passwordOk) return null;
  return new Response(JSON.stringify({ message: 'Sign in to continue.' }), {
    status: 401,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'WWW-Authenticate': `Basic realm="${REALM}", charset="UTF-8"`,
    },
  });
}

export const OPUS_WEBHOOK_HEADER = 'X-Opus-Webhook-Secret';

/**
 * Checks an Opus Off-Platform Task dispatch (spec 02): the request must carry
 * X-Opus-Webhook-Secret equal to `secret`. 503 when no secret is configured
 * (the endpoint is never open), 401 when the header is missing or wrong.
 * Returns null when the request may continue.
 */
export function checkOpusWebhookSecret(request: Request, secret: string | null): Response | null {
  const reply = (status: number, message: string) =>
    new Response(JSON.stringify({ message }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (!secret) {
    console.error('[opus] OPUS_WEBHOOK_SECRET is not set: refusing Off-Platform Task dispatches.');
    return reply(503, 'Opus webhook is not configured.');
  }
  if (!safeEqual(request.headers.get(OPUS_WEBHOOK_HEADER) ?? '', secret)) return reply(401, 'Unauthorized.');
  return null;
}
