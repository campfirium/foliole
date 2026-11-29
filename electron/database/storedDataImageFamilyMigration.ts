import { bodyAnchorRanges, offsetBodyAnchor } from '../../lib/core/database/bodyPartitionAnchors.js';
import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { writeNodeBody } from '../../lib/core/database/nodeBodyMutation.js';
import { ensureNodesParentMembership } from '../../lib/core/database/nodeOrderMutations.js';
import { serializeNodeResourceReferences, parseNodeResourceReferences } from '../../lib/core/database/nodeResourceReferences.js';
import { partitionStoredNodeBody } from '../../lib/core/database/partitionedNodeBodyMutation.js';
import { readStoredBodyFamily, type StoredBodyFamily } from '../../lib/core/database/storedBodyFamily.js';
import { hashTextBody } from '../../lib/core/database/textBodyHash.js';
import { collectDataImageSourceSpans } from '../../lib/core/import/importDataImageNodes.js';
import { convertStoredDataImageContent } from '../../lib/core/import/storedDataImages.js';
import { TEXT_BODY_MAX_BYTES, utf8ByteLength } from '../../lib/core/nodes/textBodyBudget.js';

import { flushNodeSyncVersionWithDriver } from './nodeSyncVersionFromDriver.js';
import { joinFamilyPositions, joinFamilyQueueState, spreadFamilyPositions } from './storedDataImageFamilyState.js';
import { migrateStoredDataImageNode, type StoredDataImageMigrationInput } from './storedDataImageNodeMigration.js';

interface ChildRow extends Record<string, unknown> {
  anchor_link: string | null;
  id: string;
  updated_at: string;
}

// An image too large for one body that cannot become a file would be cut again by any new split.
function canRejoin({ content, gaps }: StoredBodyFamily) {
  // Not gated on `data:`: the remains of an image whose first part was removed no longer contain it.
  const conversion = convertStoredDataImageContent(content, { residue: { breakpoints: gaps } });
  return Boolean(conversion) && !collectDataImageSourceSpans(conversion!.content)
    .some(({ from, to }) => utf8ByteLength(conversion!.content.slice(from, to)) > TEXT_BODY_MAX_BYTES);
}

function readChildren(driver: DatabaseDriver, parentId: string) {
  return driver.queryAll<ChildRow>('SELECT id, anchor_link, updated_at FROM nodes WHERE parent_id = ?', [parentId]);
}

function shiftAnchor(anchor: string, offset: number) {
  try {
    return bodyAnchorRanges(anchor).length ? offsetBodyAnchor(anchor, offset) : anchor;
  } catch {
    return anchor;
  }
}

// Parent orders are written once per call, so many moved nodes do not rewrite the same order repeatedly.
function moveNodes(driver: DatabaseDriver, moves: Array<{ id: string; parentId: string; anchor?: string | null }>) {
  for (const move of moves) {
    driver.execute(`UPDATE nodes SET parent_id = ?, anchor_link = COALESCE(?, anchor_link), sync_dirty = 1
      WHERE id = ?`, [move.parentId, move.anchor ?? null, move.id]);
  }
  ensureNodesParentMembership(driver, moves.map(move => move.id));
}

/** Brings parts and everything made under them back to the root, with positions in the joined body. */
function gatherUnderRoot(driver: DatabaseDriver, family: StoredBodyFamily) {
  const partIds = new Set(family.parts.map(part => part.id));
  const moved = family.parts.flatMap(part => readChildren(driver, part.id)
    .filter(child => !partIds.has(child.id)).map(child => ({ child, base: part.base })));
  moveNodes(driver, [
    ...moved.map(({ child, base }) => ({ id: child.id, parentId: family.root.id,
      anchor: child.anchor_link && shiftAnchor(child.anchor_link, base) })),
    ...family.parts.map(part => ({ id: part.id, parentId: family.root.id }))
  ]);
  return moved.map(({ child }) => child);
}

function writeJoinedBody(driver: DatabaseDriver, family: StoredBodyFamily) {
  const { root, parts, content } = family;
  const all = [root, ...parts];
  const references = all.flatMap(member => parseNodeResourceReferences(member.resourceReferences));
  const unique = new Map(references.map(reference => [`${reference.storage_key}:${reference.role}`, reference]));
  const sources = Object.assign({}, ...all.map(member => member.imageSources ? JSON.parse(member.imageSources) : {}));
  writeNodeBody({ content, driver, nodeId: root.id, title: root.title, updatedAt: root.updatedAt });
  driver.execute('UPDATE nodes SET resource_references = ?, image_sources = ? WHERE id = ?', [
    serializeNodeResourceReferences([...unique.values()]),
    Object.keys(sources).length ? JSON.stringify(sources) : root.imageSources, root.id]);
}

function readKeptParts(driver: DatabaseDriver, ids: string[]) {
  let from = 0;
  return ids.map(id => {
    const { content } = driver.queryOne<{ content: string }>('SELECT content FROM nodes WHERE id = ?', [id])!;
    const part = { id, from, content };
    from += content.length;
    return part;
  });
}

