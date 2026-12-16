import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { loadNodeBodyResolution } from '../../lib/core/database/nodeBodyResolution.js';
import { parseNodeResourceReferences, serializeNodeResourceReferences } from '../../lib/core/database/nodeResourceReferences.js';
import { applyParentContentChange } from '../../lib/core/database/parentContentMutation.js';
import { collectArticleImageStorageKeys, replaceArticleImageSource } from '../../lib/core/import/replaceArticleImageSource.js';
import { flushNodeSyncVersionWithDriver } from '../database/nodeSyncVersionFromDriver.js';

import type { VerifiedMigrationImage } from './imageAddressMigrationFiles.js';

/** Which image keys a rewrite replaces, the key they become, and how a moved image's saved name changes. */
export interface ImageKeyRewrite {
  matches: (key: string) => boolean;
  rename?: (name: string | null) => string | null;
  target: string;
}

function migrationRewrite(image: VerifiedMigrationImage): ImageKeyRewrite {
  return { matches: (key) => key.startsWith(`${image.contentHash}.`) && key !== image.storageKey, target: image.storageKey };
}

function remapReferences(value: string | null, rewrite: ImageKeyRewrite) {
  const references = parseNodeResourceReferences(value);
  const unique = new Map<string, (typeof references)[number]>();
  for (const row of references) {
    const moved = row.role === 'image' && rewrite.matches(row.storage_key);
    const storageKey = moved ? rewrite.target : row.storage_key;
    const originalName = moved && rewrite.rename ? rewrite.rename(row.original_name) : row.original_name;
    const identity = `${storageKey}:${row.role}`;
    const previous = unique.get(identity);
    unique.set(identity, { ...row, storage_key: storageKey,
      original_name: previous?.original_name ?? originalName });
  }
  return serializeNodeResourceReferences([...unique.values()]);
}

function remapSources(value: string | null, keys: string[], target: string) {
  if (!value) return value;
  const sources = JSON.parse(value) as Record<string, unknown>;
  for (const key of keys) {
    if (!(key in sources)) continue;
    if (target in sources && JSON.stringify(sources[target]) !== JSON.stringify(sources[key])) {
      throw new Error('image_migration_source_conflict');
    }
    sources[target] = sources[key];
    delete sources[key];
  }
  return JSON.stringify(sources);
}

/** True while the user holds this Node, or one of its anchored children, open in an editor. */
export function isNodeBeingEdited(driver: DatabaseDriver, nodeId: string) {
  return !!driver.queryOne(`SELECT 1 FROM node_version_local_holds
    WHERE object_id = ? OR object_id IN (SELECT id FROM nodes WHERE parent_id = ? AND deleted_at IS NULL)
    LIMIT 1`, [nodeId, nodeId]);
}

function assertNotEditing(driver: DatabaseDriver, nodeId: string) {
  if (isNodeBeingEdited(driver, nodeId)) throw new Error('image_migration_editor_active');
}

export function versionChanges(driver: DatabaseDriver, ids: string[], hostName: string, now: string) {
  for (const id of ids) {
    driver.execute('UPDATE nodes SET sync_dirty = 1, last_modified_by_host_name = ? WHERE id = ?', [hostName, id]);
    if (!flushNodeSyncVersionWithDriver(driver, id, hostName, now, undefined)) {
      throw new Error('image_migration_version_unavailable');
    }
  }
}

/** Returns the Node and the anchored children it rewrote, or false when nothing needed repair. */
export function migrateImageAddressInNode(driver: DatabaseDriver, nodeId: string,
  image: VerifiedMigrationImage, hostName: string, now = new Date().toISOString()): string[] | false {
  return rewriteImageKeyInNode(driver, nodeId, migrationRewrite(image), hostName, now);
}

/**
 * Points a Node's body and image references at another image file, re-anchoring its highlights and versioning every
 * changed Node. includeDeleted also rewrites a Node in Trash, so the old file loses its last reference.
 */
export function rewriteImageKeyInNode(driver: DatabaseDriver, nodeId: string, rewrite: ImageKeyRewrite, hostName: string,
  now = new Date().toISOString(), options: { includeDeleted?: boolean } = {}): string[] | false {
  return driver.transaction(() => {
    const row = driver.queryOne<{ resource_references: string | null; image_sources: string | null }>(
      `SELECT resource_references, image_sources FROM nodes WHERE id = ?${options.includeDeleted ? '' : ' AND deleted_at IS NULL'}`, [nodeId]);
    if (!row) return false;
    const body = loadNodeBodyResolution(driver, nodeId);
    if (!body || body.status !== 'resolved') throw new Error('image_migration_body_unavailable');
    const keys = collectArticleImageStorageKeys(body.content).filter(rewrite.matches);
    const nextContent = keys.reduce((content, key) => replaceArticleImageSource(content, key, rewrite.target), body.content);
    const references = remapReferences(row.resource_references, rewrite);
    if (nextContent === body.content && references === (row.resource_references ?? '[]')) return false;
    assertNotEditing(driver, nodeId);
    const children = driver.queryAll<{ id: string }>('SELECT id FROM nodes WHERE parent_id = ? AND deleted_at IS NULL', [nodeId]);
    for (const id of [nodeId, ...children.map((child) => child.id)]) {
      flushNodeSyncVersionWithDriver(driver, id, hostName, now, undefined);
    }
    const change = applyParentContentChange({ driver, nodeId, nextContent, previousContent: body.content, updatedAt: now });
    if (change.skippedAnchors.some((anchor) => anchor.reason === 'invalid_anchor_link')) {
      throw new Error('image_migration_anchor_invalid');
    }
    driver.execute('UPDATE nodes SET resource_references = ?, image_sources = ?, updated_at = ? WHERE id = ?',
      [references, remapSources(row.image_sources, keys, rewrite.target), now, nodeId]);
    const changedIds = [nodeId, ...change.affectedChildIds];
    versionChanges(driver, changedIds, hostName, now);
    return changedIds;
  });
}
