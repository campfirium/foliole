import type { FramedSyncInventoryDifference } from './framedSyncInventory.js';
import { pendingFramedSyncOverwriteDifferences } from './framedSyncOverwriteCompletion.js';
import type { RequestSyncDatabaseRoundPort, RequestSyncInventories } from './requestSyncDatabaseRound.js';
import { SYNC_ITEM_UNREADY, type RequestSyncRejections } from './requestSyncRoundUnsynced.js';
import { syncUnsyncedIdentity } from './syncUnsyncedItems.js';

type Identity = { objectType: string; globalId: string };

/** The reset keeps these rows, so finishing without the source's copy could publish what was here before. */
const RETAINED_NODES = new Set(['special-inbox', 'special-virtual-root']);

/**
 * A topic whose current text the source lost answers as "source changed". Reporting it as an unready item instead
 * holds it back together with whatever waits for it, while a real change at the source still defers.
 */
export function holdBackUnreadyNodes(transfer: RequestSyncDatabaseRoundPort['transferObjects']): typeof transfer {
  return async differences => (await transfer(differences)).map((result, index) => {
    const source = differences[index]?.sourceSnapshot;
    return source?.objectType === 'node' && source.unready && isSourceChanged(result.error)
      ? { ...result, error: SYNC_ITEM_UNREADY } : result;
  });
}

const isSourceChanged = (error: string) => error.replace(/^framed_sync_http_400:/u, '') === 'framed_sync_source_changed';

/**
 * What an overwrite still lacks. `releasable` means all of it is topics that were refused or that the source
 * cannot supply, plus items waiting for them: the reset left no older copy or deletion of those to send back.
 */
export function overwriteGaps(inventories: RequestSyncInventories, round: {
  delivered: readonly FramedSyncInventoryDifference[]; deferred: readonly Identity[]; rejected: RequestSyncRejections;
}) {
  const different = pendingFramedSyncOverwriteDifferences({ ...inventories, deliveredDifferences: round.delivered });
  const unready = [...inventories.local, ...inventories.remote].filter(entry => entry.unready);
  const open = new Map([...round.deferred, ...different, ...unready].map(item => [syncUnsyncedIdentity(item), item]));
  const failures = new Map([...round.rejected.values()].map(failure => [syncUnsyncedIdentity(failure), failure]));
  const sourceUnready = new Set(inventories.remote.filter(entry => entry.unready).map(syncUnsyncedIdentity));
  const settled = new Set(round.delivered.map(syncUnsyncedIdentity));
  const differing = new Set(different.map(syncUnsyncedIdentity));
  const releasable = (item: Identity) => {
    const identity = syncUnsyncedIdentity(item);
    const failure = failures.get(identity);
    if (item.objectType === 'setting' || RETAINED_NODES.has(item.globalId)) return false;
    if (failure?.code === 'sync_item_waiting_parent') return true;
    if (item.objectType !== 'node') return false;
    if (failure && failure.code !== SYNC_ITEM_UNREADY) return true;
    return sourceUnready.has(identity) && (Boolean(failure) || settled.has(identity) || !differing.has(identity));
  };
  return { pending: (inventories.inventoryDeferred ?? 0) + open.size,
    releasable: !inventories.inventoryDeferred && [...open.values()].every(releasable) };
}
