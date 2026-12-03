import type { FtsSearchQueryPlan } from '../../lib/core/database/ftsSearchQuery.js';
import { locateSearchAliasSpans } from '../../lib/core/database/searchAliasMatchContext.js';
import { buildExcerpt } from '../../lib/core/database/workspaceSearchResultBuilders.js';
import type { WorkspaceExternalSearchSourceKind } from '../../lib/core/database/workspaceSearchResults.js';

import { OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID } from './externalOpenedDocumentConstants.js';

export type { ExternalSearchWorkContext, ScannedDocument, ScannedDocumentEntry } from './externalFolderScan.js';

export interface ExternalSearchRow {
  absolute_path: string;
  file_name: string;
  folder_id: string;
  folder_path: string;
  modified_at: string;
  rank: number;
  relative_path: string;
  text: string;
}

export function resolveExternalSearchSourceKind(folderId: string): WorkspaceExternalSearchSourceKind {
  return folderId === OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID ? 'opened' : 'external';
}

export function toExternalResult(
  row: ExternalSearchRow,
  query: string,
  importedNodeId: string | null = null,
  plan?: FtsSearchQueryPlan
) {
  const externalMatch = {
    absolutePath: row.absolute_path,
    folderId: row.folder_id,
    folderPath: row.folder_path,
    importedNodeId,
    query,
    relativePath: row.relative_path,
    sourceKind: resolveExternalSearchSourceKind(row.folder_id)
  };
  const bodySpans = locateSearchAliasSpans(plan, row.text, plan?.aliasSpellings ?? []);
  const metadataSpans = locateSearchAliasSpans(plan, `${row.file_name} ${row.relative_path}`, plan?.aliasSpellings ?? []);
  const aliasMatches = plan?.aliasSpellings.flatMap((spelling) => {
    const body = bodySpans.find((span) => span.spelling === spelling);
    const metadata = metadataSpans.find((span) => span.spelling === spelling);
    if (!body && !metadata) return [];
    return [{
      excerpt: buildExcerpt(row.text, body?.query ?? ''),
      externalMatch: { ...externalMatch, query: body?.query ?? '' },
      nodeMatch: null,
      pdfMatch: null,
      spelling
    }];
  }) ?? [];
  const primary = aliasMatches.find((item) => plan?.triggerSpellings.includes(item.spelling)) ?? aliasMatches[0];
  return {
    aliasMatches: aliasMatches.length ? aliasMatches : undefined,
    excerpt: primary?.excerpt ?? buildExcerpt(row.text, query),
    externalMatch: primary?.externalMatch ?? externalMatch,
    id: row.absolute_path,
    kind: 'external' as const,
    nodeMatch: null,
    pdfMatch: null,
    matchedOriginal: aliasMatches.some((item) => plan?.triggerSpellings.includes(item.spelling)),
    title: row.file_name,
    updatedAt: row.modified_at
  };
}
