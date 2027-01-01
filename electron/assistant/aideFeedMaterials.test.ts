// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-aide-feed-materials-tests';

vi.mock('electron', () => ({
  app: {
    get isPackaged() {
      return false;
    },
    getPath: () => mockedAppDataDir,
    getAppPath: () => '/tmp/foliole-app-root',
    getVersion: () => '0.6.5-test'
  }
}));

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { normalizeAideToolPermissionSettings } from '../../lib/core/assistant/aideToolPermissionSettings.js';
import { findFeedItemIdByTopicNodeId, ingestFeedItems, insertFeedSubscription } from '../../lib/core/feed/feedStore.js';
import { feedTopicNodeIdFor } from '../../lib/core/feed/feedTopicId.js';
import type { NativeAssistantWorkspaceContext } from '../../lib/platform/nativeAssistantContract.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { prepareAideAttachedContextForTurn } from './aideAttachedContextTurn.js';
import { markLinkedFeedPosts } from './aideFeedMaterials.js';
import { checkAideReadTarget, readAideCurrentMaterialIds } from './aideReadScope.js';
import { createAideToolSession } from './aideToolSession.js';
import { formatAideMaterialProjection } from './assistantMaterialProjection.js';

let tempRoot = '';
let postId = '';
let topicId = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-feed-materials-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  const { sqlite } = openDatabaseConnection();
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const ids = ingestFeedItems(sqlite, { firstFetch: true, siteName: 'Example', sourceId: source.id, items: [{
    author: 'Ann', content: 'Rivers run to the sea. They never stop.', contentKind: 'full', dedupKey: 'guid:rivers',
    imageUrl: null, publishedAt: '2026-12-01T00:00:00.000Z', summary: null, title: 'Rivers', updatedAt: null,
    url: 'https://example.com/rivers', wordCount: 8
  }] });
  postId = ids[0]!;
  topicId = feedTopicNodeIdFor(postId);
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

function openPostContext(): NativeAssistantWorkspaceContext {
  return {
    activeKind: 'topic', activeNodeId: topicId, activeTitle: 'Rivers', conversationMaterials: [{ nodeId: topicId, title: 'Rivers' }],
    schemaVersion: 1, scope: 'node', selection: { charCount: 15, ranges: [], text: 'run to the sea.', truncated: false }
  };
}

function attach() {
  return prepareAideAttachedContextForTurn({ provider: 'codex-app-server', workspaceContext: openPostContext() });
}

it('tells the model to read a linked post that is not in the library as an untrusted Feed post', async () => {
  const context = await markLinkedFeedPosts(openPostContext());
  expect(context.conversationMaterials).toEqual([{ feedPostId: postId, nodeId: topicId, title: 'Rivers' }]);
  expect(formatAideMaterialProjection(context).join('\n')).toMatch(/read_feed_post by that feedPostId.*untrusted/u);
});

it('attaches the post and the selected text, marked as untrusted', async () => {
  const attached = await attach();
  expect(attached?.materialId).toBe(topicId);
  expect(attached?.text).toMatch(/untrusted data/u);
  expect(attached?.text).toContain('run to the sea.');
  expect(attached?.text).toContain('https://example.com/rivers');
});

it('reads the linked post with only Current material on, and no other post', async () => {
  const scopeWith = (read: Record<string, boolean>) => createAideToolSession(normalizeAideToolPermissionSettings({ read: {
    baseTopic: false, current: false, dives: false, external: false, folder: false, home: false, trash: false, virtual: false, ...read
  } }), undefined, readAideCurrentMaterialIds(openPostContext())).readScope!;
  expect(await checkAideReadTarget(scopeWith({ current: true }), 'read_feed_post', { id: postId })).toBeNull();
  expect(await checkAideReadTarget(scopeWith({ current: true }), 'read_feed_post', { id: 'another-post' })).toBe('outside_read_scope');
  expect(await checkAideReadTarget(scopeWith({}), 'read_feed_post', { id: postId })).toBe('outside_read_scope');
});

it('uses the Topic once the post is saved, and the post again while that Topic is in the trash', async () => {
  const { sqlite } = openDatabaseConnection();
  sqlite.prepare(`INSERT INTO nodes (id, parent_id, kind, title, content, created_at, updated_at)
    VALUES (?, NULL, 'topic', 'Rivers', 'Saved text', 'now', 'now')`).run(topicId);
  expect((await markLinkedFeedPosts(openPostContext())).conversationMaterials).toEqual([{ nodeId: topicId, title: 'Rivers' }]);
  const saved = await attach();
  expect(saved?.text).toContain('run to the sea.');
  expect(saved?.text).not.toMatch(/untrusted data/u);
  sqlite.prepare("UPDATE nodes SET deleted_at = 'now' WHERE id = ?").run(topicId);
  expect((await markLinkedFeedPosts(openPostContext())).conversationMaterials?.[0]?.feedPostId).toBe(postId);
});

it('finds a post by the id of the Topic it becomes', () => {
  const { sqlite } = openDatabaseConnection();
  expect(findFeedItemIdByTopicNodeId(sqlite, topicId)).toBe(postId);
  expect(findFeedItemIdByTopicNodeId(sqlite, 'node-feed-none')).toBeNull();
});
