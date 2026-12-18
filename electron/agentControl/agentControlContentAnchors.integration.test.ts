// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createCollectionVirtualNodeFilter } from '../../lib/core/nodes/virtualNodeFilter.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { upsertVersionedNodeSnapshot } from '../database/nodeVersionedMutations.js';

import { updateAgentControlMaterial } from './agentControlMaterialMutations.js';
import { renameCollectionVirtualFolder } from './agentControlVirtualFolderLifecycle.js';
import { VIRTUAL_ROOT_NODE_ID } from './agentControlVirtualFolders.js';

let tempRoot = '';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(tempRoot, 'cache'), app_config_dir: path.join(tempRoot, 'config'),
    app_data_dir: path.join(tempRoot, 'data'), app_log_dir: path.join(tempRoot, 'logs')
  })
}));
vi.mock('../mirror/mirrorSyncScheduler.js', () => ({ scheduleMirrorSync: vi.fn() }));

const createdAt = '2026-10-01T00:00:00.000Z';
const body = 'First paragraph.\nSecond paragraph with important.\nThird paragraph.';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-agent-content-anchors-'));
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

function seedParentWithAnchors(content: string) {
  const base = { isTitleManual: true, position: null, reveal: null, createdAt, updatedAt: createdAt };
  upsertVersionedNodeSnapshot({ ...base, nodeId: 'parent', kind: 'topic', title: 'Parent', content,
    parentNodeId: null, anchorLink: null });
  const from = content.indexOf('important');
  for (const [nodeId, kind] of [['highlight', 'topic'], ['cloze', 'item']] as const) {
    upsertVersionedNodeSnapshot({ ...base, nodeId, kind, title: nodeId, content: 'important', parentNodeId: 'parent',
      anchorLink: { id: `${nodeId}-anchor`, kind: nodeId, locator: { from, originalText: 'important', to: from + 9 } } });
  }
}

function readNode(nodeId: string) {
  return openDatabaseConnection().driver.queryOne<{ anchor_link: string | null; content: string;
    current_version_id: string; updated_at: string }>(
    'SELECT anchor_link, content, current_version_id, updated_at FROM nodes WHERE id = ?', [nodeId])!;
}

function anchoredText(nodeId: string) {
  const { from, to } = JSON.parse(readNode(nodeId).anchor_link!).locator as { from: number; to: number };
  return readNode('parent').content.slice(from, to);
}

it('keeps highlight and cloze anchors on their text when Agent Control rewrites the body', () => {
  seedParentWithAnchors(body);
  const before = { highlight: readNode('highlight').current_version_id, cloze: readNode('cloze').current_version_id };

  updateAgentControlMaterial({ id: 'parent', content: `# Test heading\n${body}`, expectedUpdatedAt: createdAt });

  for (const nodeId of ['highlight', 'cloze'] as const) {
    expect(anchoredText(nodeId)).toBe('important');
    expect(readNode(nodeId).current_version_id).not.toBe(before[nodeId]);
  }
});

it('leaves the body and member anchors alone when a collection rename rewrites the YAML field', () => {
  seedParentWithAnchors(body);
  openDatabaseConnection().driver.execute('UPDATE nodes SET frontmatter = ? WHERE id = ?',
    ['---\ncollections:\n  - Old\n---\n', 'parent']);
  upsertVersionedNodeSnapshot({ nodeId: 'collection', kind: 'folder', title: 'Old', content: '', isTitleManual: true,
    parentNodeId: VIRTUAL_ROOT_NODE_ID, position: null, anchorLink: null, reveal: null, createdAt, updatedAt: createdAt,
    virtualFilter: createCollectionVirtualNodeFilter('Old') });
  const before = { cloze: readNode('cloze'), highlight: readNode('highlight') };

  const result = renameCollectionVirtualFolder({ id: 'collection', title: 'A longer name', expectedUpdatedAt: createdAt });

  expect(readNode('parent').content).toBe(body);
  expect(result.anchorUpdates).toEqual([]);
  expect({ cloze: readNode('cloze'), highlight: readNode('highlight') }).toEqual(before);
});
