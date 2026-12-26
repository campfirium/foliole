// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-imported-anchor-edit-tests';

vi.mock('./paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));
vi.mock('./workspaceContentChangedEvents.js', () => ({ notifyWorkspaceContentChanged: vi.fn() }));
vi.mock('../mirror/mirrorSyncScheduler.js', () => ({ scheduleMirrorSync: vi.fn() }));

import { parseStoredAnchorLink } from '../../lib/core/database/anchorLinkCodec.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { drainDirtyNodeSyncVersions } from '../database/nodeSyncVersionDrain.js';
import { upsertVersionedNodeSnapshot } from '../database/nodeVersionedMutations.js';

import { handleLocalContentEditCommand } from './storageLocalContentEditCommand.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-imported-anchor-edit-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  await initializeDatabase();
});

afterEach(async () => {
  await drainDirtyNodeSyncVersions();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function nodeInput(nodeId: string, parentNodeId: string | null, content: string) {
  return {
    anchorLink: null,
    content,
    createdAt: '2026-07-25T04:30:00.000Z',
    isTitleManual: true,
    kind: 'topic' as const,
    nodeId,
    parentNodeId,
    position: 0,
    reveal: null,
    title: nodeId,
    updatedAt: '2026-07-25T04:30:00.000Z'
  };
}

function readColumn(nodeId: string, column: 'anchor_link' | 'current_version_id') {
  const row = openDatabaseConnection().sqlite.prepare(`SELECT ${column} AS value FROM nodes WHERE id = ?`).get(nodeId);
  return (row as { value: string }).value;
}

it('keeps the import markers of a highlight that a body edit moves', async () => {
  upsertVersionedNodeSnapshot(nodeInput('parent', null, 'Alpha target omega\n'));
  upsertVersionedNodeSnapshot(nodeInput('child', 'parent', 'target'));
  const stored = {
    id: 'anchor-1', kind: 'highlight', origin: 'imported', pdfMatchText: 'target',
    locator: { from: 6, originalText: 'target', to: 12 }
  };
  openDatabaseConnection().sqlite.prepare('UPDATE nodes SET anchor_link = ? WHERE id = ?')
    .run(JSON.stringify(stored), 'child');
  // The editor holds the anchor as loaded from the library and sends it back with the new position.
  const loaded = parseStoredAnchorLink(readColumn('child', 'anchor_link'))!;
  const locator = { from: 10, originalText: 'target', to: 16 };

  await handleLocalContentEditCommand({
    parent: { ...nodeInput('parent', null, 'New Alpha target omega\n'), updatedAt: '2026-07-25T04:32:00.000Z' },
    affectedAnchors: [{ nodeId: 'child', anchorLink: { ...loaded, locator }, updatedAt: '2026-07-25T04:32:00.000Z' }],
    edit: { baseVersionId: readColumn('parent', 'current_version_id'), versionId: 'ver_local' }
  }, null);

  expect(JSON.parse(readColumn('child', 'anchor_link'))).toEqual({ ...stored, locator });
});
