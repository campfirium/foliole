// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { loadNodeBodyResolution } from '../../lib/core/database/nodeBodyResolution.js';
import { loadTopicTextBodiesWithDriver } from '../../lib/core/database/topicTextBodiesWithDriver.js';
import { loadTopicTextStateWithDriver } from '../../lib/core/database/topicTextStateWithDriver.js';
import { createCollectionVirtualNodeFilter } from '../../lib/core/nodes/virtualNodeFilter.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { upsertVersionedNodeSnapshot } from '../database/nodeVersionedMutations.js';
import { handleLocalContentEditCommand } from '../ipc/storageLocalContentEditCommand.js';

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
vi.mock('../ipc/workspaceContentChangedEvents.js', () => ({ notifyWorkspaceContentChanged: vi.fn() }));
vi.mock('../mirror/mirrorSyncScheduler.js', () => ({ scheduleMirrorSync: vi.fn() }));

const createdAt = '2026-10-01T00:00:00.000Z';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-agent-editor-handoff-'));
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

function seed(nodeId: string, content: string, extra: { kind?: 'item' | 'topic'; reveal?: string } = {}) {
  upsertVersionedNodeSnapshot({ nodeId, kind: extra.kind ?? 'topic', title: nodeId, content, isTitleManual: true,
    parentNodeId: null, position: null, anchorLink: null, reveal: extra.reveal ?? null, createdAt, updatedAt: createdAt });
}

/** What the desktop editor holds after loading the node from the library. */
function openInEditor(nodeId: string) {
  const { driver } = openDatabaseConnection();
  const row = driver.queryOne<{ content: string; current_version_id: string | null; kind: 'item' | 'topic';
    reveal: string | null; title: string; updated_at: string }>(
    'SELECT content, current_version_id, kind, reveal, title, updated_at FROM nodes WHERE id = ?', [nodeId])!;
  return { ...row, content: loadNodeBodyResolution(driver, nodeId)!.content! };
}

function saveFromEditor(nodeId: string, opened: ReturnType<typeof openInEditor>, content: string) {
  return handleLocalContentEditCommand({
    parent: { nodeId, kind: opened.kind, title: opened.title, content, parentNodeId: null, position: null,
      isTitleManual: true, anchorLink: null, reveal: opened.reveal, createdAt, updatedAt: new Date().toISOString() },
    affectedAnchors: [],
    edit: { baseVersionId: opened.current_version_id!, baseContent: opened.content, versionId: `v_${randomUUID()}` }
  }, null);
}

it('saves an editor change made after an Agent Control content rewrite', async () => {
  seed('topic', 'Original\n');
  updateAgentControlMaterial({ id: 'topic', content: 'Agent\n', expectedUpdatedAt: openInEditor('topic').updated_at });

  await saveFromEditor('topic', openInEditor('topic'), 'Agent\ntyped\n');

  expect(openInEditor('topic').content).toBe('Agent\ntyped\n');
});

it('does not let a draft that predates the Agent Control rewrite silently replace it', async () => {
  seed('topic', 'first\n\nlast\n');
  const opened = openInEditor('topic');
  updateAgentControlMaterial({ id: 'topic', content: 'first by agent\n\nlast\n', expectedUpdatedAt: opened.updated_at });

  await saveFromEditor('topic', opened, 'first\n\nlast typed\n');

  // Concurrent Topic text follows the sync rule: one body stays current and the other remains recoverable.
  const { driver } = openDatabaseConnection();
  const alternatives = loadTopicTextBodiesWithDriver(driver, 'topic', loadTopicTextStateWithDriver(driver, 'topic'));
  expect([openInEditor('topic').content, ...alternatives.map((entry) => entry.text)].sort())
    .toEqual(['first\n\nlast typed\n', 'first by agent\n\nlast\n']);
});

it('keeps an Agent Control answer change through a later question edit', async () => {
  seed('card', 'Question\n', { kind: 'item', reveal: 'Old answer' });
  updateAgentControlMaterial({ id: 'card', reveal: 'Agent answer', expectedUpdatedAt: openInEditor('card').updated_at });

  await saveFromEditor('card', openInEditor('card'), 'Question typed\n');

  expect(openInEditor('card')).toMatchObject({ content: 'Question typed\n', reveal: 'Agent answer' });
});

it('saves an editor change after an Agent Control collection rename rewrote the topic', async () => {
  seed('member', 'Body\n');
  openDatabaseConnection().driver.execute('UPDATE nodes SET frontmatter = ? WHERE id = ?',
    ['---\ncollections:\n  - Old\n---\n', 'member']);
  upsertVersionedNodeSnapshot({ nodeId: 'collection', kind: 'folder', title: 'Old', content: '', isTitleManual: true,
    parentNodeId: VIRTUAL_ROOT_NODE_ID, position: null, anchorLink: null, reveal: null, createdAt, updatedAt: createdAt,
    virtualFilter: createCollectionVirtualNodeFilter('Old') });
  renameCollectionVirtualFolder({ id: 'collection', title: 'New', expectedUpdatedAt: createdAt });
  const opened = openInEditor('member');
  expect(opened.content).toBe('Body\n');

  await saveFromEditor('member', opened, `${opened.content}typed\n`);

  expect(openInEditor('member').content).toBe(`${opened.content}typed\n`);
  expect(openDatabaseConnection().driver.queryOne('SELECT frontmatter FROM nodes WHERE id = ?', ['member']))
    .toEqual({ frontmatter: '---\ncollections:\n  - "New"\n---\n' });
});
