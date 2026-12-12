// @vitest-environment node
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
const ids = (page: CompanionFullTextSearchPage) => ({
  topics: page.topics.map((item) => item.nodeId), external: page.external.map((item) => item.document_id),
  pdf: page.pdf.map((item) => item.page)
});
const range = (from: number, to: number, step = 1) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + i * step);
const pad = (n: number) => String(n).padStart(6, '0');

it('reads each page on its own with a bounded query and ends with no cursor', async () => {
  library = await createSearchLibraryWithPdf();
  const limits: unknown[] = [];
  const query = library.readonlyQueries.query;
  library.readonlyQueries.query = async (sql, params) => {
    if (sql.includes(' FROM (')) limits.push(params?.slice(-1)[0]);
    return query(sql, params);
  };
  const collected = { topics: [] as string[], external: [] as string[], pdf: [] as number[] };
  let page = await searchCompanionFullTextPage('alpha', { pageSize: 20 });
  for (let guard = 0; guard < 10; guard++) {
    const next = ids(page);
    collected.topics.push(...next.topics); collected.external.push(...next.external); collected.pdf.push(...next.pdf);
    if (!page.next.topics && !page.next.external && !page.next.pdf) break;
    page = await searchCompanionFullTextPage('alpha', { cursors: page.next, pageSize: 20 });
  }
  expect(collected.topics).toEqual(range(124, 0, -1).map(pad));
  expect(collected.external).toEqual(range(124, 0, -1).map(pad));
  expect(collected.pdf).toEqual(range(1, 125));
  expect(limits.length).toBeGreaterThan(0);
  expect(limits.every((limit) => limit === 21)).toBe(true);
});

it('keeps order without repeats or gaps when rows change between pages', async () => {
  library = await createSearchLibraryWithPdf();
  const first = await searchCompanionFullTextPage('alpha', { pageSize: 20 });
  expect(ids(first).topics).toEqual(range(124, 105, -1).map(pad));
  await writeIosCompanionDatabase(async (db) => {
    await db.run("UPDATE nodes SET deleted_at='now' WHERE id IN ('000124','000110')");
    await db.run("UPDATE external_documents SET is_present=0 WHERE document_id IN ('000124','000110')");
    await db.run("INSERT INTO nodes (id,title,content,created_at,updated_at) VALUES ('new','new','alpha','zzz','zzz')");
    await db.run("UPDATE nodes SET updated_at='zzz' WHERE id='000000'");
  }, { kind: 'business' });
  const second = await searchCompanionFullTextPage('alpha', { cursors: first.next, pageSize: 20 });
  expect(ids(second).topics).toEqual(range(104, 85, -1).map(pad));
  expect(ids(second).external).toEqual(range(104, 85, -1).map(pad));
  expect(ids(second).pdf).toEqual(range(21, 40));
  expect(second.feed).toEqual([]);
});
