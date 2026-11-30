// @vitest-environment node
// The frozen edge library must sync whole, both ways, between desktops and a phone: no object error, settled within
// a few passes, identical inventories and identical user-visible content. See electron/sync/README-sync-tests.md.
import { copyFileSync } from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../ipc/paths.js', async () => {
  const { desktopRuntime: runtime } = await import('./syncDesktopRuntime.testSupport.js');
  return { resolveAppPaths: () => ({
    app_cache_dir: path.join(runtime.appRoot, 'cache'), app_config_dir: path.join(runtime.appRoot, 'config'),
    app_data_dir: path.join(runtime.appRoot, 'app-data'), app_log_dir: path.join(runtime.appRoot, 'logs'),
    documents_dir: path.join(runtime.appRoot, 'Documents')
  }) };
});
vi.mock('./companionLanPayloads.js', async (importOriginal) => {
  const { desktopRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  return { ...(await importOriginal<typeof import('./companionLanPayloads.js')>()), resolveDesktopHostName: () => desktopRuntime.hostName };
});
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true }, registerPlugin: vi.fn(() => ({})) }));

import { bodyPartNodeId } from '../../lib/core/database/bodyPartitionIdentity.js';
import { loadCurrentSyncNodeRecord } from '../../lib/core/sync/syncNodeGraph.js';
import { saveCompanionContentEditWithDb } from '../../src/shared/platform/companion/editing/companionContentEditing.js';
import { closeDatabaseConnection } from '../database/connection.js';
import { waitForManagedSafetySnapshotSettlements } from '../database/managedSafetySnapshots.js';
import { initializeDatabase } from '../database/migrate.js';
import { deleteNodesPermanently, flushAllDirtyNodeSyncVersions } from '../database/nodeMutations.js';
import { saveNodeReadingState } from '../database/nodeReadingState.js';
import { restoreNodesWithParents, softDeleteNodesWithParents } from '../database/nodeTrashTransitions.js';
import { createVersionedNodeSnapshot, upsertVersionedNodeSnapshot } from '../database/nodeVersionedMutations.js';
import { restoreFixture, type RestorePeer } from '../database/requestSyncRestoreRecovery.testSupport.js';
import { installSyncEdgeLibrary, settle, userContentDigest } from '../database/syncEdgeLibrary.testSupport.js';
import { AWKWARD_TEXT } from '../database/syncEdgeLibrarySeed.testSupport.js';
import { SYNC_EDGE_SOURCE_SHAPE } from '../database/syncEdgeLibrarySourceSeed.testSupport.js';

import { desktopRuntime } from './syncDesktopRuntime.testSupport.js';
import { asDesktop, mergeIntoGroup, switchDesktop } from './syncDesktopSwitch.testSupport.js';

let fixture: Awaited<ReturnType<typeof restoreFixture>> | null = null;
afterEach(async () => {
  closeDatabaseConnection();
  await waitForManagedSafetySnapshotSettlements();
  await fixture?.close();
  fixture = null;
});

/** Each case moves a whole library through three devices; locally 6–10 s, slower on shared runners. */
const EDGE_TEST = { meta: { calibratedMs: 15_000 }, timeout: 300_000 };

/** Source desktop holding the edge library, plus an empty desktop and an empty phone in the same group. */
async function edgeGroup() {
  fixture = await restoreFixture();
  const source = fixture.peer('source');
  source.sqlite.close();
  switchDesktop(path.join(fixture.root, 'app-source'), 'edge-seed-host');
  const installed = installSyncEdgeLibrary(path.join(desktopRuntime.appRoot, 'Documents'));
  initializeDatabase(undefined, { deferSearchIndex: true });
  closeDatabaseConnection();
  await waitForManagedSafetySnapshotSettlements();
  copyFileSync(installed, source.file);
  source.sqlite = new Database(source.file);
  source.join();
  return { source, desktop: fixture.peer('target'), phone: await fixture.companionPeer('observer') };
}

/** Group object errors by type and message so a failure reads as a short list. */
function summarize(failures: string[]) {
  const groups: Record<string, number> = {};
  for (const failure of failures) {
    const key = failure.replace(/^([a-z_]+)\/[^:]+:/u, '$1:');
    groups[key] = (groups[key] ?? 0) + 1;
  }
  return groups;
}

function expectSameContent(peers: RestorePeer[]) {
  const [first, ...rest] = peers.map(peer => userContentDigest(peer.sqlite));
  for (const digest of rest) expect(digest).toEqual(first);
  return first!;
}

