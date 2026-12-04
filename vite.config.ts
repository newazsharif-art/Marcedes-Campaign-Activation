import type { IncomingMessage } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

async function readBody(req: IncomingMessage): Promise<string | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * `npm run dev:api`: serves the same /api handler the Vercel functions use
 * (server/handler.ts) from the dev server. Uses Redis if KV_REST_API_URL /
 * KV_REST_API_TOKEN are set (e.g. after `vercel env pull`), otherwise an
 * in-memory store.
 */
function localApi(): Plugin {
  return {
    name: 'local-api',
    configureServer(server) {
      if (!process.env.KV_REST_API_URL && !process.env.UPSTASH_REDIS_REST_URL) process.env.CASE_STORE ??= 'memory';
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        try {
          const { handle } = (await server.ssrLoadModule('/server/handler.ts')) as typeof import('./server/handler');
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const response = await handle(new Request(`http://localhost${req.url}`, { method: req.method, headers, body: await readBody(req) }));
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(await response.text());
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'api' ? [localApi()] : [])],
  server: { port: 5173 },
}));
