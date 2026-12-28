import { randomUUID } from 'node:crypto';

import { parseStoredAnchorLink } from '../../lib/core/database/anchorLinkCodec.js';
import { comparableMarkdown, comparableText, locatePageSelection, type PageSelection, type TextRange } from '../../lib/core/import/pageSelectionLocator.js';
import { deriveNodeTitleFromContent } from '../../lib/core/nodes/deriveNodeTitle.js';
import { AgentMaterialMutationError } from '../agentControl/agentControlMaterialMutations.js';
import { readAgentControlMaterial } from '../agentControl/agentControlMaterials.js';
import { createAgentControlTextExcerpt } from '../agentControl/agentControlTextExcerpt.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { createVersionedNodeSnapshot } from '../database/nodeVersionedMutations.js';
import { notifyWorkspaceContentChanged } from '../ipc/workspaceContentChangedEvents.js';
import { scheduleMirrorSync } from '../mirror/mirrorSyncScheduler.js';

/** `unlocated`: kept as an excerpt under the article, without a place in its text. */
export type ClipHighlightOutcome = 'added' | 'exists' | 'unlocated';

/** `marked` is the article's own Markdown for the selection, when it has a place there. */
function hasHighlight(articleId: string, text: string, marked: string | null) {
  const wanted = new Set([comparableText(text), ...(marked ? [comparableMarkdown(marked)] : [])]);
  const same = (excerpt: string) => wanted.has(comparableText(excerpt)) || wanted.has(comparableMarkdown(excerpt));
  return openDatabaseConnection().driver.queryAll<{ anchor_link: string | null; content: string }>(
    `SELECT anchor_link, content FROM nodes WHERE parent_id = ? AND kind = 'topic' AND deleted_at IS NULL`, [articleId]
  ).some(({ anchor_link: anchor, content }) => {
    const locator = parseStoredAnchorLink(anchor)?.locator;
    const original = locator && 'originalText' in locator ? locator.originalText : null;
    return same(content) || (typeof original === 'string' && same(original));
  });
}

function createLocated(articleId: string, updatedAt: string, range: TextRange) {
  try {
    return createAgentControlTextExcerpt({ expectedUpdatedAt: updatedAt, sourceId: articleId, ...range }).id;
  } catch (error) {
    // A passage with an image in it, or an article read as a PDF, cannot carry a text highlight.
    if (error instanceof AgentMaterialMutationError) return null;
    throw error;
  }
}

function createUnlocated(articleId: string, text: string) {
  const nodeId = `node-${randomUUID()}`;
  const now = new Date().toISOString();
  createVersionedNodeSnapshot({
    anchorLink: { id: `anchor-${randomUUID()}`, kind: 'highlight' }, content: text, createdAt: now, isTitleManual: false,
    kind: 'topic', nodeId, parentNodeId: articleId, position: null, reveal: null, title: deriveNodeTitleFromContent(text), updatedAt: now
  });
  return nodeId;
}

/** Keeps the text the reader selected on the page as an excerpt of its article. */
export async function addClippedHighlight(articleId: string, selection: PageSelection): Promise<ClipHighlightOutcome> {
  const added = await runWithDatabaseConnectionOwner(() => {
    const article = readAgentControlMaterial(articleId, 'full');
    if (!article) throw new Error('The article of the highlight is gone.');
    const range = locatePageSelection(article.content, selection);
    if (hasHighlight(articleId, selection.text, range && article.content.slice(range.from, range.to))) return null;
    const located = range && createLocated(articleId, article.updated_at, range);
    return { located: Boolean(located), nodeId: located || createUnlocated(articleId, selection.text) };
  });
  if (!added) return 'exists';
  scheduleMirrorSync([added.nodeId]);
  notifyWorkspaceContentChanged(null, { workspaceScope: { kind: 'nodes', nodeIds: [articleId, added.nodeId], structure: true } });
  return added.located ? 'added' : 'unlocated';
}
