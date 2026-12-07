import type { CaseStore, StoredCase } from './caseService.js';

interface Snapshot {
  lastNumber: number;
  cases: StoredCase[];
}

/**
 * In-memory CaseStore. With `storage` (the browser's localStorage) it loads
 * from and saves to `key`, so the browser mock survives a reload.
 */
export function createMemoryStore(storage: Storage | null = null, key = 'campaign-activation-demo:v2'): CaseStore {
  let db: Snapshot | null = null;
  /** Case ID → lock expiry (ms). In-process only. */
  const locks = new Map<string, number>();

  if (storage) {
    try {
      const raw = storage.getItem(key);
      if (raw) db = JSON.parse(raw) as Snapshot;
    } catch {
      db = null;
    }
  }

  const save = () => {
    if (storage && db) storage.setItem(key, JSON.stringify(db));
  };
  const clone = <T>(v: T) => structuredClone(v);

  return {
    async get(id) {
      const c = db?.cases.find((x) => x.id === id);
      return c ? clone(c) : null;
    },
    async list() {
      return clone(db?.cases ?? []);
    },
    async put(c) {
      if (!db) db = { lastNumber: 0, cases: [] };
      const i = db.cases.findIndex((x) => x.id === c.id);
      if (i >= 0) db.cases[i] = clone(c);
      else db.cases.push(clone(c));
      save();
    },
    async nextNumber() {
      if (!db) db = { lastNumber: 0, cases: [] };
      db.lastNumber += 1;
      save();
      return db.lastNumber;
    },
    async seedIfEmpty(cases, lastNumber) {
      if (db) return;
      db = { lastNumber, cases: clone(cases) };
      save();
    },
    async findByOpusCaseId(opusCaseId) {
      const c = db?.cases.find((x) => x.opusCaseId === opusCaseId);
      return c ? clone(c) : null;
    },
    async lock(id, ttlMs) {
      const t = Date.now();
      if ((locks.get(id) ?? 0) > t) return false;
      locks.set(id, t + ttlMs);
      return true;
    },
    async unlock(id) {
      locks.delete(id);
    },
    async clear() {
      db = null;
      locks.clear();
      storage?.removeItem(key);
    },
  };
}
