import { matchesFtsSearchFields, type FtsSearchQueryPlan } from '../../lib/core/database/ftsSearchQuery.js';

import type { ExternalSearchRow } from './externalSearchCacheSupport.js';
import { searchAnyTermExternalHits } from './externalSearchHits.js';
import { createExternalHitResolver, type ExternalHitResolver, type PlacedExternalHit } from './externalSearchResolvedHits.js';

/** Candidates shared by the sources that live only in the main library: mirrored folders and Readwise. */
export function loadStoredOriginHits(plan: FtsSearchQueryPlan, resolve: ExternalHitResolver = createExternalHitResolver()) {
  return resolve(searchAnyTermExternalHits('external', plan)).filter(({ hit }) =>
    matchesFtsSearchFields([hit.heading, hit.path, hit.content], plan));
}

export function searchExternalMirrorDocuments(
  queryPlan: FtsSearchQueryPlan, candidates: readonly PlacedExternalHit[] = loadStoredOriginHits(queryPlan)
): ExternalSearchRow[] {
  return candidates.flatMap(({ facts, hit, origin }) => origin.type === 'mirror' ? [{
    absolute_path: `mirror-document:${facts.document_id}`,
    file_name: facts.file_name,
    folder_id: facts.folder_id,
    folder_path: origin.folderPath,
    modified_at: facts.updated_at,
    rank: 900,
    relative_path: facts.relative_path,
    text: hit.content
  }] : []);
}