/** The long PDF, the Readwise document and the SuperMemo import arrive as material, not only as plain nodes. */
function expectSourceMaterials(content: ReturnType<typeof userContentDigest>) {
  const nodes = Object.values(content.nodes);
  expect(content.importSources.map(row => (row as { source_kind: string; remote_provider: string | null }))).toEqual(
    expect.arrayContaining([expect.objectContaining({ source_kind: 'pdf' }),
      expect.objectContaining({ remote_provider: 'readwise' })]));
  expect(nodes.filter(node => String(node.resource_references).includes('.pdf'))).toHaveLength(1);
  for (const page of SYNC_EDGE_SOURCE_SHAPE.pdfHighlightPages) {
    expect(String(content.nodes[`edge-pdf-highlight-${page}`]!.anchor_link)).toContain(`"page":${page}`);
  }
  expect(content.readingResume).toHaveLength(1);
  expect(nodes.map(node => node.title)).toEqual(expect.arrayContaining(
    ['Edge Readwise article', 'Edge SuperMemo article', 'Edge SuperMemo card']));
}

it('delivers the whole edge library to an empty desktop and an empty phone', EDGE_TEST, async () => {
  const { source, desktop, phone } = await edgeGroup();
  const before = userContentDigest(source.sqlite);

  const result = await settle([source, desktop, phone]);

  expect(summarize(result.failures)).toEqual({});
  expect(result.settled).toBe(true);
  const after = expectSameContent([source, desktop, phone]);
  expect(after).toEqual(before);
  expect(after.nodes['edge-long']!.bytes).toBeGreaterThan(900_000);
  const parts = Object.entries(after.nodes).filter(([, node]) => node.parent_id === 'edge-oversized');
  expect(parts.map(([, node]) => node.bytes).sort()).toEqual([1_048_430, 1_048_570, 502_678].sort());
  expect(after.nodes['edge-awkward']!.content).toEqual(before.nodes['edge-awkward']!.content);
  expect(after.nodes['edge-trashed']!.trashed).toBe(1);
  expect(after.nodes['edge-restored']!.trashed).toBe(0);
  expect(after.nodes['edge-purged']).toBeUndefined();
  expect(after.reviewLog.length).toBeGreaterThan(0);
  expectSourceMaterials(after);
});

it('keeps every side\'s edits when desktops and the phone all change the library before syncing again', EDGE_TEST, async () => {
  const { source, desktop, phone } = await edgeGroup();
  expect((await settle([source, desktop, phone])).settled).toBe(true);

  const at = '2026-11-20T00:00:00.000Z';
  await asDesktop(source, () => {
    upsertVersionedNodeSnapshot({ nodeId: 'edge-awkward', parentNodeId: 'edge-root', kind: 'topic', title: 'edge-awkward',
      isTitleManual: true, content: `${AWKWARD_TEXT}\n\nEdited on source 🌍`, reveal: null, anchorLink: null,
      position: null, createdAt: at, updatedAt: at });
    saveNodeReadingState({ nodeId: 'edge-reading-active', updatedAt: at, reading: { intervalDurationMs: 86_400_000,
      intervalGrowthFactor: 1.3, lastHandledAt: at, nextAt: at, priority: 3, readingPosition: 1, repetitionCount: 2, state: 'done' } });
  });
  await asDesktop(desktop, () => {
    createVersionedNodeSnapshot({ nodeId: 'edge-new-on-desktop', parentNodeId: 'edge-wide', kind: 'topic',
      title: 'עברית 新 👩‍👩‍👧', isTitleManual: true, content: AWKWARD_TEXT, reveal: null, anchorLink: null,
      position: null, createdAt: at, updatedAt: at });
    softDeleteNodesWithParents({ nodeIds: ['edge-wide-00007', 'edge-empty'], deletedAt: at });
    flushAllDirtyNodeSyncVersions();
    restoreNodesWithParents({ nodeIds: ['edge-trashed'] });
    flushAllDirtyNodeSyncVersions();
    deleteNodesPermanently({ nodeIds: ['edge-empty'] });
    flushAllDirtyNodeSyncVersions();
  });
  const longBase = await loadCurrentSyncNodeRecord(phone.db, 'edge-long', false);
  await phone.db.transaction(db => saveCompanionContentEditWithDb(db, { nodeId: 'edge-long', baseVersionId: longBase!.version_id!,
    versionId: 'edge-long-phone-edit', content: `Edited on phone 📱\n\n${longBase!.body_text ?? ''}`, updatedAt: at }, false));

  const result = await settle([source, desktop, phone]);

  expect(summarize(result.failures)).toEqual({});
  expect(result.settled).toBe(true);
  const content = expectSameContent([source, desktop, phone]);
  expect(content.nodes['edge-new-on-desktop']).toMatchObject({ parent_id: 'edge-wide', trashed: 0 });
  expect(content.nodes['edge-wide-00007']!.trashed).toBe(1);
  expect(content.nodes['edge-trashed']!.trashed).toBe(0);
  expect(content.nodes['edge-empty']).toBeUndefined();
  expect(content.reading.find(row => (row as { node_id: string }).node_id === 'edge-reading-active')).toMatchObject({ state: 'done' });
  const text = (id: string) => String(source.sqlite.prepare('SELECT content FROM nodes WHERE id = ?').pluck().get(id));
  expect(text('edge-awkward')).toContain('Edited on source 🌍');
  expect(text('edge-long').startsWith('Edited on phone 📱')).toBe(true);
});

