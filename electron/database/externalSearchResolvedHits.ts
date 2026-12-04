import {
  createExternalDocumentPlacer,
  loadExternalDocumentFacts,
  type ExternalDocumentFacts,
  type ExternalDocumentOrigin
} from './externalDocumentCatalog.js';
import type { ExternalSearchHit } from './externalSearchHits.js';

export interface PlacedExternalHit {
  facts: ExternalDocumentFacts;
  hit: ExternalSearchHit;
  origin: ExternalDocumentOrigin;
}

/**
 * Attaches the main library's current facts to indexed articles. One resolver serves a whole search, so
 * each article is looked up once however many query levels return it.
 */
export function createExternalHitResolver() {
  const place = createExternalDocumentPlacer();
  const known = new Map<string, Omit<PlacedExternalHit, 'hit'> | null>();
  return function resolve(hits: readonly ExternalSearchHit[]): PlacedExternalHit[] {
    const unseen = [...new Set(hits.map((hit) => hit.source_key).filter((key) => !known.has(key)))];
    const facts = loadExternalDocumentFacts(unseen);
    for (const key of unseen) {
      const found = facts.get(key);
      const origin = found ? place(found) : null;
      known.set(key, found && origin ? { facts: found, origin } : null);
    }
    return hits.flatMap((hit) => {
      const entry = known.get(hit.source_key);
      return entry ? [{ ...entry, hit }] : [];
    });
  };
}

export type ExternalHitResolver = ReturnType<typeof createExternalHitResolver>;
