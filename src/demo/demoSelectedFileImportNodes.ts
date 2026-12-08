import type { NodeResourceReference } from '../../lib/core/database/nodeResourceReferences';
import { hashTextBody } from '../../lib/core/database/textBodyHash';
import type { PreparedImportRecord } from '../../lib/core/import/contract';
import type { PreparedBookNode } from '../../lib/core/import/epub/epubPreparedBook';
import type { EpubImportReleaseMode } from '../../lib/core/import/epub/epubReadingMode';
import { createEpubGeneratedNodeId } from '../../lib/core/import/epubGeneratedNodeIdentity';
import { importedTitleCandidate } from '../../lib/core/import/importedTitleCandidate';
import { resolveNodeOpeningText } from '../../lib/core/nodes/nodeOpeningPreview';
import { buildSequentialReadingSourcePatch } from '../../lib/core/review/sequentialReading';
import type { Node } from '../features/nodes/model/nodeTypes';
import { INBOX_NODE_ID } from '../features/nodes/model/specialNodes';
import { getCurrentReviewSchedulerSettings } from '../features/settings/model/reviewSchedulerSettings';
import type { WorkspacePersistedState } from '../store/workspaceStore';

import { appendManualChildOrder } from './demoMarkdownImportBuild';

export interface DemoImportItem {
  prepared: PreparedImportRecord;
  resources: NodeResourceReference[];
  chapters?: (PreparedBookNode & { resourceReferences: NodeResourceReference[] })[];
  epubReleaseMode?: EpubImportReleaseMode;
}

/** Mirrors the mobile import: one topic per file under Inbox, an EPUB's chapters nested below it, no reading profile. */
export function applyDemoImportItems(state: WorkspacePersistedState, items: DemoImportItem[], nowIso: string) {
  const titles = new Set(Object.values(state.nodesById).filter(node => !node.deletedAt).map(node => node.title));
  const nodes: Node[] = [];
  const rootIds: string[] = [];
  for (const item of items) {
    const root = createRootNode(item, titles);
    titles.add(root.title);
    rootIds.push(root.id);
    nodes.push(root, ...createChapterNodes(root, item));
  }
  const nodesById = { ...state.nodesById };
  nodes.forEach(node => { nodesById[node.id] = node; });
  let inbox = nodesById[INBOX_NODE_ID];
  for (const id of rootIds) inbox = appendManualChildOrder(inbox, id, nowIso);
  nodesById[INBOX_NODE_ID] = inbox!;
  const newIds = nodes.map(node => node.id);
  const next: WorkspacePersistedState = {
    ...state,
    activeNodeId: rootIds[0]!,
    nodeOrder: [...state.nodeOrder, ...newIds],
    nodesById,
    rendererBoundaryKeepNodeIds: [...new Set([...(state.rendererBoundaryKeepNodeIds ?? []), ...newIds])]
  };
  return applyReadingModes(next, items, rootIds, nowIso);
}

function createRootNode(item: DemoImportItem, titles: Set<string>): Node {
  const { prepared } = item;
  let sequence = 1;
  let title = importedTitleCandidate(prepared.nodeTitle);
  while (titles.has(title)) title = importedTitleCandidate(prepared.nodeTitle, ++sequence);
  return {
    id: `demo-local-file-${crypto.randomUUID()}`, parentNodeId: INBOX_NODE_ID, kind: 'topic', title,
    content: prepared.content, isTitleManual: true, hideTitleHeading: prepared.hideTitleHeading,
    openingText: resolveNodeOpeningText(prepared.content, title), anchorLink: null,
    reading: null, reveal: null, review: null, resourceReferences: item.resources,
    bodyStatus: 'ready', hasContent: true, createdAt: prepared.importedAt, updatedAt: prepared.importedAt,
    ...(item.chapters?.length ? { manualChildOrder: [] } : {})
  };
}

function createChapterNodes(root: Node, item: DemoImportItem): Node[] {
  const byId = new Map<string, Node>();
  const ids = new Map<string, string>();
  for (const chapter of item.chapters ?? []) {
    const id = createEpubGeneratedNodeId(hashTextBody(`${item.prepared.sourceFingerprint}\u001f${chapter.key}`));
    ids.set(chapter.key, id);
    const parent = (chapter.parentKey ? byId.get(ids.get(chapter.parentKey) ?? '') : undefined) ?? root;
    const rootFields = { ...root };
    delete rootFields.manualChildOrder;
    byId.set(id, {
      ...rootFields, id, parentNodeId: parent.id, title: chapter.title, content: chapter.content,
      hideTitleHeading: chapter.hideTitleHeading, resourceReferences: chapter.resourceReferences,
      openingText: resolveNodeOpeningText(chapter.content, chapter.title)
    });
    parent.manualChildOrder = [...(parent.manualChildOrder ?? []), id];
  }
  return [...byId.values()].map(({ manualChildOrder, ...node }) =>
    (manualChildOrder?.length ? { ...node, manualChildOrder } : node));
}

/** An EPUB's reading mode decides whether its chapters are released one by one or all at once. */
function applyReadingModes(state: WorkspacePersistedState, items: DemoImportItem[], rootIds: string[], nowIso: string) {
  let next = state;
  items.forEach((item, index) => {
    if (!item.epubReleaseMode) return;
    const patch = buildSequentialReadingSourcePatch({
      defaultPriority: getCurrentReviewSchedulerSettings().pushQueue.defaultPriority,
      enabled: item.epubReleaseMode === 'sequential', nodeOrder: next.nodeOrder, nodesById: next.nodesById,
      now: nowIso, sourceNodeId: rootIds[index]!
    });
    if (patch) next = { ...next, nodesById: patch.nodesById };
  });
  return next;
}
