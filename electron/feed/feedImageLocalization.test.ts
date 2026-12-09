// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const fixture = { root: '' };
vi.mock('../ipc/paths.js', () => ({ resolveAppPaths: () => ({
  app_data_dir: path.join(fixture.root, 'data'), app_config_dir: path.join(fixture.root, 'config'),
  app_cache_dir: path.join(fixture.root, 'cache'), app_log_dir: path.join(fixture.root, 'logs')
}) }));
vi.mock('../ipc/workspaceContentChangedEvents.js', () => ({ notifyWorkspaceContentChanged: vi.fn() }));
vi.mock('../mirror/mirrorSyncScheduler.js', () => ({ scheduleMirrorSync: vi.fn() }));

import { loadNodeBodyResolution } from '../../lib/core/database/nodeBodyResolution.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { upsertNodeSnapshot } from '../database/nodeMutations.js';
import { flushNodeSyncVersion } from '../database/nodeSyncVersions.js';
import { alignCreatedTextAnchor } from '../ipc/createNodeAnchorCheck.js';
import { notifyWorkspaceContentChanged } from '../ipc/workspaceContentChangedEvents.js';

import { localizeSavedFeedTopicImages } from './feedImageLocalization.js';

const REMOTE = '![pic](https://example.test/a.png)';
const LOCAL = '![pic](asset://' + 'a'.repeat(64) + '.png)';
const reference = { storage_key: 'a'.repeat(64) + '.png', role: 'image' as const, original_name: 'a.png' };
const body = `Intro line.\n\n${REMOTE}\n\nTarget one.\n\nSecond ${REMOTE} target two.\n`;
const localizedBody = body.replaceAll(REMOTE, LOCAL);
const localize = async (markdown: string) => ({ text: markdown.replaceAll(REMOTE, LOCAL),
  imageSources: { [reference.storage_key]: 'https://example.test/a.png' }, resourceReferences: [reference] });

function seed() {
  const at = (needle: string) => ({ from: body.indexOf(needle), to: body.indexOf(needle) + needle.length, originalText: needle });
  upsertNodeSnapshot({ nodeId: 'post', parentNodeId: null, kind: 'topic', title: 'post', content: body, position: 0,
    anchorLink: null, reveal: null, isTitleManual: true, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z' });
  flushNodeSyncVersion('post');
  ['Target one.', 'target two.'].forEach((text, index) => {
    upsertNodeSnapshot({ nodeId: `child${index}`, parentNodeId: 'post', kind: 'topic', title: text, content: text, position: index,
      anchorLink: { id: `a${index}`, kind: 'highlight', locator: at(text) }, reveal: null, isTitleManual: true,
      createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z' });
    flushNodeSyncVersion(`child${index}`);
  });
}
const driver = () => openDatabaseConnection().driver;
const version = (id: string) => driver().queryOne<{ current_version_id: string }>('SELECT current_version_id FROM nodes WHERE id = ?', [id])!.current_version_id;
const anchorText = (id: string) => {
  const locator = JSON.parse(driver().queryOne<{ anchor_link: string }>('SELECT anchor_link FROM nodes WHERE id = ?', [id])!.anchor_link).locator;
  const content = (loadNodeBodyResolution(driver(), 'post') as { content: string }).content;
  return content.slice(locator.from, locator.to) === locator.originalText ? locator.originalText : `MISPLACED:${content.slice(locator.from, locator.to)}`;
};

beforeEach(async () => {
  vi.clearAllMocks();
  fixture.root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-localize-'));
  initializeDatabase();
  seed();
});
afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(fixture.root, { recursive: true, force: true });
});

it('swaps remote images for local ones, keeps every anchor on its text and advances parent and child versions', async () => {
  const before = ['post', 'child0', 'child1'].map(version);
  expect((await localizeSavedFeedTopicImages('post', localize)).status).toBe('applied');
  expect((loadNodeBodyResolution(driver(), 'post') as { content: string }).content).toBe(localizedBody);
  expect(anchorText('child0')).toBe('Target one.');
  expect(anchorText('child1')).toBe('target two.');
  expect(['post', 'child0', 'child1'].map(version).map((value, index) => value !== before[index])).toEqual([true, true, true]);
  const row = driver().queryOne<{ resource_references: string; image_sources: string }>('SELECT resource_references, image_sources FROM nodes WHERE id = ?', ['post'])!;
  expect(JSON.parse(row.resource_references)).toEqual([reference]);
  expect(JSON.parse(row.image_sources)).toEqual({ [reference.storage_key]: 'https://example.test/a.png' });
  expect(vi.mocked(notifyWorkspaceContentChanged)).toHaveBeenCalledTimes(1);
});

it('leaves a Topic held open in an editor alone and does not retry', async () => {
  driver().execute(`INSERT INTO node_version_local_holds (hold_id, object_id, version_id, created_at) VALUES ('h', 'post', ?, 'now')`, [version('post')]);
  const download = vi.fn(localize);
  expect((await localizeSavedFeedTopicImages('post', download)).status).toBe('skipped_editing');
  expect(download).not.toHaveBeenCalled();
  expect((loadNodeBodyResolution(driver(), 'post') as { content: string }).content).toBe(body);
});

it('skips when the user starts editing while images download', async () => {
  const slow = async (markdown: string) => {
    driver().execute(`INSERT INTO node_version_local_holds (hold_id, object_id, version_id, created_at) VALUES ('h', 'post', ?, 'now')`, [version('post')]);
    return localize(markdown);
  };
  expect((await localizeSavedFeedTopicImages('post', slow)).status).toBe('skipped_editing');
  expect((loadNodeBodyResolution(driver(), 'post') as { content: string }).content).toBe(body);
});

it('places a new anchor computed on the old text at the right text after the swap, and refuses text that is gone', async () => {
  await localizeSavedFeedTopicImages('post', localize);
  const stale = { from: body.indexOf('Target one.'), to: body.indexOf('Target one.') + 11, originalText: 'Target one.' };
  const aligned = alignCreatedTextAnchor(driver(), 'post', { id: 'x', kind: 'highlight', locator: stale });
  const locator = (aligned!.locator as typeof stale);
  expect(localizedBody.slice(locator.from, locator.to)).toBe('Target one.');
  expect(() => alignCreatedTextAnchor(driver(), 'post', { id: 'y', kind: 'cloze', locator: { ...stale, originalText: 'Not here.' } })).toThrow('anchor_text_not_found');
});
