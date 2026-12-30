import type { KeptTextRange } from '../../lib/core/anchors/keptTextRanges.js';
import { parseStoredAnchorLink } from '../../lib/core/database/anchorLinkCodec.js';
import { parseStoredImageRegions } from '../../lib/core/database/imageRegionCodec.js';
import type { UpsertNodeSnapshotOptions } from '../../lib/core/database/nodeMutations.js';
import type {
  UpdateNodeAnchorLinkInput,
  UpsertNodeSnapshotInput
} from '../../lib/core/database/nodeMutations.js';
import { serializeNodeResourceReferences } from '../../lib/core/database/nodeResourceReferences.js';
import { applyParentContentChange } from '../../lib/core/database/parentContentMutation.js';
import { INBOX_NODE_ID, VIRTUAL_ROOT_NODE_ID } from '../../lib/core/database/specialNodeIds.js';
import { collectArticleImageStorageKeys } from '../../lib/core/import/replaceArticleImageSource.js';
import type { ContentImageReference } from '../../lib/core/sync/localContentEditResources.js';

import { openDatabaseConnection } from './connection.js';
import { loadOrCreateDesktopHostName } from './hostProfile.js';
import {
  updateNodeAnchorLinks,
  upsertNodeSnapshot
} from './nodeMutations.js';
import { flushNodeSyncVersionWithDriver } from './nodeSyncVersionFromDriver.js';
import { withTransaction } from './transaction.js';

function flushVersion(driver: ReturnType<typeof openDatabaseConnection>['driver'], nodeId: string, hostName: string, now: string, versionId?: string) {
  return flushNodeSyncVersionWithDriver(driver, nodeId, hostName, now, versionId);
}

function assertIndexPlacement(driver: ReturnType<typeof openDatabaseConnection>['driver'], input: UpsertNodeSnapshotInput) {
  if (!input.virtualFilter || input.parentNodeId === VIRTUAL_ROOT_NODE_ID) return;
  const existing = driver.queryOne<{ parent_id: string | null; virtual_filter: string | null }>(
    'SELECT parent_id, virtual_filter FROM nodes WHERE id = ?', [input.nodeId]);
  if (existing?.virtual_filter && existing.parent_id === input.parentNodeId) return;
  throw new Error('Index directories must be top-level');
}

export function upsertVersionedNodeSnapshot(
  input: UpsertNodeSnapshotInput,
  options: UpsertNodeSnapshotOptions = {}
) {
  const driver = openDatabaseConnection().driver;
  const hostName = loadOrCreateDesktopHostName(input.updatedAt);
  return withTransaction(driver, () => {
    assertIndexPlacement(driver, input);
    upsertNodeSnapshot(input, options);
    return flushVersion(driver, input.nodeId, hostName, input.updatedAt);
  });
}

/** Creation registers only the new member in its parent's current sequence. */
export function createVersionedNodeSnapshot(input: UpsertNodeSnapshotInput, options: {
  newImageReferences?: readonly ContentImageReference[];
} = {}) {
  const driver = openDatabaseConnection().driver;
  const hostName = loadOrCreateDesktopHostName(input.updatedAt);
  return withTransaction(driver, () => {
    assertIndexPlacement(driver, input);
    upsertNodeSnapshot(input, input.parentNodeId === INBOX_NODE_ID ? { parentMembership: 'first' } : {});
    if (options.newImageReferences?.length) {
      const keys = new Set(collectArticleImageStorageKeys(input.content));
      driver.execute('UPDATE nodes SET resource_references = ? WHERE id = ?',
        [serializeNodeResourceReferences(options.newImageReferences.filter(reference => keys.has(reference.storage_key))), input.nodeId]);
    }
    return flushVersion(driver, input.nodeId, hostName, input.updatedAt);
  });
}

export type ExpectedNodeTimestamp = { nodeId: string; updatedAt: string };

function assertExpectedNodeTimestamps(driver: ReturnType<typeof openDatabaseConnection>['driver'], expected: ExpectedNodeTimestamp[]) {
  for (const { nodeId, updatedAt } of expected) {
    const row = driver.queryOne<{ updated_at: string }>(
      'SELECT updated_at FROM nodes WHERE id = ? AND deleted_at IS NULL', [nodeId]);
    if (!row || row.updated_at !== updatedAt) throw new Error('node_version_changed');
  }
}

export function upsertVersionedNodeContentWithAnchors(
  parent: UpsertNodeSnapshotInput,
  affectedAnchors: UpdateNodeAnchorLinkInput[],
  options: UpsertNodeSnapshotOptions & { versionId?: string; expectedNodeTimestamps?: ExpectedNodeTimestamp[];
    /** Leaves moved anchors dirty; the caller schedules the version drain once the edit is committed. */
    deferAnchorVersions?: boolean; keptText?: readonly KeptTextRange[] | undefined } = {}
) {
  const driver = openDatabaseConnection().driver;
  const hostName = loadOrCreateDesktopHostName(parent.updatedAt);
  return withTransaction(driver, () => {
    if (options.expectedNodeTimestamps) assertExpectedNodeTimestamps(driver, options.expectedNodeTimestamps);
    assertIndexPlacement(driver, parent);
    const contentChange = applyParentContentChange({
      driver,
      keptText: options.keptText,
      nextContent: parent.content,
      nodeId: parent.nodeId,
      title: parent.title,
      updatedAt: parent.updatedAt
    });
    upsertNodeSnapshot(parent, options);
    updateNodeAnchorLinks(affectedAnchors);
    flushVersion(driver, parent.nodeId, hostName, parent.updatedAt, options.versionId);
    const anchorIds = [...new Set([
      ...contentChange.affectedChildIds,
      ...affectedAnchors.map((anchor) => anchor.nodeId)
    ])];
    if (!anchorIds.length) return [];
    const ids = JSON.stringify(anchorIds);
    driver.execute(`UPDATE nodes SET last_modified_by_host_name = ?, sync_dirty = 1
      WHERE id IN (SELECT value FROM json_each(?))`, [hostName, ids]);
    if (!options.deferAnchorVersions) for (const nodeId of anchorIds) flushVersion(driver, nodeId, hostName, parent.updatedAt);
    const rows = new Map(driver.queryAll<{ id: string; anchor_link: string | null; image_regions: string | null; updated_at: string }>(
      'SELECT id, anchor_link, image_regions, updated_at FROM nodes WHERE id IN (SELECT value FROM json_each(?))', [ids]
    ).map((row) => [row.id, row]));
    return anchorIds.flatMap((nodeId) => {
      const row = rows.get(nodeId);
      const anchorLink = parseStoredAnchorLink(row?.anchor_link ?? null);
      if (!row || !anchorLink) return [];
      return [{
        anchorLink: anchorLink as UpdateNodeAnchorLinkInput['anchorLink'],
        imageRegions: parseStoredImageRegions(row.image_regions),
        nodeId,
        updatedAt: row.updated_at
      }];
    });
  });
}
