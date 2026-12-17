// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-epub-import-book-links-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { buildNodeBodyContentSql } from '../../lib/core/database/nodeBodySql.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { runEpubImport } from './epubImport.js';
import { createTestZip } from './testZipBuilder.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-epub-import-book-links-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

const page = (body: string) => `<html><head><title>Linked Book</title></head><body>${body}</body></html>`;

async function writeLinkedBook() {
  const pages: Record<string, string> = {
    'OPS/text/contents.xhtml': page('<h1>Contents</h1><p><a href="unit_01.xhtml">1.1 Greetings</a></p>' +
      '<p><a href="unit_03.xhtml#S2">3.2 Numbers</a></p>'),
    'OPS/text/unit_01.xhtml': page('<h1>Unit 1</h1><p>Hello.</p>'),
    'OPS/text/unit_03.xhtml': page('<h1>Unit 3</h1><p>Intro.</p><h2 id="S1">Letters</h2><p>A.</p><h2 id="S2">Numbers</h2><p>1.</p>')
  };
  const names = Object.keys(pages);
  const items = names.map((name, index) => `<item id="i${index}" href="${name.slice(4)}" media-type="application/xhtml+xml"/>`).join('');
  const navPoint = (title: string, src: string, children = '') =>
    `<navPoint><navLabel><text>${title}</text></navLabel><content src="${src}"/>${children}</navPoint>`;
  const ncx = navPoint('Contents', 'text/contents.xhtml') + navPoint('Unit 1', 'text/unit_01.xhtml') +
    navPoint('Unit 3', 'text/unit_03.xhtml', navPoint('Letters', 'text/unit_03.xhtml#S1') + navPoint('Numbers', 'text/unit_03.xhtml#S2'));
  const filePath = path.join(tempRoot, 'linked.epub');
  await fs.writeFile(filePath, createTestZip([
    { content: 'application/epub+zip', name: 'mimetype' },
    { content: '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>', name: 'META-INF/container.xml' },
    {
      content: `<?xml version="1.0"?><package version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Linked Book</dc:title></metadata><manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>${items}</manifest><spine toc="ncx">${names.map((_, index) => `<itemref idref="i${index}"/>`).join('')}</spine></package>`,
      name: 'OPS/book.opf'
    },
    { content: `<ncx><navMap>${ncx}</navMap></ncx>`, name: 'OPS/toc.ncx' },
    ...names.map((name) => ({ content: pages[name] ?? '', name }))
  ].map((entry) => ({ ...entry, compression: 'store' as const }))));
  return filePath;
}

function readBookTopics() {
  return openDatabaseConnection().sqlite
    .prepare(`SELECT n.id, n.title, ${buildNodeBodyContentSql()} AS content FROM nodes n
      LEFT JOIN content_blob_data cbd ON cbd.hash = n.body_blob_hash WHERE n.id LIKE 'node-epub-%'`)
    .all() as Array<{ content: string; id: string; title: string }>;
}

it('stores contents links that open the imported chapter and section topics', async () => {
  const filePath = await writeLinkedBook();

  await runEpubImport({ adapterId: 'text_file', filePath, kind: 'epub', sourceName: 'linked.epub' }, '2026-12-17T10:00:00.000Z');
  const topics = readBookTopics();
  const idOf = (title: string) => topics.find((topic) => topic.title === title)?.id;
  const contents = topics.find((topic) => topic.title === 'Contents')?.content ?? '';

  expect(contents).toContain(`[[node-id:${idOf('Unit 1')}|1.1 Greetings]]`);
  expect(contents).toContain(`[[node-id:${idOf('Numbers')}|3.2 Numbers]]`);
  expect(contents).not.toContain('.xhtml');
});
