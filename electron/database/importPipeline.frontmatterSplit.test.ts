// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-import-pipeline-frontmatter-split-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { rebuildWorkspaceSearchIndexes } from '../../lib/core/database/workspaceSearchIndex.js';
import { createPreparedDesktopTextImport } from '../../lib/core/import/fingerprint.js';
import { joinNodeFrontmatterAndBody } from '../../lib/core/markdown/leadingFrontmatter.js';

import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { resetSeededWorkspace } from './databaseTestWorkspace.js';
import { runPreparedImport } from './importPipeline.js';
import { parseAnchorLink, readPersistedImportState } from './importPipeline.test-support.js';
import { initializeDatabase } from './migrate.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-import-pipeline-frontmatter-split-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  resetSeededWorkspace();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function importText(content: string, highlights: string[] = []) {
  const imported = runPreparedImport(createPreparedDesktopTextImport({
    content,
    fileName: 'obsidian.md',
    filePath: '/tmp/obsidian.md',
    importedAt: '2026-12-18T01:00:00.000Z',
    kind: 'markdown',
    ...(highlights.length ? { highlightSidecar: highlights.map((text) => ({ text })), sourceProfile: 'body_with_highlight_sidecar' as const } : {})
  }));
  const row = openDatabaseConnection().sqlite
    .prepare('SELECT content, frontmatter FROM nodes WHERE id = ?').get(imported.nodeId) as { content: string; frontmatter: string | null };
  return { imported, row };
}

it.each([
  ['LF', '---\ntags: [a]\naliases: x\n---\n\n# Note\n\nBody text.'],
  ['padded delimiters', '--- \ntags: [a]\n---  \n# Note\n\nBody text.']
])('moves the leading YAML of a %s note into the field and joins back byte for byte', (_name, source) => {
  const { row } = importText(source);
  expect(row.frontmatter).not.toBeNull();
  expect(row.content.startsWith('---')).toBe(false);
  expect(joinNodeFrontmatterAndBody(row.frontmatter, row.content)).toBe(source);
});

it('keeps a block above the size cap in the body and stores no field', () => {
  const source = `---\n${'k: v\n'.repeat(20000)}---\n\nBody.`;
  const { row } = importText(source);
  expect(row.frontmatter).toBeNull();
  expect(row.content.startsWith('---\n')).toBe(true);
});

it('anchors imported highlights against the body without the YAML offset', () => {
  const { imported, row } = importText('---\ntags: [a]\n---\n\n# Note\n\nAlpha sentence here.', ['Alpha sentence here.']);
  const { childRows } = readPersistedImportState(imported.sourceFingerprint, imported.nodeId);
  const locator = parseAnchorLink(childRows[0]!.anchor_link).locator!;
  expect(row.content.slice(locator.from, locator.to)).toBe('Alpha sentence here.');
});

it('indexes the YAML field so its keywords stay searchable', () => {
  const { imported } = importText('---\ntags: [zebraquartz]\n---\n\n# Note\n\nPlain body.');
  rebuildWorkspaceSearchIndexes(openDatabaseConnection().driver);
  const hit = openDatabaseConnection().sqlite
    .prepare("SELECT node_id FROM search.node_search WHERE content LIKE '%zebraquartz%'").all();
  expect(hit).toEqual([{ node_id: imported.nodeId }]);
});
