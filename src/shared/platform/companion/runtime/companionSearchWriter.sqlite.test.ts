// @vitest-environment node
import { mkdirSync, writeFileSync } from 'node:fs';

import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('./companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false },
    registerPlugin: createCompanionNativeSyncStub };
});

import { searchCompanionFullTextPage, type CompanionFullTextSearchPage } from '../../companionFullTextSearch';

import { createSearchLibraryWithPdf } from './companionSearchSnapshot.testSupport';
import { writeIosCompanionDatabase } from './iosCompanionActiveDatabase';

let library: Awaited<ReturnType<typeof createSearchLibraryWithPdf>> | null = null;
afterEach(async () => { await library?.close(); library = null; });
const identities = (result: CompanionFullTextSearchPage) => ({
  topics: result.topics.map((item) => item.nodeId), external: result.external.map((item) => item.document_id),
  pdf: result.pdf.map((item) => `${item.attachment_id}:${item.page}`)
});

it('keeps all categories stable across a concurrent writer and a subsequent rollback', async () => {
  library = await createSearchLibraryWithPdf();
  let release!: () => void;
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const originalQuery = library.readonlyQueries.query;
  library.readonlyQueries.query = async (sql, params) => {
    const result = await originalQuery(sql, params);
    if (sql.startsWith('SELECT') && sql.includes(' FROM (')) { entered(); await gate; }
    return result;
  };
  const searching = searchCompanionFullTextPage('alpha', { pageSize: 1000 });
  await started;
  let wrote = false;
  const writer = writeIosCompanionDatabase(async (db) => {
    await db.transaction(async (tx) => {
      await tx.run("UPDATE nodes SET deleted_at='gone' WHERE id='000124'");
      await tx.run("UPDATE external_documents SET is_present=0 WHERE document_id='000124'");
      await tx.run('DELETE FROM pdf_page_text WHERE page=1');
    });
    wrote = true;
  }, { kind: 'business' }).then(() => writeIosCompanionDatabase(db => db.transaction(async (tx) => {
      await tx.run("DELETE FROM pdf_page_text WHERE page=2");
      throw new Error('later apply failed');
  }), { kind: 'business' }));
  expect(wrote).toBe(false);
  try { await expect(writer).rejects.toThrow('later apply failed'); }
  finally { release(); }
  expect(wrote).toBe(true);
  const snapshot = await searching;
  library.readonlyQueries.query = originalQuery;
  expect(Object.values(identities(snapshot)).map((rows) => rows.length)).toEqual([125, 125, 125]);
  const current = await searchCompanionFullTextPage('alpha', { pageSize: 1000 });
  expect(Object.values(identities(current)).map((rows) => rows.length)).toEqual([124, 124, 124]);
  expect(current.pdf.some((row) => row.page === 2)).toBe(true);
});

it.each([1000, 10000])('measures a lightweight first page for %s matches in each category', { meta: { calibratedMs: 30000 } }, async (count) => {
  library = await createSearchLibraryWithPdf(count);
  let writerWaitMs = 0;
  let waiting: Promise<void> | null = null;
  const query = library.readonlyQueries.query;
  library.readonlyQueries.query = async (sql, params) => {
    const rows = await query(sql, params);
    if (sql.includes(' FROM (') && !waiting) {
      const queuedAt = performance.now();
      waiting = writeIosCompanionDatabase(async (db) => {
        await db.run("UPDATE nodes SET title=title WHERE id='000000'");
        writerWaitMs = performance.now() - queuedAt;
      }, { kind: 'business' });
    }
    return rows;
  };
  const before = process.memoryUsage().heapUsed;
  const start = performance.now();
  const snapshot = await searchCompanionFullTextPage('alpha', { pageSize: 20 });
  const elapsed = performance.now() - start;
  const heapGrowth = process.memoryUsage().heapUsed - before;
  await waiting;
  const bytes = Buffer.byteLength(JSON.stringify(snapshot));
  expect(Object.values(identities(snapshot)).map((rows) => rows.length)).toEqual([20, 20, 20]);
  expect(bytes).toBeLessThan(40_000);
  const artifact = '.tmp/artifacts/t308-snapshot';
  mkdirSync(artifact, { recursive: true });
  writeFileSync(`${artifact}/capacity-${count}.json`, JSON.stringify({ countPerKind: count, elapsedMs: elapsed,
    serializedBytes: bytes, writerWaitMs, heapGrowthBytes: heapGrowth, processRssBytes: process.memoryUsage().rss }, null, 2));
});
