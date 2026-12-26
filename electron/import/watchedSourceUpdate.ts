import { openDatabaseConnection } from '../database/connection.js';
import { readKeepImportItem, type KeepImportItemRow } from '../database/keepImportItems.js';
import { loadNodeSourceDetails } from '../database/nodeSourceDetails.js';

/** The watched item behind a topic, only while its source change is still unanswered. */
export function readPendingWatchedSourceItem(nodeId: string): KeepImportItemRow | null {
  const details = loadNodeSourceDetails(nodeId);
  if (!details || details.sourceNodeId !== nodeId || !details.keepImportItem) return null;
  const item = readKeepImportItem(details.keepImportItem.rule_id, details.keepImportItem.source_path);
  return item?.has_source_update ? item : null;
}

/** Identifies the file version the scan last saw. */
export function watchedSourceSignature(item: KeepImportItemRow) {
  return [item.source_mtime_ms, item.source_size_bytes,
    item.highlight_source_mtime_ms, item.highlight_source_size_bytes].join(':');
}

/** Clears the notice for the version the user saw; a newer scanned version keeps it. */
export function clearWatchedSourceUpdate(nodeId: string, signature: string) {
  const item = readPendingWatchedSourceItem(nodeId);
  if (!item || watchedSourceSignature(item) !== signature) {
    return { node_id: nodeId, status: 'unavailable' as const };
  }
  openDatabaseConnection().driver.execute(
    'UPDATE keep_import_items SET has_source_update = 0 WHERE rule_id = ? AND source_path = ?',
    [item.rule_id, item.source_path]
  );
  return { node_id: nodeId, status: 'cleared' as const };
}
