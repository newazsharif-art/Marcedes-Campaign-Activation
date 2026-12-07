import { Redis } from '@upstash/redis';
import type { CaseStore, StoredCase } from '../src/workflow/caseService.js';

/**
 * CaseStore on Upstash Redis.
 *
 * Keys (all under the `ca:` prefix):
 *   ca:case:<id>   the case as JSON
 *   ca:ids         set of case IDs
 *   ca:next        last case number (INCR gives the next one)
 *   ca:seeded      set once the seed data has been written
 *   ca:opus:<opusCaseId>  our case ID for an Opus case (spec 01)
 *   ca:lock:<id>   short-lived lock while the owner's confirm calls Opus (spec 02)
 */
const P = 'ca:';
const caseKey = (id: string) => `${P}case:${id}`;
const IDS = `${P}ids`;
const NEXT = `${P}next`;
const SEEDED = `${P}seeded`;
const opusKey = (opusCaseId: string) => `${P}opus:${opusCaseId}`;
const lockKey = (id: string) => `${P}lock:${id}`;

let client: Redis | null = null;

/**
 * Created on first use, so a missing configuration fails the request with a
 * clear message instead of the deployment. The Vercel Marketplace Upstash
 * integration sets KV_REST_API_URL / KV_REST_API_TOKEN; a direct Upstash
 * database uses UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN.
 */
function redis(): Redis {
  if (client) return client;
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error('Redis is not configured. Connect an Upstash Redis database to the Vercel project (KV_REST_API_URL / KV_REST_API_TOKEN).');
  }
  client = new Redis({ url, token });
  return client;
}

export function createRedisStore(): CaseStore {
  return {
    async get(id) {
      return (await redis().get<StoredCase>(caseKey(id))) ?? null;
    },

    async list() {
      const ids = await redis().smembers(IDS);
      if (!ids.length) return [];
      const rows = await redis().mget<(StoredCase | null)[]>(...ids.map(caseKey));
      return rows.filter((c): c is StoredCase => !!c);
    },

    async put(c) {
      const p = redis().pipeline().set(caseKey(c.id), c).sadd(IDS, c.id);
      if (c.opusCaseId) p.set(opusKey(c.opusCaseId), c.id);
      await p.exec();
    },

    async nextNumber() {
      return redis().incr(NEXT);
    },

    async seedIfEmpty(cases, lastNumber) {
      // SET NX: only the first caller seeds, even if several requests arrive at once.
      const first = await redis().set(SEEDED, new Date().toISOString(), { nx: true });
      if (first !== 'OK') return;
      const p = redis().pipeline();
      for (const c of cases) p.set(caseKey(c.id), c).sadd(IDS, c.id);
      p.set(NEXT, lastNumber);
      await p.exec();
    },

    async findByOpusCaseId(opusCaseId) {
      const id = await redis().get<string>(opusKey(opusCaseId));
      return id ? ((await redis().get<StoredCase>(caseKey(id))) ?? null) : null;
    },

    async lock(id, ttlMs) {
      return (await redis().set(lockKey(id), '1', { nx: true, px: ttlMs })) === 'OK';
    },

    async unlock(id) {
      await redis().del(lockKey(id));
    },

    async clear() {
      const ids = await redis().smembers(IDS);
      const cases = ids.length ? await redis().mget<(StoredCase | null)[]>(...ids.map(caseKey)) : [];
      const opusKeys = cases.flatMap((c) => (c?.opusCaseId ? [opusKey(c.opusCaseId)] : []));
      const keys = [...ids.map(caseKey), ...ids.map(lockKey), ...opusKeys, IDS, NEXT, SEEDED];
      await redis().del(...keys);
    },
  };
}
