import { loadRemovedSourceDocument, loadRemovedSources, refreshRemovedSourceCaches } from './removedSourcesPayload.js';

/** What the pre-T983 single call returned: refreshed caches, the list, and every body. */
export async function loadRemovedSourcesWithBodies() {
  await refreshRemovedSourceCaches();
  const result = await loadRemovedSources();
  return {
    ...result,
    entries: result.entries.map((entry) => {
      const doc = loadRemovedSourceDocument(entry.rule_id, entry.source_path);
      return { ...entry, content: doc?.content ?? null, content_preview: doc?.content_preview ?? null };
    })
  };
}
