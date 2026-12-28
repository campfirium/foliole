import { extractUniqueLevelOneHeading } from '../../lib/core/import/importedNodeTitle.js';
import { splitNodeFrontmatterAndBody } from '../../lib/core/markdown/leadingFrontmatter.js';
import { normalizeNodeTitle } from '../../lib/core/nodes/nodeTitleBudget.js';
import type { NativeWebLinkFallback } from '../../lib/platform/nativeContract.js';
import { readAgentControlNodeSnapshot } from '../agentControl/agentControlMaterialMutations.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { registerNodeImageSources } from '../database/nodeImageSources.js';
import { upsertVersionedNodeContentWithAnchors } from '../database/nodeVersionedMutations.js';
import { buildPreparedImportRecord } from '../ipc/importPreparedRecord.js';

import { linkLocalizedImagesToNode } from './imageLocalizationContext.js';
import { relocateHighlights } from './relocateHighlights.js';
import { localizeWebLinkArticle, readWebLinkSource, type WebLinkContentDeps } from './webLinkContent.js';

export type WebLinkUpdateOutcome =
  | { kind: 'fallback'; reason: NativeWebLinkFallback['reason'] }
  | { kind: 'updated'; movedHighlightIds: string[] };

/** A PDF has no text to replace, and the text of a Readwise document never changes. */
export function canUpdateFromWebPage(nodeId: string) {
  return runWithDatabaseConnectionOwner(() => Boolean(openDatabaseConnection().driver.queryOne(
    `SELECT n.id FROM nodes n
     WHERE n.id = ? AND n.kind = 'topic' AND n.anchor_link IS NULL AND n.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM import_sources s WHERE s.latest_node_id = n.id
         AND (s.source_kind = 'pdf' OR s.remote_provider = 'readwise'))`,
    [nodeId]
  )));
}

/** A title that repeats the article's heading follows it; one the user chose stays. */
function nextTitle(title: string, previousContent: string, pageTitle: string) {
  const heading = extractUniqueLevelOneHeading(previousContent);
  return heading !== null && normalizeNodeTitle(heading) === title ? normalizeNodeTitle(pageTitle) : title;
}

/** Replaces the text of the Topic that holds the page with the page as it is now. Its highlights follow their text. */
export async function updateFromWebPage(url: string, nodeId: string, deps: WebLinkContentDeps): Promise<WebLinkUpdateOutcome> {
  const source = await readWebLinkSource(url, deps);
  if (source.kind === 'failed') return { kind: 'fallback', reason: source.outcome.fallback.reason };
  // Without its transcript a video would only empty the saved one, and a conversation cut at the start would drop its first messages.
  if (source.kind === 'paper-pdf' || source.article.transcriptMissing || source.article.startsLate) return { kind: 'fallback', reason: 'no_article' };
  const { degradedReason, localized } = await localizeWebLinkArticle(source.article, deps);
  const prepared = buildPreparedImportRecord(
    { filePath: url, kind: 'html', sourceName: source.article.title },
    {
      content: localized.text, degradedReason, importedAt: new Date().toISOString(),
      sourceTrackingMode: 'untracked', titleStrategy: 'heading'
    }
  );
  return runWithDatabaseConnectionOwner(() => {
    const updatedAt = new Date().toISOString();
    const { body, frontmatter } = splitNodeFrontmatterAndBody(prepared.content);
    const current = readAgentControlNodeSnapshot(nodeId);
    const previousContent = current.content;
    const moved = upsertVersionedNodeContentWithAnchors({
      ...current, content: body, ...(frontmatter ? { frontmatter } : {}),
      title: nextTitle(current.title, previousContent, prepared.nodeTitle), updatedAt
    }, relocateHighlights({ nextContent: body, nodeId, previousContent, updatedAt }));
    linkLocalizedImagesToNode(nodeId, localized.resourceReferences);
    registerNodeImageSources(nodeId, localized.imageSources);
    return { kind: 'updated', movedHighlightIds: moved.map((anchor) => anchor.nodeId) };
  });
}
