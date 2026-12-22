import { loadRemovedSourceDocument, loadRemovedSources } from './removedSourcesPayload.js';

/** The Removed list with the body of every entry, as the panel shows them after selection. */
export async function loadRemovedSourcesWithBodies() {
  const result = await loadRemovedSources();
  return {
    ...result,
    entries: result.entries.map((entry) => {
      const doc = loadRemovedSourceDocument(entry.rule_id, entry.source_path);
      return { ...entry, content: doc?.content ?? null, content_preview: doc?.content_preview ?? null };
    })
  };
}
