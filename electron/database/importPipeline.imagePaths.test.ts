// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-import-image-paths-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { buildNodeBodyContentSql } from '../../lib/core/database/nodeBodySql.js';
import { createPreparedDesktopTextImport } from '../../lib/core/import/fingerprint.js';

import { listNodeAttachments } from './attachments.js';
import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { runPreparedImport } from './importPipeline.js';
import { initializeDatabase } from './migrate.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-import-image-paths-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

it('reads file URLs, backslashes, query suffixes and a unique bare embed name', async () => {
  const sourceRoot = await fs.mkdtemp(path.join(tempRoot, 'markdown-paths-'));
  const imageRoot = path.join(sourceRoot, 'assets', 'deep');
  await fs.mkdir(imageRoot, { recursive: true });
  await fs.mkdir(path.join(sourceRoot, 'other'));
  const png = (seed: number) => Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, seed]);
  const names = ['file url.png', 'slash.png', 'query.png', 'bare.png', 'twice.png'];
  await Promise.all(names.map((name, index) => fs.writeFile(path.join(imageRoot, name), png(20 + index))));
  await fs.writeFile(path.join(sourceRoot, 'other', 'twice.png'), png(30));
  const imported = runPreparedImport(createPreparedDesktopTextImport({
    content: [
      `![Url](${pathToFileURL(path.join(imageRoot, 'file url.png')).href})`,
      '![Slash](assets\\deep\\slash.png)',
      '<img src="assets/deep/query.png?raw=true" alt="Query">',
      '![[bare.png]]',
      '![[twice.png]]'
    ].join('\n\n'),
    degradedReason: null, fileName: 'paths.md', filePath: path.join(sourceRoot, 'paths.md'),
    importedAt: '2026-11-29T00:00:00.000Z', kind: 'markdown'
  }));
  const nodeId = imported.nodeId as string;
  const { content } = openDatabaseConnection().sqlite
    .prepare(`SELECT ${buildNodeBodyContentSql('n')} AS content FROM nodes n
      LEFT JOIN content_blob_data cbd ON cbd.hash = n.body_blob_hash WHERE n.id = ?`)
    .get(nodeId) as { content: string };
  const blocks = content.split('\n\n');

  expect(blocks).toHaveLength(5);
  for (const [index, alt] of ['Url', 'Slash', 'Query', 'bare'].entries()) {
    expect(blocks[index]).toMatch(new RegExp(`^!\\[${alt}\\]\\(asset://[a-f0-9]{64}\\.png\\)$`));
  }
  expect(blocks[4]).toBe('![[twice.png]]');
  expect(imported.degradedReason).toContain(`Ambiguous local image name: ${path.join(sourceRoot, 'twice.png')}`);
  expect(listNodeAttachments(nodeId).map(link => link.attachment.originalName).sort())
    .toEqual(['bare.png', 'file url.png', 'query.png', 'slash.png']);
});
