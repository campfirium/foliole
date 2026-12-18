// @vitest-environment node
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';

import type { UpsertNodeSnapshotInput } from '../../lib/core/database/nodeMutationPayloads.js';
import { softDeleteNodes, upsertNodeSnapshot, updateNodeAnchorLinks } from '../../lib/core/database/nodeMutations.js';
import { applyConvergentSyncNodesWithDbPort } from '../../lib/core/sync/syncNodeConvergence.js';
import { loadCurrentSyncNodeRecord } from '../../lib/core/sync/syncNodeGraph.js';
import { isIncomingLocalAnchorRepair } from '../../lib/core/sync/syncNodeLocalAnchorRepair.js';
import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

import { flushNodeSyncVersionWithDriver } from './nodeSyncVersionFromDriver.js';
import { closeLibraries, createPeer, joinPeers, startLibraries, type Peer } from './syncLibrary.testSupport.js';
import { withLibraryRequestSnapshot } from './syncRequestSnapshot.testSupport.js';
import { textBranch } from './topicTextState.testSupport.js';

beforeEach(startLibraries);
afterEach(closeLibraries);

function node(id: string, record: NativeSyncNodeRecord, extra: Partial<NativeSyncNodeRecord['snapshot']> = {}) {
  return { ...record, object_id: id, snapshot: { ...record.snapshot, id, ...extra } };
}

function child(peer: Peer) {
  return peer.db.prepare(`SELECT current_version_id, sync_dirty, anchor_source_version_id, anchor_link
    FROM nodes WHERE id = 'child'`).get();
}

async function repairOnBoth(emptyList = true, implicitTextSelection = false) {
  const source = createPeer('source');
  const target = createPeer('target');
  joinPeers(source, target);
  const first = node('parent', textBranch('parent-v1', 'Alpha Beta Gamma', undefined, '2026-09-30T00:00:00.000Z'));
  const highlight = node('child', textBranch('child-v1', 'Note', undefined, '2026-09-30T00:00:00.000Z'), {
    parent_id: 'parent',
    anchor_link: JSON.stringify({ id: 'anchor-1', kind: 'highlight', locator: { from: 6, originalText: 'Beta', to: 10 } })
  });
  if (!emptyList) delete highlight.snapshot.text_alternatives;
  if (implicitTextSelection) delete highlight.snapshot.text_selection;
  // Both devices hold the same highlight, receive the parent's new text and move the highlight on their own.
  const second = node('parent', textBranch('parent-v2', 'Prefix Alpha Beta Gamma', first, '2026-09-30T01:00:00.000Z'));
  for (const peer of [source, target]) {
    await applyConvergentSyncNodesWithDbPort(peer.port, [first, highlight]);
    await applyConvergentSyncNodesWithDbPort(peer.port, [second]);
  }
  expect(child(target)).toMatchObject({ current_version_id: 'child-v1', sync_dirty: 1 });
  const repaired = flushNodeSyncVersionWithDriver(source.driver, 'child', 'source', '2026-09-30T02:00:00.000Z')!;
  return { source, target, repaired };
}

it('accepts the anchor repair another device published for the repair this device still holds', async () => {
  const { source, target, repaired } = await repairOnBoth();

  await withLibraryRequestSnapshot(source, target, replay => replay());

  expect(child(target)).toEqual({ ...child(source) as object, current_version_id: repaired, sync_dirty: 0 });
  expect(persisted(target)).toEqual(persisted(source));
});

