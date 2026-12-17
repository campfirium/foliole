// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-zip-import-tests';

vi.mock('./paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { buildNodeBodyContentSql } from '../../lib/core/database/nodeBodySql.js';
import { listNodeAttachments } from '../database/attachments.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { createTestZip } from './testZipBuilder.js';
import { runZipImport } from './zipImport.js';

const png = (seed: number) => Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, seed]);
const options = { highlightPolicy: 'reference_only' as const, sourceTrackingMode: 'untracked' as const,
  titleStrategy: 'file_name' as const };
let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-zip-import-test-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function writeZip(entries: Parameters<typeof createTestZip>[0]) {
  const zipPath = path.join(tempRoot, 'book.zip');
  await fs.writeFile(zipPath, createTestZip(entries));
  return zipPath;
}

function readContent(nodeId: string) {
  return (openDatabaseConnection().sqlite
    .prepare(`SELECT ${buildNodeBodyContentSql('n')} AS content FROM nodes n
      LEFT JOIN content_blob_data cbd ON cbd.hash = n.body_blob_hash WHERE n.id = ?`)
    .get(nodeId) as { content: string }).content;
}

const topicCount = () => (openDatabaseConnection().sqlite
  .prepare('SELECT COUNT(*) AS count FROM import_sources').get() as { count: number }).count;

it('imports each Markdown file with the images its relative paths name inside the package', async () => {
  // Present on disk next to the package, but not part of it.
  await fs.writeFile(path.join(tempRoot, 'outside.png'), png(9));
  const zipPath = await writeZip([
    { name: 'book/one.md', content: '![A](images/a%20b.png)\n\n<img src="images/c.png" alt="C">', compression: 'deflate' },
    { name: 'book/two.md', content: '![Up](../shared/d.png)\n\n![Out](../../outside.png)\n\n![Deep](a.png)' },
    { name: 'book/images/a b.png', content: png(1), compression: 'deflate' },
    { name: 'book/images/c.png', content: png(2) },
    { name: 'book/images/a.png', content: png(3) },
    { name: 'shared/d.png', content: png(4) },
    { name: '__MACOSX/book/._one.md', content: 'metadata' },
    { name: 'book/._two.md', content: 'metadata' }
  ]);

  const [one, two] = await runZipImport(zipPath, options);

  expect(topicCount()).toBe(2);
  expect(one!.sourceName).toBe('one.md');
  expect(one!.resultStatus).toBe('imported');
  expect(readContent(one!.nodeId!)).toMatch(/^!\[A\]\(asset:\/\/[a-f0-9]{64}\.png\)\n\n!\[C\]\(asset:\/\/[a-f0-9]{64}\.png\)$/);
  expect(listNodeAttachments(one!.nodeId!).map(link => link.attachment.originalName).sort())
    .toEqual(['a b.png', 'c.png']);
  const second = readContent(two!.nodeId!);
  expect(second).toMatch(/^!\[Up\]\(asset:/);
  expect(second).toContain('![Out](../../outside.png)');
  expect(second).toContain('![Deep](a.png)');
  expect(two!.degradedReason).toContain('Missing local image: ../../outside.png');
  expect(two!.degradedReason).toContain('Missing local image: a.png');
});

it('imports nothing from a package that is damaged or has no Markdown file', async () => {
  const broken = createTestZip([
    { name: 'ok.md', content: 'fine' },
    { name: 'zz.md', content: '![x](x.png)' },
    { name: 'x.png', content: png(5) }
  ]);
  broken[broken.indexOf(png(5)) + 8] = 6;
  const zipPath = path.join(tempRoot, 'broken.zip');
  await fs.writeFile(zipPath, broken);

  await expect(runZipImport(zipPath, options)).rejects.toThrow('ZIP import failed: ZIP size or checksum mismatch');
  await expect(runZipImport(await writeZip([{ name: 'x.png', content: png(7) }]), options))
    .rejects.toThrow('ZIP import failed: the package has no Markdown or HTML file');
  expect(topicCount()).toBe(0);
});

it('reads unflagged package names from Chinese Windows and from macOS archivers', async () => {
  // GBK bytes for 图片, which are also valid UTF-8.
  const gbkName = Buffer.from([0xcd, 0xbc, 0xc6, 0xac]);
  const windows = createTestZip([{ name: 'n.md', content: '![图](图片.png)' }, { name: 'AAAA.png', content: png(8) }]);
  for (let at = windows.indexOf('AAAA'); at >= 0; at = windows.indexOf('AAAA', at + 1)) gbkName.copy(windows, at);
  const mac = createTestZip([{ name: 'm.md', content: '![é](é.png)' }, { name: 'é.png', content: png(9) }]);
  const central = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
  for (let at = mac.indexOf(central); at >= 0; at = mac.indexOf(central, at + 1)) mac[at + 5] = 3;

  for (const [fileName, archive] of [['windows.zip', windows], ['mac.zip', mac]] as const) {
    const zipPath = path.join(tempRoot, fileName);
    await fs.writeFile(zipPath, archive);
    const [note] = await runZipImport(zipPath, options);
    expect(readContent(note!.nodeId!)).toMatch(/^!\[[图é]\]\(asset:/);
  }
});

it('rolls back every topic when writing a later one fails', async () => {
  openDatabaseConnection().sqlite.exec(`CREATE TEMP TRIGGER fail_second BEFORE INSERT ON nodes
    WHEN NEW.title = 'two' BEGIN SELECT RAISE(ABORT, 'second note refused'); END`);
  const zipPath = await writeZip([{ name: 'one.md', content: 'First' }, { name: 'two.md', content: 'Second' }]);

  await expect(runZipImport(zipPath, options)).rejects.toThrow('second note refused');

  expect(topicCount()).toBe(0);
  expect(openDatabaseConnection().sqlite.prepare("SELECT COUNT(*) AS count FROM nodes WHERE title IN ('one', 'two')")
    .get()).toEqual({ count: 0 });
});

it('imports a saved web page with its image folder and formulas as one Topic', async () => {
  const page = '<!doctype html><html><head><title>Paper</title></head><body><nav><a href="#S1">1 Intro</a></nav>'
    + '<p>Energy <math alttext="E=mc^2"><mi>E</mi></math>.</p><img src="Paper_files/fig%201.png" alt="Fig">'
    + '<iframe src="Paper_files/frame.html"></iframe></body></html>';
  const zipPath = await writeZip([
    { name: 'Paper.html', content: page, compression: 'deflate' },
    { name: 'Paper_files/fig 1.png', content: png(5) },
    { name: 'Paper_files/frame.html', content: '<html><body><p>Advert</p></body></html>' }
  ]);

  const records = await runZipImport(zipPath, options);

  expect(records.map(record => record.sourceName)).toEqual(['Paper.html']);
  const content = readContent(records[0]!.nodeId!);
  expect(content).toMatch(/^Energy \$E=mc\^2\$\.\n\n!\[Fig\]\(asset:\/\/[a-f0-9]{64}\.png\)/);
  expect(content).not.toContain('1 Intro');
  expect(listNodeAttachments(records[0]!.nodeId!).map(link => link.attachment.originalName)).toEqual(['fig 1.png']);
});
