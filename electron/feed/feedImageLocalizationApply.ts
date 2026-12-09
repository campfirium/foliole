import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { loadNodeBodyResolution } from '../../lib/core/database/nodeBodyResolution.js';
import { parseNodeResourceReferences, serializeNodeResourceReferences,
  type NodeResourceReference } from '../../lib/core/database/nodeResourceReferences.js';
import { applyParentContentChange } from '../../lib/core/database/parentContentMutation.js';
import { isNodeBeingEdited, versionChanges } from '../attachments/imageAddressMigrationNode.js';
import { flushNodeSyncVersionWithDriver } from '../database/nodeSyncVersionFromDriver.js';

export interface LocalizedFeedBody {
  imageSources: Record<string, string>;
  resourceReferences: NodeResourceReference[];
  text: string;
}

export type LocalizedFeedBodyOutcome =
  | { status: 'applied'; changedIds: string[] }
  | { status: 'unchanged' | 'skipped_editing' | 'skipped_body_changed' | 'skipped_missing' };

function mergeReferences(current: string | null, added: readonly NodeResourceReference[]) {
  const unique = new Map<string, NodeResourceReference>();
  for (const row of [...parseNodeResourceReferences(current), ...added]) {
    const identity = `${row.storage_key}:${row.role}`;
    unique.set(identity, unique.get(identity) ?? row);
  }
  return serializeNodeResourceReferences([...unique.values()]);
}

function mergeSources(current: string | null, added: Record<string, string>) {
  const merged = { ...(current ? JSON.parse(current) as Record<string, unknown> : {}), ...added };
  return Object.keys(merged).length ? JSON.stringify(merged) : current;
}

/**
 * Swaps a saved Feed post's remote images for local ones the way the image address migration repairs a Node:
 * the stored body is read again, a Node the user holds in an editor is left alone for good, anchored children are
 * remapped through the text change, and the parent and every touched child get a new sync version.
 * `snapshot` is the body the downloads were made from; a body that has moved since is not overwritten.
 */
export function applyLocalizedFeedBody(driver: DatabaseDriver, nodeId: string, snapshot: string,
  localized: LocalizedFeedBody, hostName: string, now = new Date().toISOString()): LocalizedFeedBodyOutcome {
  return driver.transaction((): LocalizedFeedBodyOutcome => {
    const row = driver.queryOne<{ resource_references: string | null; image_sources: string | null }>(
      'SELECT resource_references, image_sources FROM nodes WHERE id = ? AND deleted_at IS NULL', [nodeId]);
    if (!row) return { status: 'skipped_missing' };
    const body = loadNodeBodyResolution(driver, nodeId);
    if (!body || body.status !== 'resolved') return { status: 'skipped_body_changed' };
    if (body.content !== snapshot) return { status: 'skipped_body_changed' };
    if (localized.text === body.content && !localized.resourceReferences.length) return { status: 'unchanged' };
    if (isNodeBeingEdited(driver, nodeId)) return { status: 'skipped_editing' };
    const children = driver.queryAll<{ id: string }>('SELECT id FROM nodes WHERE parent_id = ? AND deleted_at IS NULL', [nodeId]);
    for (const id of [nodeId, ...children.map((child) => child.id)]) {
      flushNodeSyncVersionWithDriver(driver, id, hostName, now, undefined);
    }
    const change = applyParentContentChange({ driver, nodeId, nextContent: localized.text, previousContent: body.content, updatedAt: now });
    if (change.skippedAnchors.some((anchor) => anchor.reason === 'invalid_anchor_link')) {
      throw new Error('feed_image_localization_anchor_invalid');
    }
    driver.execute('UPDATE nodes SET resource_references = ?, image_sources = ?, updated_at = ? WHERE id = ?',
      [mergeReferences(row.resource_references, localized.resourceReferences),
        mergeSources(row.image_sources, localized.imageSources), now, nodeId]);
    const changedIds = [nodeId, ...change.affectedChildIds];
    versionChanges(driver, changedIds, hostName, now);
    return { status: 'applied', changedIds };
  });
}
