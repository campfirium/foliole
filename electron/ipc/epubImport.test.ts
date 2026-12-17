// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';


let mockedAppDataDir = '/tmp/foliole-epub-import-tests';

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

import { runEpubImport } from './epubImport.js';
import { createTestZip } from './testZipBuilder.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-epub-import-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function writeEpub(fileName: string, entries: Array<{ content: string | Uint8Array; name: string }>) {
  const filePath = path.join(tempRoot, fileName);
  await fs.writeFile(filePath, createTestZip(entries.map((entry) => ({ ...entry, compression: 'store' as const }))));
  return filePath;
}

function source(filePath: string) {
  return { adapterId: 'text_file' as const, filePath, kind: 'epub' as const, sourceName: path.basename(filePath) };
}

function readImportedChildren(parentNodeId: string) {
  return openDatabaseConnection().sqlite
    .prepare(
      `SELECT n.title, ${buildNodeBodyContentSql()} AS content
       FROM nodes n LEFT JOIN content_blob_data cbd ON cbd.hash = n.body_blob_hash
       WHERE n.parent_id = ?
       ORDER BY n.title ASC`
    )
    .all(parentNodeId) as Array<{ content: string; title: string }>;
}

it('imports chapters in spine order and uses page title before first heading', async () => {
  const filePath = await writeEpub('ordered.epub', [
    { content: 'application/epub+zip', name: 'mimetype' },
    {
      content:
        '<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
      name: 'META-INF/container.xml'
    },
    {
      content:
        '<?xml version="1.0"?><package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Sample Book</dc:title></metadata><manifest><item id="later" href="text/later.xhtml" media-type="application/xhtml+xml"/><item id="first" href="text/first.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="first"/><itemref idref="later"/></spine></package>',
      name: 'OPS/book.opf'
    },
    {
      content: '<html><head><title>Page First</title></head><body><h1>Body First</h1><p>First spine body.</p></body></html>',
      name: 'OPS/text/first.xhtml'
    },
    {
      content: '<html><body><h1>Fallback Heading</h1><p>Second spine body.</p></body></html>',
      name: 'OPS/text/later.xhtml'
    }
  ]);

  const imported = await runEpubImport(source(filePath), '2026-04-01T12:00:00.000Z');
  const children = readImportedChildren(imported.nodeId as string);

  expect(imported.resultStatus).toBe('imported');
  expect(children.map((child) => child.title)).toEqual(['Fallback Heading', 'Page First']);
  expect(children.find((child) => child.title === 'Page First')?.content).toContain('First spine body.');
  expect(children.find((child) => child.title === 'Fallback Heading')?.content).toContain('Second spine body.');
});

it('keeps nav documents as real chapters while still skipping guide-marked cover pages', async () => {
  const filePath = await writeEpub('skip-nav-and-cover.epub', [
    { content: 'application/epub+zip', name: 'mimetype' },
    {
      content:
        '<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
      name: 'META-INF/container.xml'
    },
    {
      content:
        '<?xml version="1.0"?><package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Sample Book</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/><item id="chapter" href="text/chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="nav"/><itemref idref="cover"/><itemref idref="chapter"/></spine><guide><reference type="cover" title="Cover" href="cover.xhtml"/></guide></package>',
      name: 'OPS/book.opf'
    },
    {
      content:
        '<html><head><title>Contents</title></head><body><h1>Contents</h1><nav><ol><li><a href="text/chapter.xhtml">Chapter 1</a></li></ol></nav></body></html>',
      name: 'OPS/nav.xhtml'
    },
    {
      content: '<html><head><title>Cover</title></head><body><img src="images/cover.png" alt="Cover"/></body></html>',
      name: 'OPS/cover.xhtml'
    },
    {
      content: '<html><head><title>Real Chapter</title></head><body><h1>Real Chapter</h1><p>Hello world.</p></body></html>',
      name: 'OPS/text/chapter.xhtml'
    }
  ]);

  const imported = await runEpubImport(source(filePath), '2026-04-01T12:03:00.000Z');
  const root = openDatabaseConnection().sqlite.prepare(`SELECT n.title, ${buildNodeBodyContentSql()} AS content
    FROM nodes n LEFT JOIN content_blob_data cbd ON cbd.hash = n.body_blob_hash WHERE n.id = ?`)
    .get(imported.nodeId) as { content: string; title: string };
  const children = readImportedChildren(imported.nodeId as string);

  expect(children).toHaveLength(2);
  const contentsNode = children.find((child) => child.title === 'Contents');
  expect(contentsNode?.content).toContain('# Contents');
  // Its entries now open the imported chapter (exact ids: epubImport.bookLinks.test.ts).
  expect(contentsNode?.content).toMatch(/\[\[node-id:node-epub-[0-9a-f]{24}\|Chapter 1\]\]/u);
  expect(children.find((child) => child.title === 'Real Chapter')).toEqual({
    content: '# Real Chapter\n\nHello world.',
    title: 'Real Chapter'
  });
  expect(root.title).toBe('Sample Book');
  expect(root.content).toContain('# Sample Book');
  expect(root.content).not.toContain('Contents');
  expect(root.content).not.toContain('Chapter 1');
});

