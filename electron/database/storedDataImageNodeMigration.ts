import { BODY_PART_ID_PREFIX } from '../../lib/core/database/bodyPartitionIdentity.js';
import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL } from '../../lib/core/database/framedSyncResourceAvailability.js';
import { writeNodeBody } from '../../lib/core/database/nodeBodyMutation.js';
import { upsertNodeResourceReference } from '../../lib/core/database/nodeResourceReferences.js';
import { remapAnchorThroughDataImageReplacements } from '../../lib/core/database/storedDataImageAnchorRemap.js';
import {
  convertStoredDataImageContent, mapOffsetThroughReplacements, type StoredDataImageConversion
} from '../../lib/core/import/storedDataImages.js';

import { flushNodeSyncVersionWithDriver } from './nodeSyncVersionFromDriver.js';
import { carryDesktopReadingResume } from './readingResume.js';
import { writeStoredDataImageFiles } from './storedDataImageFiles.js';

export interface StoredDataImageMigrationInput {
  assetsDir: string;
  hostName: string;
  /** Materials handled so far out of those found at the start. */
  onProgress?: (done: number, total: number) => void;
}

interface NodeRow extends Record<string, unknown> {
  anchor_link: string | null;
  content: string;
  title: string;
  updated_at: string;
  resource_references: string;
}

interface Change {
  conversion: StoredDataImageConversion;
  driver: DatabaseDriver;
  hostName: string;
  nodeId: string;
  previousContent: string;
}

// Includes trashed children: restoring one later must find its quote in the converted body.
function remapChildAnchors({ conversion, driver, hostName, nodeId, previousContent }: Change) {
  const children = driver.queryAll<{ id: string; anchor_link: string; image_regions: string | null; updated_at: string }>(
    'SELECT id, anchor_link, image_regions, updated_at FROM nodes WHERE parent_id = ? AND anchor_link IS NOT NULL', [nodeId]);
  for (const child of children) {
    const next = remapAnchorThroughDataImageReplacements({
      imageRegions: child.image_regions, nextContent: conversion.content, previousContent,
      replacements: conversion.replacements, value: child.anchor_link
    });
    if (!next) continue;
    driver.execute('UPDATE nodes SET anchor_link = ?, image_regions = ?, sync_dirty = 1 WHERE id = ?',
      [next.value, next.imageRegions, child.id]);
    flushNodeSyncVersionWithDriver(driver, child.id, hostName, child.updated_at);
  }
}

function remapViewState({ conversion, driver, nodeId }: Change) {
  const rows = driver.queryAll<{ host_name: string; reading_offset: number | null;
    selection_from: number | null; selection_to: number | null }>(
    'SELECT host_name, reading_offset, selection_from, selection_to FROM node_view_state WHERE node_id = ?', [nodeId]);
  const map = (value: number | null, side: 'left' | 'right') =>
    value === null ? null : mapOffsetThroughReplacements(conversion.replacements, value, side);
  for (const row of rows) {
    driver.execute(`UPDATE node_view_state SET reading_offset = ?, selection_from = ?, selection_to = ?
      WHERE node_id = ? AND host_name = ?`, [map(row.reading_offset, 'left'), map(row.selection_from, 'left'),
      map(row.selection_to, 'right'), nodeId, row.host_name]);
  }
}

function linkResources({ conversion, driver, nodeId }: Change, current: string) {
  for (const image of conversion.images) driver.execute(FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL, [image.hash, 1]);
  const references = conversion.resources.reduce((value, reference) =>
    upsertNodeResourceReference(value, reference), current);
  driver.execute('UPDATE nodes SET resource_references = ?, sync_dirty = 1 WHERE id = ?', [references, nodeId]);
}

/**
 * Converts one body in place. Every time written comes from the stored rows, so the material does not
 * look recently edited and two libraries reach the same content.
 */
export function migrateStoredDataImageNode(driver: DatabaseDriver, nodeId: string,
  input: StoredDataImageMigrationInput, breakpoints: readonly number[] = []) {
  const row = driver.queryOne<NodeRow>(
    'SELECT content, title, updated_at, resource_references, anchor_link FROM nodes WHERE id = ?', [nodeId]);
  // A part holds only a piece of its material, and an excerpt quotes its source: neither is cleaned up.
  const wholeMaterial = !nodeId.startsWith(BODY_PART_ID_PREFIX) && !row?.anchor_link;
  const conversion = row && convertStoredDataImageContent(row.content,
    wholeMaterial ? { residue: { breakpoints } } : {});
  if (!row || !conversion) return false;
  const change: Change = { conversion, driver, hostName: input.hostName, nodeId, previousContent: row.content };
  // Files first, so a stored body never points at an image that does not exist yet.
  writeStoredDataImageFiles(input.assetsDir, conversion.images);
  const previousHash = driver.queryOne<{ body_blob_hash: string | null }>(
    'SELECT body_blob_hash FROM nodes WHERE id = ?', [nodeId])?.body_blob_hash;
  const nextHash = writeNodeBody({ content: conversion.content, driver, nodeId, title: row.title,
    updatedAt: row.updated_at });
  linkResources(change, row.resource_references);
  remapChildAnchors(change);
  remapViewState(change);
  if (previousHash) {
    carryDesktopReadingResume(driver, { nodeId, previousHash, nextHash, hostName: input.hostName,
      updatedAt: row.updated_at, mapOffset: offset => mapOffsetThroughReplacements(conversion.replacements, offset, 'left') });
  }
  flushNodeSyncVersionWithDriver(driver, nodeId, input.hostName, row.updated_at);
  return true;
}