it('accepts the latest equivalent anchor repair for an older snapshot with implicit text selection', async () => {
  const { source, target } = await repairOnBoth(false, true);
  for (const [version, body, time] of [
    ['parent-v3', 'New Prefix Alpha Beta Gamma', '2026-09-30T03:00:00.000Z'],
    ['parent-v4', 'Another New Prefix Alpha Beta Gamma', '2026-09-30T04:00:00.000Z']
  ] as const) {
    const parent = (await loadCurrentSyncNodeRecord(source.port, 'parent'))!;
    const next = node('parent', textBranch(version, body, parent, time));
    for (const peer of [source, target]) await applyConvergentSyncNodesWithDbPort(peer.port, [next]);
    expect(flushNodeSyncVersionWithDriver(source.driver, 'child', 'source', time)).toBeTruthy();
  }
  const deletedAt = '2026-09-30T05:00:00.000Z';
  softDeleteNodes(source.driver, { nodeIds: ['parent'], deletedAt });
  source.db.prepare("UPDATE nodes SET sync_dirty = 1 WHERE id = 'parent'").run();
  expect(flushNodeSyncVersionWithDriver(source.driver, 'parent', 'source', deletedAt)).toBeTruthy();
  const deletion = (await loadCurrentSyncNodeRecord(source.port, 'parent'))!;
  await applyConvergentSyncNodesWithDbPort(target.port, [deletion]);
  expect(child(target)).toMatchObject({ current_version_id: 'child-v1', sync_dirty: 1,
    anchor_source_version_id: 'parent-v4' });
  const base = (await loadCurrentSyncNodeRecord(target.port, 'child'))!;
  const incoming = (await loadCurrentSyncNodeRecord(source.port, 'child'))!;
  expect(base.snapshot.text_selection).toBeUndefined();
  expect(incoming.snapshot.text_selection).toEqual({ version_id: 'child-v1', created_at: base.version_created_at });
  await withLibraryRequestSnapshot(source, target, replay => replay());
  expect(child(target)).toEqual(child(source));
  expect(persisted(target)).toEqual(persisted(source));
  for (const peer of [source, target]) {
    expect(peer.db.prepare("SELECT deleted_at FROM nodes WHERE id = 'parent'").pluck().get()).toBe(deletedAt);
  }
});

it('still keeps an unpublished local edit made beside the repair', async () => {
  const { source, target } = await repairOnBoth();
  target.db.prepare("UPDATE nodes SET title = 'Local title', updated_at = '2026-09-30T03:00:00.000Z' WHERE id = 'child'").run();

  await expect(withLibraryRequestSnapshot(source, target, replay => replay())).rejects.toThrow('sync_node_apply_blocked:child');

  expect(target.db.prepare("SELECT title, sync_dirty FROM nodes WHERE id = 'child'").get())
    .toEqual({ title: 'Local title', sync_dirty: 1 });
});

/** The publisher saves the parent and its highlight together, so its child version carries no anchor stamp. */
async function publishUnstampedSuccessor() {
  const source = createPeer('source');
  const target = createPeer('target');
  joinPeers(source, target);
  const first = node('parent', textBranch('parent-v1', 'Alpha Beta Gamma', undefined, '2026-09-30T00:00:00.000Z'));
  const highlight = node('child', textBranch('child-v1', 'Note', undefined, '2026-09-30T00:00:00.000Z'), {
    parent_id: 'parent',
    anchor_link: JSON.stringify({ id: 'anchor-1', kind: 'highlight', locator: { from: 6, originalText: 'Beta', to: 10 } })
  });
  // Appended text leaves the highlight where it was.
  const second = node('parent', textBranch('parent-v2', 'Alpha Beta Gamma Delta', first, '2026-09-30T01:00:00.000Z'));
  for (const peer of [source, target]) {
    await applyConvergentSyncNodesWithDbPort(peer.port, [first, highlight]);
    await applyConvergentSyncNodesWithDbPort(peer.port, [second]);
  }
  expect(child(target)).toMatchObject({ current_version_id: 'child-v1', sync_dirty: 1,
    anchor_source_version_id: 'parent-v2' });
  // The stamp is marked for publishing; the same mark is stored on devices from earlier builds.
  target.db.prepare("UPDATE nodes SET sync_dirty = 1, updated_at = '2026-09-30T01:00:00.000Z' WHERE id = 'child'").run();
  source.db.prepare(`UPDATE nodes SET anchor_resolution_status = NULL, anchor_source_version_id = NULL, sync_dirty = 1
    WHERE id = 'child'`).run();
  const published = flushNodeSyncVersionWithDriver(source.driver, 'child', 'source', '2026-09-30T02:00:00.000Z')!;
  return { source, target, published };
}

it('accepts a successor that never recorded the stamp this device added to an unmoved anchor', async () => {
  const { source, target, published } = await publishUnstampedSuccessor();

  await withLibraryRequestSnapshot(source, target, replay => replay());

  expect(child(target)).toMatchObject({ current_version_id: published, sync_dirty: 0, anchor_source_version_id: null });
  expect(persisted(target)).toEqual(persisted(source));
});