it('uses body headings when generic page titles would otherwise produce unknown chapter names', async () => {
  const filePath = await writeEpub('generic-title.epub', [
    { content: 'application/epub+zip', name: 'mimetype' },
    {
      content:
        '<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
      name: 'META-INF/container.xml'
    },
    {
      content:
        '<?xml version="1.0"?><package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Sample Book</dc:title></metadata><manifest><item id="chapter" href="text/chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/></spine></package>',
      name: 'OPS/book.opf'
    },
    {
      content: '<html><head><title>未知</title></head><body><h2>Actual Heading</h2><p>Hello world.</p></body></html>',
      name: 'OPS/text/chapter.xhtml'
    }
  ]);

  const imported = await runEpubImport(source(filePath), '2026-04-01T12:04:00.000Z');
  const children = readImportedChildren(imported.nodeId as string);

  expect(children).toHaveLength(1);
  expect(children[0]).toEqual({
    content: '## Actual Heading\n\nHello world.',
    title: 'Actual Heading'
  });
});

it('keeps toc-like chapters even when the epub does not mark them as nav documents', async () => {
  const filePath = await writeEpub('toc-like.epub', [
    { content: 'application/epub+zip', name: 'mimetype' },
    {
      content:
        '<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
      name: 'META-INF/container.xml'
    },
    {
      content:
        '<?xml version="1.0"?><package version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Sample Book</dc:title></metadata><manifest><item id="toc" href="text/toc.xhtml" media-type="application/xhtml+xml"/><item id="chapter" href="text/chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="toc"/><itemref idref="chapter"/></spine></package>',
      name: 'OPS/book.opf'
    },
    {
      content:
        '<html><head><title>Contents</title></head><body><h2>目录</h2><p><a href="chapter.xhtml#c1">One</a></p><p><a href="chapter.xhtml#c2">Two</a></p><p><a href="chapter.xhtml#c3">Three</a></p><p><a href="chapter.xhtml#c4">Four</a></p><p><a href="chapter.xhtml#c5">Five</a></p></body></html>',
      name: 'OPS/text/toc.xhtml'
    },
    {
      content: '<html><head><title>未知</title></head><body><h1>Real Chapter</h1><p>Hello world.</p></body></html>',
      name: 'OPS/text/chapter.xhtml'
    }
  ]);

  const imported = await runEpubImport(source(filePath), '2026-04-01T12:06:00.000Z');
  const children = readImportedChildren(imported.nodeId as string);

  expect(children).toHaveLength(2);
  const contentsNode = children.find((child) => child.title === 'Contents');
  expect(contentsNode?.content).toContain('# Contents');
  expect(contentsNode?.content).toContain('目录');
  expect(contentsNode?.content).toMatch(/\[\[node-id:node-epub-[0-9a-f]{24}\|One\]\]/u);
  expect(contentsNode?.content).toMatch(/\[\[node-id:node-epub-[0-9a-f]{24}\|Five\]\]/u);
  expect(children.find((child) => child.title === 'Real Chapter')).toEqual({
    content: '# Real Chapter\n\nHello world.',
    title: 'Real Chapter'
  });
});

