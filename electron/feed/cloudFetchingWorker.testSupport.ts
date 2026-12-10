import { createRequire } from 'node:module';
import path from 'node:path';

import { vi } from 'vitest';

/**
 * Runs the Cloud Fetching Worker template (docs/cloud-fetching/worker.js) directly
 * in Node over a small D1 stand-in backed by SQLite.
 */
const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');
const WORKER_PATH = path.resolve(import.meta.dirname, '../../docs/cloud-fetching/worker.js');
export const WORKER_TOKEN = 'buffer-test-token-0123456789';

type Sqlite = import('better-sqlite3').Database;

export interface RunResult { fetched: number; queries: number; storageFull: boolean; stored: number }

export interface WorkerModule {
  cleanupCloudFetching: (env: unknown, now?: number) => Promise<{ removed: number }>;
  default: {
    fetch: (request: Request, env: unknown) => Promise<Response>;
    scheduled: (controller: { cron: string }, env: unknown, context: { waitUntil: (work: Promise<unknown>) => void }) => Promise<void>;
  };
  failureDelay: (interval: number | null, failures: number, retryAfterMs: number | null) => number;
  feedInterval: (input: { dates: (number | null)[]; listLength: number; newCount: number; previous: number | null }) => number;
  runCloudFetching: (env: unknown, now?: number, options?: { everySource?: boolean }) => Promise<RunResult>;
  snapshotInterval: (previous: number | null, changed: boolean) => number;
  splitFeed: (bytes: Uint8Array, contentType: string | null) => Promise<{ entries: unknown[]; format: string } | null>;
}

/**
 * The part of the D1 binding the Worker uses. It counts queries (a batch
 * counts each statement, as D1 does) and reports a settable database size.
 */
export function d1(sqlite: Sqlite) {
  /** `statements` keeps the SQL of every write, to count the rows each INSERT carried. */
  const usage = { queries: 0, sizeAfter: 0, statements: [] as string[] };
  const value = (param: unknown) => (param instanceof Uint8Array ? Buffer.from(param) : param);
  const statement = (sql: string, params: unknown[] = []) => ({
    all: async () => {
      usage.queries += 1;
      return { meta: { size_after: usage.sizeAfter }, results: sqlite.prepare(sql).all(...params.map(value)) };
    },
    bind: (...next: unknown[]) => statement(sql, next),
    first: async () => { usage.queries += 1; return sqlite.prepare(sql).get(...params.map(value)) ?? null; },
    run: async () => {
      usage.queries += 1;
      usage.statements.push(sql);
      const prepared = sqlite.prepare(sql);
      if (!prepared.reader) return { meta: { changes: prepared.run(...params.map(value)).changes, size_after: usage.sizeAfter } };
      prepared.all(...params.map(value));
      return { meta: { changes: 0, size_after: usage.sizeAfter } };
    }
  });
  return {
    batch: async (statements: ReturnType<typeof statement>[]) => {
      const results = [];
      for (const entry of statements) results.push(await entry.run());
      return results;
    },
    prepare: (sql: string) => statement(sql),
    usage
  };
}

/** A fresh Worker module (it remembers its tables per isolate) over a fresh in-memory database. */
export async function loadWorker() {
  vi.resetModules();
  const worker = await import(/* @vite-ignore */ `${WORKER_PATH}?case=${Math.random()}`) as WorkerModule;
  const sqlite = new BetterSqlite3(':memory:');
  return { env: { CLOUD_FETCH_TOKEN: WORKER_TOKEN, DB: d1(sqlite) }, sqlite, worker };
}

export async function callWorker(worker: WorkerModule, env: unknown, method: string, pathname: string, body?: unknown) {
  const response = await worker.default.fetch(new Request(`https://buffer.test${pathname}`, {
    body: body === undefined ? null : JSON.stringify(body),
    headers: { authorization: `Bearer ${WORKER_TOKEN}`, 'content-type': 'application/json' },
    method
  }), env);
  return { body: await response.json() as Record<string, unknown>, status: response.status };
}
