import path from 'node:path';

import type { NativeRemovedSourceDocument, NativeRemovedSourcesResult } from '../../lib/platform/nativeRemovedSourcesContract.js';
import { listKeepImportItemCacheTitles, readKeepImportItemCache } from '../database/keepImportItemCache.js';
import { listRemovedKeepImportItems } from '../database/keepImportItems.js';

function fallbackTitleFromSourcePath(sourcePath: string) {
  const fallbackTitle = path.basename(sourcePath).replace(/\.(md|markdown|html|txt)$/i, '').trim() || path.basename(sourcePath);
  return fallbackTitle;
}

/** Body of one removed source, from its last cache. */
export function loadRemovedSourceDocument(ruleId: string, sourcePath: string): NativeRemovedSourceDocument | null {
  const cache = readKeepImportItemCache(ruleId, sourcePath);
  if (!cache) {
    return null;
  }
  return { content: cache.content, content_preview: cache.content_preview, title: cache.title };
}

/** Light list: ordering, tree and update flags only. Bodies are read per selected entry. */
export async function loadRemovedSources(): Promise<NativeRemovedSourcesResult> {
  const titles = new Map(listKeepImportItemCacheTitles().map((row) => [`${row.rule_id}\u0000${row.source_path}`, row.title]));
  const entries = listRemovedKeepImportItems().map((entry) => ({
    content: null,
    content_preview: null,
    deleted_at: String(entry.deleted_at ?? entry.first_seen_at),
    first_seen_at: entry.first_seen_at,
    has_source_update: entry.has_source_update === 1,
    last_imported_at: entry.last_imported_at,
    last_node_id: entry.last_node_id,
    last_seen_at: entry.last_seen_at,
    rule_id: entry.rule_id,
    source_path: entry.source_path,
    source_state: 'present' as const,
    title: titles.get(`${entry.rule_id}\u0000${entry.source_path}`) ?? fallbackTitleFromSourcePath(entry.source_path)
  }));
  return { entries, loaded_at: new Date().toISOString() };
}
