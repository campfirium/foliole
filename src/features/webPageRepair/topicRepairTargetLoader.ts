import { loadRuntimeNodeSourceDetails } from '../../shared/platform/nodeSourceRuntimeRepository';
import { loadWorkspaceNodeDocumentFromRuntime } from '../../shared/platform/workspaceRuntimeDocumentRepository';

import { articleRepairTarget, topicRepairTarget, type WebPageRepairTarget } from './webPageRepairRequest';

type SourceDetails = Awaited<ReturnType<typeof loadRuntimeNodeSourceDetails>>;

/** Only a pasted link, or a Topic without a recorded source (synced from a phone), can be a saved link. */
function mayBeSavedLink(nodeId: string, details: SourceDetails) {
  if (!details) return true;
  if (details.sourceNodeId !== nodeId) return false;
  const source = details.importSource;
  return !source || (source.sourceKind.toLowerCase() === 'text' && /^https?:/i.test(source.sourceName));
}

/**
 * The page a Topic was imported from. A page whose text could not be read is kept as a Topic holding only
 * its link, so that link is the page too: it stays fixable after the import notice is gone.
 */
export async function loadTopicRepairTarget(nodeId: string, details: SourceDetails): Promise<WebPageRepairTarget | null> {
  const imported = topicRepairTarget(nodeId, details);
  if (imported || !mayBeSavedLink(nodeId, details)) return imported;
  const body = (await loadWorkspaceNodeDocumentFromRuntime(nodeId).catch(() => null))?.content.trim() ?? '';
  return /\s/.test(body) ? null : articleRepairTarget(body);
}
