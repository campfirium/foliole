// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-import-pipeline-readwise-update-tests';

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

import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { runPreparedImport } from './importPipeline.js';
import { initializeDatabase } from './migrate.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-import-pipeline-readwise-update-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function readPersistedImportState(sourceFingerprint: string, nodeId: string | null) {
  const connection = openDatabaseConnection();
  const runRows = connection.sqlite
    .prepare(
      `SELECT duplicate_semantic, result_status, node_id, degraded_reason
       FROM import_runs
       WHERE source_fingerprint = ?
       ORDER BY imported_at ASC`
    )
    .all(sourceFingerprint);
  const nodeRow = nodeId
    ? connection.sqlite.prepare(`SELECT n.parent_id, n.title, ${buildNodeBodyContentSql()} AS content
      FROM nodes n LEFT JOIN content_blob_data cbd ON cbd.hash=n.body_blob_hash WHERE n.id = ?`).get(nodeId)
    : undefined;
  const childRows = nodeId
    ? connection.sqlite
        .prepare(`SELECT n.parent_id, n.title, ${buildNodeBodyContentSql()} AS content, n.anchor_link
          FROM nodes n LEFT JOIN content_blob_data cbd ON cbd.hash=n.body_blob_hash
          WHERE n.parent_id = ? ORDER BY n.created_at ASC`)
        .all(nodeId) as Array<{ anchor_link: string | null; content: string; parent_id: string; title: string }>
    : [];

  return { childRows, nodeRow, runRows };
}

function createReadwiseImport(content: string, highlights: string[], importedAt: string) {
  return createPreparedDesktopTextImport({
    content,
    fileName: 'readwise.md',
    filePath: '/tmp/readwise.md',
    highlightSidecar: highlights.map((text) => ({ text })),
    importedAt,
    kind: 'markdown',
    sourceProfile: 'body_with_highlight_sidecar'
  });
}

function parseAnchorLink(value: string | null) {
  return JSON.parse(value ?? '{}') as {
    id: string;
    kind: string;
    locator?: { from: number; originalText: string; to: number };
  };
}

function expectUpdatedReadwiseParentBody(nodeRow: unknown) {
  expect(nodeRow).toEqual({
    content: [
      '# Article',
      '',
      'Alpha sentence.',
      '',
      'Beta sentence.'
    ].join('\n'),
    parent_id: 'special-inbox',
    title: 'Article'
  });
}

function expectUpdatedReadwiseChildren(childRows: Array<{ anchor_link: string | null; content: string; parent_id: string; title: string }>, nodeId: string | null) {
  const firstAnchorLink = parseAnchorLink(childRows[0]!.anchor_link ?? '');
  const secondAnchorLink = parseAnchorLink(childRows[1]!.anchor_link ?? '');
  expect(childRows.map((row) => ({
    anchorLink: row.anchor_link ? parseAnchorLink(row.anchor_link) : null,
    content: row.content,
    parent_id: row.parent_id,
    title: row.title
  }))).toEqual([
    {
      anchorLink: expect.objectContaining({
        id: firstAnchorLink.id,
        kind: 'highlight',
        locator: expect.objectContaining({ originalText: 'Alpha sentence.' })
      }),
      content: 'Alpha sentence.',
      parent_id: nodeId,
      title: 'Alpha sentence.'
    },
    {
      anchorLink: expect.objectContaining({
        id: secondAnchorLink.id,
        kind: 'highlight',
        locator: expect.objectContaining({ originalText: 'Beta sentence.' })
      }),
      content: 'Beta sentence.',
      parent_id: nodeId,
      title: 'Beta sentence.'
    },
    {
      anchorLink: { id: expect.stringMatching(/^imported-highlight-/), kind: 'highlight', origin: 'imported' },
      content: 'Gamma missing.',
      parent_id: nodeId,
      title: 'Gamma missing.'
    }
  ]);
}