it('merges a joining desktop\'s own library into the group that holds the edge library', EDGE_TEST, async () => {
  const { source, desktop: joiner, phone } = await edgeGroup();
  expect((await settle([source, phone])).settled).toBe(true);
  const at = '2026-11-21T00:00:00.000Z';
  const big = `${'加入设备的长文 joiner body 🌊 '.repeat(8000)}`;
  await asDesktop(joiner, () => {
    createVersionedNodeSnapshot({ nodeId: 'edge-joiner-folder', parentNodeId: null, kind: 'folder', title: 'Joiner',
      isTitleManual: true, content: '', reveal: null, anchorLink: null, position: null, createdAt: at, updatedAt: at });
    for (const [index, content] of [AWKWARD_TEXT, big, ''].entries()) {
      createVersionedNodeSnapshot({ nodeId: `edge-joiner-${index}`, parentNodeId: 'edge-joiner-folder', kind: 'topic',
        title: `Joiner ${index}`, isTitleManual: true, content, reveal: null, anchorLink: null, position: null,
        createdAt: at, updatedAt: at });
    }
  });
  mergeIntoGroup(joiner, source);

  const result = await settle([source, joiner, phone]);

  expect(summarize(result.failures)).toEqual({});
  expect(result.settled).toBe(true);
  const content = expectSameContent([source, joiner, phone]);
  expect(content.nodes['edge-joiner-1']).toMatchObject({ parent_id: 'edge-joiner-folder', trashed: 0 });
  expect(content.nodes['edge-joiner-1']!.bytes).toBe(Buffer.byteLength(big));
  expect(content.nodes['edge-long']!.bytes).toBeGreaterThan(900_000);
  expect(content.nodes['edge-purged']).toBeUndefined();
});

/** A body as it is read: a node's own text, then its live parts in slot order, at every level. */
function readBody(peer: RestorePeer, nodeId: string): string {
  const own = String(peer.sqlite.prepare('SELECT content FROM nodes WHERE id = ?').pluck().get(nodeId) ?? '');
  const prefix = bodyPartNodeId(nodeId, 0).slice(0, -12);
  const parts = peer.sqlite.prepare(`SELECT id FROM nodes WHERE parent_id = ? AND id >= ? AND id < ?
    AND deleted_at IS NULL ORDER BY id`).pluck().all(nodeId, prefix, `${prefix}:`) as string[];
  return own + parts.map(id => readBody(peer, id)).join('');
}

function subtree(peer: RestorePeer, rootId: string): string[] {
  const children = peer.sqlite.prepare('SELECT id FROM nodes WHERE parent_id = ?').pluck().all(rootId) as string[];
  return [rootId, ...children.flatMap(child => subtree(peer, child))];
}

it('keeps a whole oversized article when a desktop that still holds it merges back after the group deleted it', EDGE_TEST, async () => {
  const { source, desktop: joiner, phone } = await edgeGroup();
  expect((await settle([source, joiner, phone])).settled).toBe(true);
  const whole = readBody(joiner, 'edge-oversized');
  expect(Buffer.byteLength(whole)).toBeGreaterThan(2_500_000);

  // The group deletes the article for good while the joiner, now on its own, still keeps it.
  const article = subtree(source, 'edge-oversized');
  await asDesktop(source, () => {
    deleteNodesPermanently({ nodeIds: article } as never);
    flushAllDirtyNodeSyncVersions();
  });
  expect((await settle([source, phone])).settled).toBe(true);
  await asDesktop(joiner, () => {}); // The joiner starts up as a desktop of its own before merging.
  mergeIntoGroup(joiner, source);

  const result = await settle([source, joiner, phone]);

  expect(summarize(result.failures)).toEqual({});
  expect(result.settled).toBe(true);
  expectSameContent([source, joiner, phone]);
  for (const peer of [source, joiner, phone]) {
    const kept = peer.sqlite.prepare("SELECT id FROM nodes WHERE title = '超限文章 Oversized article' AND deleted_at IS NULL")
      .pluck().all() as string[];
    expect(kept).toHaveLength(1);
    expect(kept[0]).not.toBe('edge-oversized');
    expect(readBody(peer, kept[0]!)).toBe(whole);
  }
});
