import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';

import type { DbPort } from './dbPort.js';
import type { CanonicalBlob } from './framedSyncCanonicalManifest.js';
import type { FramedSyncInventoryDifference, FramedSyncInventoryEntry } from './framedSyncInventory.js';

/** Node version bodies the destination already holds are declared by hash and read locally instead of being sent. */
export const HELD_BODY_UNAVAILABLE = 'request_sync_held_body_unavailable';
const BODY_HASH = /^[a-f0-9]{64}$/u;
const EMPTY_BODY_HASH = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

function versionBodies(entry: FramedSyncInventoryEntry) {
  return (entry.versionStates ?? []).map(value => {
    const version = JSON.parse(value) as [string, string, string, string, string | null, string];
    return { id: version[0], hash: version[5] === 'available' ? version[4] : null };
  });
}

/** Hashes the source would send for these versions that the destination's inventory already reports. */
export function heldNodeBodyHashes(source: FramedSyncInventoryEntry, destination: FramedSyncInventoryEntry | undefined,
  versionIds: readonly string[]): Uint8Array[] {
  if (!destination || source.objectType !== 'node' || !versionIds.length) return [];
  const held = new Set(destination.resourceHashes.map(value => bytesToHex(value)));
  for (const version of versionBodies(destination)) if (version.hash) held.add(version.hash);
  held.delete(EMPTY_BODY_HASH);
  const requested = new Set(versionIds);
  const candidates = new Set(source.resourceHashes.map(value => bytesToHex(value)));
  for (const version of versionBodies(source)) if (version.hash && requested.has(version.id)) candidates.add(version.hash);
  return [...candidates].filter(value => held.has(value) && BODY_HASH.test(value)).sort().map(value => hexToBytes(value));
}

/** Reads from the same versions that put a hash into the node's inventory, and verifies the bytes. */
async function readHeldBody(db: DbPort, nodeId: string, blob: CanonicalBlob) {
  const hash = bytesToHex(blob.sha256);
  const rows = await db.query<{ body: string }>(
    `SELECT version.body_text AS body FROM node_sync_versions version
      JOIN framed_sync_version_summary summary ON summary.version_id = version.version_id
      WHERE version.object_id = ? AND summary.body_hash = ? AND version.body_text IS NOT NULL
     UNION ALL
     SELECT json_extract(alternative.value, '$.text') AS body FROM node_sync_versions version,
       json_each(COALESCE(json_extract(version.snapshot_json, '$.text_alternative_bodies'), '[]')) alternative
      WHERE version.object_id = ? AND json_extract(alternative.value, '$.hash') = ?`,
    [nodeId, hash, nodeId, hash]);
  const encoder = new TextEncoder();
  for (const row of rows) {
    const bytes = encoder.encode(row.body);
    if (BigInt(bytes.byteLength) === blob.byteLength && bytesToHex(sha256(bytes)) === hash) return bytes;
  }
  return null;
}

/** False when any declared body can no longer be read; the object then waits for the next round. */
export async function restoreHeldBodies(db: DbPort, nodeId: string, blobs: readonly CanonicalBlob[],
  write: (blob: CanonicalBlob, bytes: Uint8Array) => Promise<void>) {
  for (const blob of blobs) {
    const bytes = await readHeldBody(db, nodeId, blob);
    if (!bytes) return false;
    await write(blob, bytes);
  }
  return true;
}

/**
 * Nodes whose reported body could not be read. Their bodies are sent in full until the process restarts,
 * so a recorded hash that disagrees with the stored text cannot defer the node forever.
 */
const unavailableNodes = new Set<string>();

export function rememberHeldBodyUnavailable(nodeId: string) {
  unavailableNodes.add(nodeId);
}

export function withoutUnavailableHeldBodies(difference: FramedSyncInventoryDifference): FramedSyncInventoryDifference {
  if (!difference.need.heldBodyHashes || !unavailableNodes.has(difference.globalId)) return difference;
  const need = { ...difference.need };
  delete (need as { heldBodyHashes?: readonly Uint8Array[] }).heldBodyHashes;
  return { ...difference, need };
}