it('keeps an unpublished local edit beside a stamp the successor does not carry', async () => {
  const { source, target } = await publishUnstampedSuccessor();
  target.db.prepare("UPDATE nodes SET title = 'Local title' WHERE id = 'child'").run();
  const before = persisted(target);

  await expect(withLibraryRequestSnapshot(source, target, replay => replay())).rejects.toThrow('sync_node_apply_blocked:child');

  expect(persisted(target)).toEqual(before);
});

/** The author saved the parent and an unmoved highlight together, then really changed the highlight later. */
it('accepts a later real change to a child this device only stamped', async () => {
  const { source, target } = await publishUnstampedSuccessor();
  source.db.prepare("UPDATE nodes SET title = 'Renamed', sync_dirty = 1, updated_at = '2026-09-30T03:00:00.000Z' WHERE id = 'child'").run();
  const renamed = flushNodeSyncVersionWithDriver(source.driver, 'child', 'source', '2026-09-30T03:00:00.000Z');

  await withLibraryRequestSnapshot(source, target, replay => replay());

  expect(child(target)).toMatchObject({ current_version_id: renamed, sync_dirty: 0 });
  expect(persisted(target)).toEqual(persisted(source));
});

it('accepts a later real change that carries the same moved anchor this device already repaired', async () => {
  const { source, target } = await repairOnBoth();
  source.db.prepare("UPDATE nodes SET title = 'Renamed', sync_dirty = 1, updated_at = '2026-09-30T03:00:00.000Z' WHERE id = 'child'").run();
  const renamed = flushNodeSyncVersionWithDriver(source.driver, 'child', 'source', '2026-09-30T03:00:00.000Z');

  await withLibraryRequestSnapshot(source, target, replay => replay());

  expect(child(target)).toMatchObject({ current_version_id: renamed, sync_dirty: 0 });
  expect(persisted(target)).toEqual(persisted(source));
});

it('publishes no child version on either device when only the parent properties change', async () => {
  const source = createPeer('source');
  const target = createPeer('target');
  joinPeers(source, target);
  const first = node('parent', textBranch('parent-v1', 'Alpha Beta Gamma', undefined, '2026-09-30T00:00:00.000Z'));
  const highlight = node('child', textBranch('child-v1', 'Note', undefined, '2026-09-30T00:00:00.000Z'), {
    parent_id: 'parent',
    anchor_link: JSON.stringify({ id: 'anchor-1', kind: 'highlight', locator: { from: 6, originalText: 'Beta', to: 10 } })
  });
  for (const peer of [source, target]) await applyConvergentSyncNodesWithDbPort(peer.port, [first, highlight]);
  source.db.prepare("UPDATE nodes SET frontmatter = '---\ntags: a\n---\n', sync_dirty = 1 WHERE id = 'parent'").run();
  flushNodeSyncVersionWithDriver(source.driver, 'parent', 'source', '2026-09-30T01:00:00.000Z');

  await withLibraryRequestSnapshot(source, target, replay => replay());

  for (const peer of [source, target]) {
    expect(peer.db.prepare("SELECT frontmatter FROM nodes WHERE id = 'parent'").pluck().get()).toContain('tags: a');
    expect(child(peer)).toMatchObject({ current_version_id: 'child-v1', sync_dirty: 0 });
    expect(peer.db.prepare("SELECT count(*) FROM node_sync_versions WHERE object_id = 'child'").pluck().get()).toBe(1);
  }
});

function persisted(peer: Peer) {
  const reopened = new Database(peer.file, { readonly: true });
  try {
    return {
      node: reopened.prepare("SELECT * FROM nodes WHERE id = 'child'").get(),
      parents: reopened.prepare(`SELECT version_id, parent_version_id FROM node_sync_version_parents
        WHERE version_id = (SELECT current_version_id FROM nodes WHERE id = 'child') ORDER BY ordinal`).all()
    };
  } finally { reopened.close(); }
}

it('accepts a repair based on a current head without a coupled alternative list', async () => {
  const { source, target, repaired } = await repairOnBoth(false);
  await withLibraryRequestSnapshot(source, target, replay => replay());
  expect(persisted(target)).toEqual(persisted(source));
  expect(child(target)).toMatchObject({ current_version_id: repaired, sync_dirty: 0,
    anchor_source_version_id: 'parent-v2' });
});