it('fails with a readable reason when the package entry is missing', async () => {
  const filePath = await writeEpub('missing-container.epub', [{ content: 'application/epub+zip', name: 'mimetype' }]);
  await expect(runEpubImport(source(filePath), '2026-04-01T12:05:00.000Z')).rejects.toThrow(
    'EPUB import failed: missing META-INF/container.xml'
  );
});

it('keeps valid chapters and marks the run degraded when one chapter is missing', async () => {
  const filePath = await writeEpub('broken-chapter.epub', [
    { content: 'application/epub+zip', name: 'mimetype' },
    {
      content:
        '<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
      name: 'META-INF/container.xml'
    },
    {
      content:
        '<?xml version="1.0"?><package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Broken Book</dc:title></metadata><manifest><item id="good" href="text/good.xhtml" media-type="application/xhtml+xml"/><item id="bad" href="text/missing.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="good"/><itemref idref="bad"/></spine></package>',
      name: 'OPS/book.opf'
    },
    {
      content: '<html><head><title>Good Chapter</title></head><body><p>Good body.</p></body></html>',
      name: 'OPS/text/good.xhtml'
    }
  ]);

  const imported = await runEpubImport(source(filePath), '2026-04-01T12:10:00.000Z');
  const children = readImportedChildren(imported.nodeId as string);

  expect(imported.resultStatus).toBe('degraded');
  expect(imported.degradedReason).toContain('EPUB chapter missing entry: OPS/text/missing.xhtml');
  expect(children).toHaveLength(2);
  expect(children.find((child) => child.title === 'Good Chapter')).toBeDefined();
  expect(children.find((child) => child.content.includes('EPUB chapter missing entry'))?.content).toContain(
    'EPUB chapter missing entry: OPS/text/missing.xhtml'
  );
});

it('imports EPUB 3 MathML formulas as editable TeX', async () => {
  const math = 'xmlns="http://www.w3.org/1998/Math/MathML"';
  const filePath = await writeEpub('mathml.epub', [
    { content: 'application/epub+zip', name: 'mimetype' },
    {
      content:
        '<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
      name: 'META-INF/container.xml'
    },
    {
      content:
        '<?xml version="1.0"?><package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Math Book</dc:title></metadata><manifest><item id="one" href="text/one.xhtml" media-type="application/xhtml+xml" properties="mathml"/></manifest><spine><itemref idref="one"/></spine></package>',
      name: 'OPS/book.opf'
    },
    {
      content: `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Formulas</title></head><body><h1>Formulas</h1>`
        + `<p>Inline <math ${math} alttext="a^2"><msup><mi>a</mi><mn>2</mn></msup></math> here.</p>`
        + `<math ${math} display="block"><semantics><mfrac><mn>1</mn><mn>2</mn></mfrac><annotation encoding="application/x-tex">\\frac{1}{2}</annotation></semantics></math>`
        + `<p>Root <math ${math}><msqrt><mi>z</mi></msqrt></math>.</p>`
        + '</body></html>',
      name: 'OPS/text/one.xhtml'
    }
  ]);

  const imported = await runEpubImport(source(filePath), '2026-04-01T12:00:00.000Z');
  const content = readImportedChildren(imported.nodeId as string).map((child) => child.content).join('\n');

  expect(content).toContain('Inline $a^2$ here.');
  expect(content).toContain('$$\n\\frac{1}{2}\n$$');
  expect(content).toContain('Root $\\sqrt{z}$.');
});
