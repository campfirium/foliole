import type { WorkspaceSnapshot } from '../../../lib/core/database/workspaceSnapshot';
import { normalizeWorkspaceSnapshot } from '../../../lib/core/database/workspaceSnapshotContract';
import type { ReadwiseRemoteLifecycleState } from '../../../lib/core/readwise/readwiseRemoteLifecycle';
import type { PersistedNodeViewState } from '../../../lib/platform/persistedNodeViewState';
import type { EditorTextAnchorDecoration } from '../../features/editor/adapters/EditorAdapter';
import { collectDocumentTextAnchorDecorations } from '../../features/editor/model/documentTextAnchorDecorations';
import { extractImportedHeadingTitle } from '../lib/importedHeadingTitle';
import { getStoredAppLocale } from '../localization/appLanguage';
import { translate } from '../localization/translations';
import {
  isCanonicalTrashedNodeId,
  isCanonicalVisibleNodeId,
  selectCanonicalTrashedNodeIds,
  selectCanonicalVisibleNodeIds
} from '../workspaceCanonicalSelectors';

import { scopeCompanionArticleSnapshot } from './companion/reading/companionArticleSnapshot';
import type { CompanionPdfReadingContext } from './companion/reading/companionPdfTextResume';

export type { CompanionRecentArticle } from './companionBrowseLists';

export interface CompanionReadableArticle {
  currentVersionId?: string | null;
  bodyBlobHash?: string | null;
  bodyStatus?: 'empty' | 'failed' | 'fetching' | 'missing' | 'ready';
  content: string;
  /** The Topic's YAML block, shown as its properties above the body. */
  frontmatter?: string | null;
  /** Only a page that shows the title itself, such as the Feed reader, hides the body's own title. */
  hideTitleHeading: boolean;
  isTrashed?: boolean;
  loadedNodeContentById?: Record<string, string>;
  nodeId: string;
  persistedNodeViewState: PersistedNodeViewState | null;
  pdfAttachmentId: string | null;
  pdfResumeTextOffset?: number;
  pdfTextReading?: { context: CompanionPdfReadingContext; starts: { page: number; start: number }[] };
  readwiseRemoteLifecycle?: ReadwiseRemoteLifecycleState | null;
  reveal?: string | null;
  textAnchorDecorations: readonly EditorTextAnchorDecoration[];
  title: string;
}

export interface CompanionNodeDocument {
  current_version_id?: string | null;
  body_blob_hash: string | null;
  content: string;
  content_status: 'empty' | 'failed' | 'fetching' | 'missing' | 'ready';
  frontmatter?: string | null;
  id: string;
  pdf_attachment_id: string | null;
  reveal: string | null;
  title: string;
}

type CompanionReadableNode = WorkspaceSnapshot['nodesById'][string];

function hasReadableContent(node: CompanionReadableNode | undefined): node is CompanionReadableNode {
  return Boolean(node && (
    (typeof node.content === 'string' && node.content.trim()) ||
    node.bodyStatus === 'empty' ||
    node.bodyStatus === 'failed' ||
    node.bodyStatus === 'fetching' ||
    node.bodyStatus === 'missing'
  ));
}

function buildReadableArticle(node: CompanionReadableNode, persistedNodeViewState: PersistedNodeViewState | null) {
  return {
    currentVersionId: node.currentVersionId ?? null,
    bodyStatus: normalizeBodyStatus(node.bodyStatus) ?? 'ready' as const,
    bodyBlobHash: node.bodyBlobHash ?? null,
    content: node.content,
    ...(node.frontmatter ? { frontmatter: node.frontmatter } : {}),
    hideTitleHeading: false,
    nodeId: node.id,
    persistedNodeViewState,
    pdfAttachmentId: resolveReferencePdfAttachmentId(node),
    readwiseRemoteLifecycle: node.readwiseRemoteLifecycle ?? null,
    textAnchorDecorations: [],
    title: resolveCompanionArticleTitle(node)
  };
}

function resolveReferencePdfAttachmentId(node: CompanionReadableNode) {
  return node.attachments?.find((attachment) => attachment.role === 'reference' && attachment.mimeType === 'application/pdf')?.attachmentId ?? null;
}

function buildReadableArticleFromSnapshot(snapshot: WorkspaceSnapshot, node: CompanionReadableNode, isTrashed = false) {
  return {
    ...buildReadableArticle(node, snapshot.persistedNodeViewById?.[node.id] ?? null),
    ...(isTrashed ? { isTrashed } : {}),
    textAnchorDecorations: collectDocumentTextAnchorDecorations({
      activeNodeId: node.id,
      nodesById: snapshot.nodesById,
      parentContent: node.content,
      trashedNodeIds: selectCanonicalTrashedNodeIds(snapshot)
    })
  };
}

function normalizeBodyStatus(status: CompanionReadableNode['bodyStatus']) {
  return status === 'missing' || status === 'empty' || status === 'fetching' || status === 'failed' ? status : undefined;
}

export function resolveCompanionArticleTitle(node: CompanionReadableNode) {
  const headingTitle = extractImportedHeadingTitle(node.content);
  if (headingTitle) {
    return headingTitle;
  }
  return node.title.trim() || resolveCompanionUntitledLabel();
}