it('accepts a successor that holds this version beside another one as a later parent', async () => {
  const { source, target } = await repairOnBoth();
  const incoming = (await loadCurrentSyncNodeRecord(source.port, 'child'))!;
  expect(await isIncomingLocalAnchorRepair(target.port, { ...incoming, parent_version_id: 'another-parent-version',
    parent_version_ids: ['another-parent-version', 'child-v1'],
    ancestor_version_ids: ['another-parent-version', 'child-v1'] })).toBe(true);
});

it('accepts a later change that still points where the anchor was before this device moved it', async () => {
  const { source, target } = await repairOnBoth();
  updateNodeAnchorLinks(source.driver, [{ nodeId: 'child', updatedAt: '2026-09-30T03:00:00.000Z',
    anchorLink: { id: 'anchor-1', kind: 'highlight', locator: { from: 6, to: 10, originalText: 'Beta' } } }]);
  source.db.prepare("UPDATE nodes SET title = 'Renamed', sync_dirty = 1 WHERE id = 'child'").run();
  const renamed = flushNodeSyncVersionWithDriver(source.driver, 'child', 'source', '2026-09-30T03:00:00.000Z');

  await withLibraryRequestSnapshot(source, target, replay => replay());

  expect(child(target)).toMatchObject({ current_version_id: renamed, sync_dirty: 0 });
  expect(persisted(target)).toEqual(persisted(source));
});

function writeBesideRepair(target: Peer, change: Partial<UpsertNodeSnapshotInput>) {
  const anchor = JSON.parse((child(target) as { anchor_link: string }).anchor_link);
  upsertNodeSnapshot(target.driver, {
    nodeId: 'child', parentNodeId: 'parent', kind: 'topic', title: 'Topic', isTitleManual: false,
    content: 'Note', anchorLink: anchor, position: null, reveal: null,
    createdAt: '2026-09-30T00:00:00.000Z', updatedAt: '2026-09-30T01:00:00.000Z', ...change
  });
}

it.each([
  ['body', { content: 'Unpublished body' }],
  ['title', { title: 'Unpublished title' }],
  ['reveal', { reveal: 'Unpublished answer' }],
  ['parent', { parentNodeId: null }]
] satisfies Array<[string, Partial<UpsertNodeSnapshotInput>]>)('keeps an unpublished %s write at the repair timestamp', async (_field, change) => {
  const { source, target } = await repairOnBoth(false);
  writeBesideRepair(target, change);
  const before = persisted(target);
  await expect(withLibraryRequestSnapshot(source, target, replay => replay())).rejects.toThrow('sync_node_apply_blocked:child');
  expect(persisted(target)).toEqual(before);
  expect(child(target)).toMatchObject({ current_version_id: 'child-v1', sync_dirty: 1,
    anchor_source_version_id: 'parent-v2' });
});

it('keeps a different local anchor at the repair timestamp', async () => {
  const { source, target } = await repairOnBoth(false);
  updateNodeAnchorLinks(target.driver, [{ nodeId: 'child', updatedAt: '2026-09-30T01:00:00.000Z',
    anchorLink: { id: 'anchor-1', kind: 'highlight', locator: { from: 0, to: 6, originalText: 'Prefix' } } }]);
  const before = persisted(target);
  await expect(withLibraryRequestSnapshot(source, target, replay => replay())).rejects.toThrow('sync_node_apply_blocked:child');
  expect(persisted(target)).toEqual(before);
});

it.each([false, true])('rejects a successor of another version (implicit selection: %s)', async implicitTextSelection => {
  const { source, target } = await repairOnBoth(true, implicitTextSelection);
  const incoming = (await loadCurrentSyncNodeRecord(source.port, 'child'))!;
  expect(await isIncomingLocalAnchorRepair(target.port, incoming)).toBe(true);
  const before = persisted(target);
  expect(await isIncomingLocalAnchorRepair(target.port, { ...incoming, parent_version_id: 'another-parent-version',
    ancestor_version_ids: ['another-parent-version'] })).toBe(false);
  expect(persisted(target)).toEqual(before);
});