// The shared split skips trashed children; their quotes have to follow the text as well.
function moveTrashedAnchors(driver: DatabaseDriver, rootId: string, parts: ReturnType<typeof readKeptParts>) {
  const moves = readChildren(driver, rootId).flatMap(child => {
    if (!child.anchor_link || parts.some(part => part.id === child.id)) return [];
    let ranges: Array<{ from: number; to: number }>;
    try { ranges = bodyAnchorRanges(child.anchor_link); } catch { return []; }
    const part = ranges.length ? parts.find(candidate => ranges.every(range =>
      range.from >= candidate.from && range.to <= candidate.from + candidate.content.length)) : undefined;
    return part ? [{ id: child.id, parentId: part.id, anchor: shiftAnchor(child.anchor_link, -part.from) }] : [];
  });
  moveNodes(driver, moves);
}

/** Splits a still oversized body again, reusing the part of each slot number. */
function splitAgain(driver: DatabaseDriver, family: StoredBodyFamily, input: StoredDataImageMigrationInput) {
  const { root } = family;
  const contentHash = hashTextBody(driver.queryOne<{ content: string }>(
    'SELECT content FROM nodes WHERE id = ?', [root.id])!.content);
  // The split only reuses live parts, so a trashed family is briefly live inside this transaction.
  for (const part of family.parts) driver.execute('UPDATE nodes SET deleted_at = NULL WHERE id = ?', [part.id]);
  const ids = partitionStoredNodeBody(driver, root.id, root.updatedAt);
  const parts = readKeptParts(driver, ids);
  moveTrashedAnchors(driver, root.id, parts);
  for (const id of ids) driver.execute('UPDATE nodes SET deleted_at = ? WHERE id = ?', [root.deletedAt, id]);
  spreadFamilyPositions(driver, { rootId: root.id, contentHash, parts, hostName: input.hostName,
    updatedAt: root.updatedAt });
  return ids;
}

// The text now lives in the topic, so a retired part is emptied: restoring it cannot repeat the text.
function retireParts(driver: DatabaseDriver, family: StoredBodyFamily, keptIds: ReadonlySet<string>) {
  for (const part of family.parts) {
    if (keptIds.has(part.id)) continue;
    writeNodeBody({ content: '', driver, nodeId: part.id, title: part.title, updatedAt: part.updatedAt });
    driver.execute('UPDATE nodes SET deleted_at = ?, sync_dirty = 1 WHERE id = ?',
      [part.deletedAt ?? family.root.updatedAt, part.id]);
    driver.execute('DELETE FROM node_view_state WHERE node_id = ?', [part.id]);
  }
}

// Moving text around is not an edit by the reader, so stored times are put back before versions are written.
function recordVersions(driver: DatabaseDriver, nodes: Array<{ id: string; updatedAt: string }>, hostName: string) {
  for (const node of nodes) {
    driver.execute('UPDATE nodes SET updated_at = ?, sync_dirty = 1 WHERE id = ?', [node.updatedAt, node.id]);
    flushNodeSyncVersionWithDriver(driver, node.id, hostName, node.updatedAt);
  }
}

/**
 * Rejoins one automatically split material, converts its inline images, and splits it again only when it
 * is still too long. Returns false when the material is left for the in-place conversion.
 */
export function migrateStoredDataImageFamily(driver: DatabaseDriver, rootId: string,
  input: StoredDataImageMigrationInput) {
  const family = readStoredBodyFamily(driver, rootId);
  if (!family?.parts.length || !canRejoin(family)) return false;
  const { root, parts } = family;
  joinFamilyPositions(driver, family, { hostName: input.hostName, contentHash: hashTextBody(family.content) });
  const children = [...readChildren(driver, root.id), ...gatherUnderRoot(driver, family)];
  writeJoinedBody(driver, family);
  migrateStoredDataImageNode(driver, root.id, input, family.gaps);
  const converted = driver.queryOne<{ content: string }>('SELECT content FROM nodes WHERE id = ?', [root.id])!;
  const oversized = utf8ByteLength(converted.content) > TEXT_BODY_MAX_BYTES;
  const keptIds = new Set(oversized ? splitAgain(driver, family, input) : []);
  retireParts(driver, family, keptIds);
  if (!oversized) joinFamilyQueueState(driver, family, input.hostName);
  const partIds = new Set(parts.map(part => part.id));
  const rows = [root, ...parts, ...children.filter(child => !partIds.has(child.id))
    .map(child => ({ id: child.id, updatedAt: child.updated_at }))];
  const added = [...keptIds].filter(id => !partIds.has(id)).map(id => ({ id, updatedAt: root.updatedAt }));
  recordVersions(driver, [...new Map([...rows, ...added].map(row => [row.id, row])).values()], input.hostName);
  return true;
}

export function readStoredDataImageFamilyIds(driver: DatabaseDriver, rootId: string) {
  const family = readStoredBodyFamily(driver, rootId);
  return family ? [family.root.id, ...family.parts.map(part => part.id)] : [];
}
