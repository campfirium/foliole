import type { DbPort } from './dbPort.js';
import type { FramedSyncInventoryEntry } from './framedSyncInventory.js';
import { compareInventoryEntry } from './framedSyncInventoryDigest.js';
import { inventoryColumns, inventoryEntryFromRow, type InventoryRow } from './framedSyncInventoryRead.js';

const DETAIL_READ_BATCH = 256;

/** Merge a later snapshot without treating a disappearing object as a deletion. */
export function mergeRequestSyncNodeDetails(entries: readonly FramedSyncInventoryEntry[],
  ids: readonly string[], details: readonly FramedSyncInventoryEntry[], deferred: Set<string>) {
  const selected = new Set(ids);
  const byId = new Map<string, FramedSyncInventoryEntry>();
  for (const entry of details) {
    if (entry.objectType !== 'node' || !selected.has(entry.globalId) || byId.has(entry.globalId)) {
      throw new Error('inventory_node_detail_identity_invalid');
    }
    byId.set(entry.globalId, entry);
  }
  for (const entry of entries) {
    if (entry.objectType === 'node' && selected.has(entry.globalId) && !byId.has(entry.globalId)) {
      deferred.add(entry.globalId);
    }
  }
  return [...entries.filter(entry => entry.objectType !== 'node' || !selected.has(entry.globalId)),
    ...details].sort(compareInventoryEntry);
}

export async function readRequestSyncNodeDetails(db: DbPort, ids: readonly string[]) {
  const entries = new Map<string, FramedSyncInventoryEntry>();
  for (let offset = 0; offset < ids.length; offset += DETAIL_READ_BATCH) {
    const rows = await db.query<InventoryRow>(`SELECT ${inventoryColumns} FROM framed_sync_inventory inventory
      WHERE object_type = 'node' AND object_id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(ids.slice(offset, offset + DETAIL_READ_BATCH))]);
    for (const row of rows) entries.set(row.object_id, inventoryEntryFromRow(row));
  }
  return ids.flatMap(id => entries.get(id) ?? []);
}