export function resolveReadableCompanionArticleByNodeId(
  snapshot: WorkspaceSnapshot | null,
  nodeId: string | null
): CompanionReadableArticle | null {
  const scoped = scopeCompanionArticleSnapshot(snapshot, nodeId);
  const normalizedSnapshot = scoped ? normalizeWorkspaceSnapshot(scoped) : null;
  if (!normalizedSnapshot || !nodeId || !isCanonicalVisibleNodeId(normalizedSnapshot, nodeId)) {
    return null;
  }
  const node = normalizedSnapshot.nodesById[nodeId];
  return node && hasReadableContent(node) ? buildReadableArticleFromSnapshot(normalizedSnapshot, node) : null;
}

export function resolveLoadedCompanionArticle(
  snapshot: WorkspaceSnapshot | null,
  document: CompanionNodeDocument | null,
  loadedNodeContentById: Record<string, string> = {}
): CompanionReadableArticle | null {
  if (!snapshot || !document) return null;
  snapshot = scopeCompanionArticleSnapshot(snapshot, document.id)!;
  const node = snapshot.nodesById[document.id];
  if (!node) return null;
  const hydratedSnapshot: WorkspaceSnapshot = {
    ...snapshot,
    nodesById: {
      ...snapshot.nodesById,
      [document.id]: {
        ...node,
        bodyBlobHash: document.body_blob_hash,
        currentVersionId: document.current_version_id ?? null,
        bodyStatus: document.content_status,
        content: document.content,
        frontmatter: document.frontmatter ?? null,
        reveal: document.reveal,
        title: document.title
      }
    }
  };
  const article = snapshot.trashedNodeIds.includes(document.id)
    ? resolveReadableCompanionTrashArticleByNodeId(hydratedSnapshot, document.id)
    : resolveReadableCompanionArticleByNodeId(hydratedSnapshot, document.id);
  return article ? {
    ...article,
    ...(Object.keys(loadedNodeContentById).length ? { loadedNodeContentById } : {}),
    pdfAttachmentId: document.pdf_attachment_id,
    reveal: document.reveal
  } : null;
}

/**
 * Lays an article already read from the database over a snapshot whose only change is what sits in Trash,
 * so moving an open article to Trash or back does not read its text again.
 */
export function rebaseLoadedCompanionArticle(snapshot: WorkspaceSnapshot | null, article: CompanionReadableArticle) {
  return resolveLoadedCompanionArticle(snapshot, { id: article.nodeId, current_version_id: article.currentVersionId ?? null,
    body_blob_hash: article.bodyBlobHash ?? null, content: article.content, frontmatter: article.frontmatter ?? null, content_status: article.bodyStatus ?? 'ready',
    pdf_attachment_id: article.pdfAttachmentId, reveal: article.reveal ?? null, title: article.title });
}

export function resolveReadableCompanionTrashArticleByNodeId(
  snapshot: WorkspaceSnapshot | null,
  nodeId: string | null
): CompanionReadableArticle | null {
  const scoped = scopeCompanionArticleSnapshot(snapshot, nodeId);
  const normalizedSnapshot = scoped ? normalizeWorkspaceSnapshot(scoped) : null;
  if (!normalizedSnapshot || !nodeId || !isCanonicalTrashedNodeId(normalizedSnapshot, nodeId)) {
    return null;
  }
  const node = normalizedSnapshot.nodesById[nodeId];
  return node && hasReadableContent(node) ? buildReadableArticleFromSnapshot(normalizedSnapshot, node, true) : null;
}

export function resolveReadableCompanionArticle(snapshot: WorkspaceSnapshot | null): CompanionReadableArticle | null {
  const normalizedSnapshot = snapshot ? normalizeWorkspaceSnapshot(snapshot) : null;
  if (!normalizedSnapshot) {
    return null;
  }

  const activeReadableArticle = resolveReadableCompanionArticleByNodeId(normalizedSnapshot, normalizedSnapshot.activeNodeId);
  if (activeReadableArticle) {
    return activeReadableArticle;
  }

  for (const nodeId of selectCanonicalVisibleNodeIds(normalizedSnapshot)) {
    const node = normalizedSnapshot.nodesById[nodeId];
    if (!hasReadableContent(node)) {
      continue;
    }
    return buildReadableArticleFromSnapshot(normalizedSnapshot, node);
  }

  return null;
}

export function resolveCompanionBrowseExitNodeId(snapshot: WorkspaceSnapshot | null, nodeId: string | null) {
  const normalizedSnapshot = snapshot ? normalizeWorkspaceSnapshot(snapshot) : null;
  if (!normalizedSnapshot || !nodeId || !isCanonicalVisibleNodeId(normalizedSnapshot, nodeId)) {
    return null;
  }
  const node = normalizedSnapshot.nodesById[nodeId];
  const parentNodeId = node?.parentNodeId ?? null;
  if (!parentNodeId || isCanonicalTrashedNodeId(normalizedSnapshot, parentNodeId)) {
    return null;
  }
  return normalizedSnapshot.nodesById[parentNodeId]?.kind === 'folder' ? parentNodeId : null;
}
export function resolveCompanionUntitledLabel() {
  return translate(getStoredAppLocale(), 'desktop.search.context.untitled');
}
