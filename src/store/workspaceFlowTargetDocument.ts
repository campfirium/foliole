import { waitForPreparedBody } from '../shared/lib/documents/preparedBodyWait';
import { prepareTopicImages } from '../shared/lib/documents/topicImagePreparation';
import { patchWorkspaceRecord } from '../shared/workspaceRecordPatch';

import { isNodeDocumentLoaded, mergeWorkspaceNodeDocument, type WorkspaceNodeDocument } from './workspaceRendererBoundary';
import type { WorkspaceState } from './workspaceStoreTypes';

export interface FlowTargetDocument {
  document: WorkspaceNodeDocument;
  isCurrent: () => boolean;
  nodeId: string;
}

async function readFlowTargetDocument(nodeId: string): Promise<FlowTargetDocument | null> {
  // The loader reads the workspace store, which is itself built from the Flow actions that call this.
  const loader = await import('./workspaceNodeDocumentLoader');
  if (loader.shouldSkipNodeDocumentPreparation(nodeId)) return null;
  const document = await loader.loadWorkspaceNodeDocument(nodeId, {});
  return document
    ? { document, isCurrent: () => loader.isWorkspaceNodeDocumentResultCurrent(nodeId, document), nodeId }
    : null;
}

// The body is held outside the store until the switch itself: an extra topic change would make an open Flow reload its
// queue and cancel the request waiting here. A failed read still switches, so the target shows its own retry state.
export async function loadFlowTargetDocument(nodesById: WorkspaceState['nodesById'], nodeId: string | null | undefined) {
  const node = nodeId ? nodesById[nodeId] : undefined;
  if (!node || isNodeDocumentLoaded(node)) return null;
  let target: FlowTargetDocument | null = null;
  await waitForPreparedBody(readFlowTargetDocument(node.id).then((loaded) => {
    target = loaded;
    return prepareTopicImages(loaded?.document.content);
  }, () => undefined));
  return target as FlowTargetDocument | null;
}

export function withFlowTargetDocument(nodesById: WorkspaceState['nodesById'], target: FlowTargetDocument | null) {
  const node = target ? nodesById[target.nodeId] : undefined;
  if (!target || !node || isNodeDocumentLoaded(node) || !target.isCurrent()) return nodesById;
  return patchWorkspaceRecord(nodesById, { [target.nodeId]: mergeWorkspaceNodeDocument(node, target.document) });
}