it('preserves the existing readwise parent body while appending only newly anchored highlights on update', () => {
  const first = runPreparedImport(
    createReadwiseImport(['# Article', '', 'Alpha sentence.', '', 'Beta sentence.'].join('\n'), ['Alpha sentence.'], '2026-03-26T02:00:00.000Z')
  );
  const updated = runPreparedImport(
    createReadwiseImport(
      ['# Article', '', 'Totally replaced upstream body.', '', 'Beta sentence.'].join('\n'),
      ['Alpha sentence.', 'Beta sentence.', 'Gamma missing.'],
      '2026-03-26T02:05:00.000Z'
    )
  );
  const { childRows, nodeRow, runRows } = readPersistedImportState(updated.sourceFingerprint, updated.nodeId);

  expect(updated.nodeId).toBe(first.nodeId);
  expectUpdatedReadwiseParentBody(nodeRow);
  expectUpdatedReadwiseChildren(childRows, updated.nodeId);
  expect(runRows).toEqual([
    {
      degraded_reason: null,
      duplicate_semantic: 'new',
      node_id: updated.nodeId,
      result_status: 'imported'
    },
    {
      degraded_reason: 'Controlled context degraded: 2 unmatched sidecar highlight(s)',
      duplicate_semantic: 'updated',
      node_id: updated.nodeId,
      result_status: 'degraded'
    }
  ]);
});

it('refreshes readwise frontmatter metadata without replacing the edited parent body', () => {
  const first = runPreparedImport(
    createReadwiseImport(
      ['---', 'author: [[waudero]]', '---', '', '# Article', '', 'Kept local body.'].join('\n'),
      ['Kept local body.'],
      '2026-03-26T02:00:00.000Z'
    )
  );
  const updated = runPreparedImport(
    createReadwiseImport(
      [
        '---',
        'author: [[waudero]]',
        'full_title: Lists Twitter List: January 17',
        'category: #articles',
        'summary: Tweets from 卡尔的AI沃茨, and 宝玉.',
        'url: https://twitter.com/i/lists/1869949878283186480?ts=1737155739.175127',
        '---',
        '',
        '# Article',
        '',
        'Upstream body replacement should not overwrite the parent.'
      ].join('\n'),
      ['Kept local body.'],
      '2026-03-26T02:05:00.000Z'
    )
  );

  const { childRows, nodeRow } = readPersistedImportState(updated.sourceFingerprint, updated.nodeId);

  expect(updated.nodeId).toBe(first.nodeId);
  expect(openDatabaseConnection().sqlite.prepare('SELECT frontmatter FROM nodes WHERE id = ?').get(updated.nodeId)).toEqual({
    frontmatter: [
      '---',
      'author: [[waudero]]',
      'full_title: Lists Twitter List: January 17',
      'category: #articles',
      'summary: Tweets from 卡尔的AI沃茨, and 宝玉.',
      'url: https://twitter.com/i/lists/1869949878283186480?ts=1737155739.175127',
      '---',
      ''
    ].join('\n')
  });
  expect(nodeRow).toMatchObject({ content: ['', '# Article', '', 'Kept local body.'].join('\n'), title: 'Article' });
  const anchorLink = parseAnchorLink(childRows[0]!.anchor_link);
  const content = (nodeRow as { content: string }).content;
  expect(anchorLink.locator).toMatchObject({ originalText: 'Kept local body.' });
  expect(anchorLink.locator ? content.slice(anchorLink.locator.from, anchorLink.locator.to) : null).toBe('Kept local body.');
});

it('refreshes only the source keys of a Readwise topic and keeps the keys the user added', () => {
  const readField = (nodeId: string) => openDatabaseConnection().driver.queryOne<{
    body_blob_hash: string; frontmatter: string | null }>(
    'SELECT body_blob_hash, frontmatter FROM nodes WHERE id = ?', [nodeId])!;
  const body = '# Article\n\nAlpha sentence.';
  const first = runPreparedImport(createReadwiseImport(
    `---\nauthor: Old\ntags:\n  - a\n---\n${body}`, ['Alpha sentence.'], '2026-03-24T00:00:00.000Z'));
  const nodeId = first.nodeId!;
  openDatabaseConnection().driver.execute('UPDATE nodes SET frontmatter = ? WHERE id = ?',
    ['---\nauthor: Old\nrating: 5\ntags:\n  - a\n---\n', nodeId]);
  const before = readField(nodeId);

  runPreparedImport(createReadwiseImport(
    `---\nauthor: New\ntags:\n  - b\n---\n${body}`, ['Alpha sentence.'], '2026-03-25T00:00:00.000Z'));

  expect(readField(nodeId)).toEqual({
    body_blob_hash: before.body_blob_hash,
    frontmatter: '---\nauthor: New\nrating: 5\ntags:\n  - b\n---\n'
  });
});
