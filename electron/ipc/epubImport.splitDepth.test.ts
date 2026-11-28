// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-epub-import-split-depth-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { buildNodeBodyContentSql } from '../../lib/core/database/nodeBodySql.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { loadEpubPreview, runEpubImport } from './epubImport.js';
import { createTestZip } from './testZipBuilder.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-epub-split-depth-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function page(body: string) {
  return `<html><body>${body}</body></html>`;
}

function pngBytes(tail: number) {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, tail]);
}

async function writeNestedEpub() {
  const documents = ['part', 'one/chapter', 'two/chapter'];
  const entries = [
    { name: 'mimetype', content: 'application/epub+zip' },
    {
      name: 'META-INF/container.xml',
      content: '<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
    },
    {
      name: 'OPS/book.opf',
      content: `<?xml version="1.0"?><package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Split Book</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${documents.map((name, index) => `<item id="d${index}" href="${name}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${documents.map((_, index) => `<itemref idref="d${index}"/>`).join('')}</spine></package>`
    },
    {
      name: 'OPS/nav.xhtml',
      content: page('<nav epub:type="toc"><ol><li><a href="part.xhtml">Part One</a><ol><li><a href="one/chapter.xhtml">Chapter 1</a></li><li><a href="two/chapter.xhtml">Chapter 2</a></li></ol></li></ol></nav>')
    },
    { name: 'OPS/part.xhtml', content: page('<h1>Part One</h1><p>Part intro.</p>') },
    { name: 'OPS/one/chapter.xhtml', content: page('<h1>Chapter 1</h1><p>First body.</p><img src="figure.png" alt="first"/>') },
    { name: 'OPS/two/chapter.xhtml', content: page('<h1>Chapter 2</h1><p>Second body.</p><img src="figure.png" alt="second"/>') },
    { name: 'OPS/one/figure.png', content: pngBytes(1) },
    { name: 'OPS/two/figure.png', content: pngBytes(2) }
  ];
  const filePath = path.join(tempRoot, 'split.epub');
  await fs.writeFile(filePath, createTestZip(entries.map((entry) => ({ ...entry, compression: 'store' as const }))));
  return filePath;
}

function readTopics() {
  return openDatabaseConnection().sqlite
    .prepare(
      `SELECT n.title, ${buildNodeBodyContentSql()} AS content
       FROM nodes n LEFT JOIN content_blob_data cbd ON cbd.hash = n.body_blob_hash
       WHERE n.title IN ('Split Book', 'Part One', 'Chapter 1', 'Chapter 2')`
    )
    .all() as Array<{ content: string; title: string }>;
}

function source(filePath: string) {
  return { adapterId: 'text_file' as const, filePath, kind: 'epub' as const, sourceName: 'split.epub' };
}

it('previews both split choices and writes one article per first-level entry with every image', async () => {
  const filePath = await writeNestedEpub();

  const { outlines } = await loadEpubPreview(source(filePath));
  expect(outlines?.map((outline) => [outline.depth, outline.rows.map((row) => row.title)])).toEqual([
    [null, ['Part One', 'Chapter 1', 'Chapter 2']],
    [0, ['Split Book']],
    [1, ['Part One']]
  ]);
  expect(readTopics()).toEqual([]);

  const result = await runEpubImport(source(filePath), '2026-11-29T00:00:00.000Z', { splitDepth: 1 });

  expect([result.resultStatus, result.degradedReason]).toEqual(['imported', null]);
  const topics = readTopics();
  expect(topics.map((topic) => topic.title).sort()).toEqual(['Part One', 'Split Book']);
  const body = topics.find((topic) => topic.title === 'Part One')?.content ?? '';
  expect(body.indexOf('Part intro.')).toBeLessThan(body.indexOf('## Chapter 1'));
  expect(body.indexOf('## Chapter 1')).toBeLessThan(body.indexOf('First body.'));
  expect(body.indexOf('First body.')).toBeLessThan(body.indexOf('## Chapter 2'));
  expect(body.indexOf('## Chapter 2')).toBeLessThan(body.indexOf('Second body.'));
  const attachments = [...body.matchAll(/!\[(?:first|second)\]\((asset:\/\/[^)\s]+)\)/g)].map((match) => match[1]);
  expect(new Set(attachments).size).toBe(2);
});

it('writes the whole book as the body of the book topic', async () => {
  const result = await runEpubImport(source(await writeNestedEpub()), '2026-11-29T00:00:00.000Z', {
    sequentialReadingMode: 'sequential',
    splitDepth: 0
  });

  expect([result.resultStatus, result.degradedReason]).toEqual(['imported', null]);
  const topics = readTopics();
  expect(topics.map((topic) => topic.title)).toEqual(['Split Book']);
  const body = topics[0]?.content ?? '';
  for (const [before, after] of [['## Part One', 'Part intro.'], ['Part intro.', '### Chapter 1'], ['First body.', '### Chapter 2']]) {
    expect(body.indexOf(before!)).toBeGreaterThanOrEqual(0);
    expect(body.indexOf(before!)).toBeLessThan(body.indexOf(after!));
  }
  expect([...body.matchAll(/\(asset:\/\//g)]).toHaveLength(2);
});

/** One page per contents level, each entry nested inside the previous one. */
async function writeLeveledEpub(levels: number) {
  const pages = Array.from({ length: Math.max(levels, 2) }, (_, index) => `c${index}`);
  const nav = Array.from({ length: levels }, (_, index) => levels - 1 - index)
    .reduce((inner, index) => `<ol><li><a href="c${index}.xhtml">C${index}</a>${inner}</li></ol>`, '');
  const entries = [
    { name: 'mimetype', content: 'application/epub+zip' },
    {
      name: 'META-INF/container.xml',
      content: '<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
    },
    {
      name: 'book.opf',
      content: `<?xml version="1.0"?><package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Leveled</dc:title></metadata><manifest>${levels ? '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' : ''}${pages.map((name) => `<item id="${name}" href="${name}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${pages.map((name) => `<itemref idref="${name}"/>`).join('')}</spine></package>`
    },
    ...(levels ? [{ name: 'nav.xhtml', content: page(`<nav epub:type="toc">${nav}</nav>`) }] : []),
    ...pages.map((name) => ({ name: `${name}.xhtml`, content: page(`<h1>${name.toUpperCase()}</h1><p>Body.</p>`) }))
  ];
  const filePath = path.join(tempRoot, `levels-${levels}.epub`);
  await fs.writeFile(filePath, createTestZip(entries.map((entry) => ({ ...entry, compression: 'store' as const }))));
  return filePath;
}

it.each([
  [0, undefined],
  [1, [null, 0]],
  [2, [null, 0, 1]],
  [3, [null, 0, 1, 2]],
  [4, [null, 0, 1, 2, 3]]
])('offers the split choices that a contents list with %i levels can change', async (levels, depths) => {
  const { outlines } = await loadEpubPreview(source(await writeLeveledEpub(levels)));

  expect(outlines?.map((outline) => outline.depth)).toEqual(depths);
});
