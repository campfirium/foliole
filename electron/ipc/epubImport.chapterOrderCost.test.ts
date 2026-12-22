// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-epub-order-cost-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import * as parentOrderStore from '../../lib/core/database/currentParentOrderStore.js';
import { readParentChildOrder } from '../../lib/core/database/parentChildOrder.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { runEpubImport } from './epubImport.js';
import { createTestZip } from './testZipBuilder.js';

let tempRoot = '';
beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-epub-order-cost-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});
afterEach(async () => {
  vi.restoreAllMocks();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function writeBook(chapters: number) {
  const ids = Array.from({ length: chapters }, (_, index) => index);
  const filePath = path.join(tempRoot, `book-${chapters}.epub`);
  await fs.writeFile(filePath, createTestZip([
    { name: 'mimetype', content: 'application/epub+zip' },
    { name: 'META-INF/container.xml', content: '<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'OPS/book.opf', content: `<?xml version="1.0"?><package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Book ${chapters}</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${ids.map(id => `<item id="c${id}" href="c${id}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${ids.map(id => `<itemref idref="c${id}"/>`).join('')}</spine></package>` },
    { name: 'OPS/nav.xhtml', content: `<html><body><nav epub:type="toc"><ol>${ids.map(id => `<li><a href="c${id}.xhtml">Chapter ${id}</a></li>`).join('')}</ol></nav></body></html>` },
    ...ids.map(id => ({ name: `OPS/c${id}.xhtml`, content: `<html><body><h1>Chapter ${id}</h1><p>Text of chapter ${id}.</p></body></html>` }))
  ].map(entry => ({ ...entry, compression: 'store' as const }))));
  return { adapterId: 'text_file' as const, filePath, kind: 'epub' as const, sourceName: path.basename(filePath) };
}

it('writes the chapter order as often for a long book as for a short one and keeps the reading order', async () => {
  // Every way of placing a node ends in this one write of the parent's whole order.
  const orderWrites = vi.spyOn(parentOrderStore, 'saveLocalCurrentParentOrder');
  const calls: number[] = [];
  for (const chapters of [3, 30]) {
    orderWrites.mockClear();
    const result = await runEpubImport(await writeBook(chapters), '2026-12-22T00:00:00.000Z');
    calls.push(orderWrites.mock.calls.length);
    const { childIds, byId } = readParentChildOrder(openDatabaseConnection().driver, result.nodeId!);
    expect(childIds.map(id => byId.get(id)!.title)).toEqual(Array.from({ length: chapters }, (_, id) => `Chapter ${id}`));
  }
  expect(calls[0]).toBeGreaterThan(0);
  expect(calls[1]).toBe(calls[0]);
});
