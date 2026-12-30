import { resolveNodeOpeningText } from '../../lib/core/nodes/nodeOpeningPreview';
import { extractUniqueArticleTitleHeading } from '../features/nodes/model/articleTitleHeading';
import { resolveNodeDerivedTitle } from '../features/nodes/model/nodeDerivedTitle';
import { isProtectedRootNode } from '../features/nodes/model/specialNodes';
import { canSaveNodeText } from '../shared/ui/nodeTextSaveBudget';
import { patchWorkspaceRecord, recordWorkspaceRecordPatch } from '../shared/workspaceRecordPatch';

import {
  isEditorInputDiagnosticEnabled,
  readEditorInputDiagnosticTime
} from './workspaceEditorInputDiagnostics';
import {
  createUpdateNodeContentLocalState,
  createUpdateNodeContentMetrics,
  logUpdateNodeContentDiagnostic,
  type UpdateNodeContentLocalState,
  type UpdateNodeContentMetrics
} from './workspaceNodeContentUpdateDiagnostics';
import { markNodeContentEdited } from './workspaceNodeContentVersionGuard';
import { isNodeDocumentLoaded } from './workspaceRendererBoundary';
import type { WorkspaceState } from './workspaceStore';
import { scheduleNodeContentRuntimePersist } from './workspaceStoreContentRuntimePersist';
import { syncTextAnchorLocatorsForParentContent } from './workspaceTextAnchorLocatorSync';

type WorkspaceSet = (partial: WorkspaceState | Partial<WorkspaceState> | ((state: WorkspaceState) => WorkspaceState | Partial<WorkspaceState>)) => void;
type WorkspaceNode = WorkspaceState['nodesById'][string];

function resolveContentTitle(node: WorkspaceNode, content: string, deriveTitle?: boolean) {
  if (deriveTitle) return resolveNodeDerivedTitle(node, content);
  return node.kind === 'topic' ? extractUniqueArticleTitleHeading(content)?.title ?? node.title : node.title;
}

function resolveNodeContentUpdateBlockReason(state: WorkspaceState, nodeId: string, node: WorkspaceNode) {
  if (!isNodeDocumentLoaded(node)) {
    return 'document-not-loaded';
  }
  if (isProtectedRootNode(node)) {
    return 'protected-root-node';
  }
  return null;
}

type ContentUpdateOptions = NonNullable<Parameters<WorkspaceState['updateNodeContent']>[2]>;

function prepareNodeContentLocalState(args: ContentUpdateOptions & {
  buildHeavyPatch: boolean;
  content: string;
  diagnosticsEnabled: boolean;
  localState: UpdateNodeContentLocalState;
  metrics: UpdateNodeContentMetrics;
  nodeId: string;
  state: WorkspaceState;
}) {
  const guardStartedAt = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() : 0;
  const node = args.state.nodesById[args.nodeId];
  if (!node) {
    args.metrics.wasGuarded = true;
    args.metrics.guardReason = 'node-missing';
    args.metrics.guardMs = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() - guardStartedAt : 0;
    return args.state;
  }
  const blockReason = resolveNodeContentUpdateBlockReason(args.state, args.nodeId, node);
  if (blockReason) {
    args.metrics.wasGuarded = true;
    args.metrics.guardReason = blockReason;
    args.metrics.guardMs = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() - guardStartedAt : 0;
    return args.state;
  }
  args.metrics.guardMs = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() - guardStartedAt : 0;
  const timestamp = new Date().toISOString();
  const nextNode = prepareNextContentNode(node, args.content, timestamp, args);
  if (args.frontmatter !== undefined) nextNode.frontmatter = args.frontmatter;
  if (!canSaveNodeText(nextNode)) return args.state;
  if (args.newImageReferences?.length) nextNode.pendingImageReferences = [...new Map(
    [...node.pendingImageReferences ?? [], ...args.newImageReferences].map(reference => [reference.storage_key, reference])).values()];
  if (args.baseVersionId !== undefined) nextNode.currentVersionId = args.baseVersionId;
  args.localState.nextNodeForSync = nextNode;
  args.localState.nodeOrderForSync = args.state.nodeOrder;
  if (args.buildHeavyPatch) {
    const locatorSync = syncTextAnchorLocatorsForNextContentNode(args, nextNode, timestamp, node.content);
    args.localState.locatorUpdatedNodesForSync = locatorSync.updatedNodes;
    return { nodesById: locatorSync.nextNodesById };
  }
  return {
    nodesById: patchWorkspaceRecord(args.state.nodesById, { [args.nodeId]: nextNode })
  };
}

function prepareNextContentNode(
  node: WorkspaceNode,
  content: string,
  timestamp: string,
  args: { deriveTitle?: boolean | undefined; diagnosticsEnabled: boolean; metrics: UpdateNodeContentMetrics; preserveTitle?: boolean }
) {
  const nextNodeStartedAt = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() : 0;
  const title = args.preserveTitle ? node.title : resolveContentTitle(node, content, args.deriveTitle);
  const nextNode: WorkspaceNode = {
    ...node,
    bodyStatus: content.trim().length > 0 ? 'ready' : 'empty',
    content,
    hasContent: content.trim().length > 0,
    hideTitleHeading: false,
    title,
    openingText: resolveNodeOpeningText(content, title),
    updatedAt: timestamp
  };
  args.metrics.nextNodeMs = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() - nextNodeStartedAt : 0;
  return nextNode;
}

function syncTextAnchorLocatorsForNextContentNode(
  args: {
    content: string;
    diagnosticsEnabled: boolean;
    keptText?: ContentUpdateOptions['keptText'];
    metrics: UpdateNodeContentMetrics;
    nodeId: string;
    state: WorkspaceState;
  },
  nextNode: WorkspaceNode,
  timestamp: string,
  previousContent: string
) {
  const cloneStartedAt = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() : 0;
  const nextNodesByIdForLocatorSync = patchWorkspaceRecord(args.state.nodesById, { [args.nodeId]: nextNode });
  args.metrics.cloneNodesByIdMs = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() - cloneStartedAt : 0;
  const syncStartedAt = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() : 0;
  const locatorSync = syncTextAnchorLocatorsForParentContent({
    excludedNodeIds: new Set(args.state.trashedNodeIds),
    ...(args.keptText ? { keptText: args.keptText } : {}),
    nextContent: args.content,
    nodesById: nextNodesByIdForLocatorSync,
    parentNodeId: args.nodeId,
    previousContent,
    timestamp
  });
  args.metrics.syncMs = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() - syncStartedAt : 0;
  if (locatorSync.diagnostics) {
    args.metrics.syncDiagnostics = locatorSync.diagnostics;
  }
  recordWorkspaceRecordPatch(args.state.nodesById, locatorSync.nextNodesById,
    [args.nodeId, ...locatorSync.updatedNodes.map(node => node.id)]);
  return locatorSync;
}

function collectUpdateNodeContentLocalState(args: ContentUpdateOptions & {
  buildHeavyPatch: boolean;
  content: string;
  diagnosticsEnabled: boolean;
  metrics: UpdateNodeContentMetrics;
  nodeId: string;
  preserveTitle?: boolean;
  set: WorkspaceSet;
}) {
  const localState = createUpdateNodeContentLocalState();
  const setStartedAt = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() : 0;
  args.set((state) => prepareNodeContentLocalState({ ...args, localState, state }));
  args.metrics.setMs = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() - setStartedAt : 0;
  return localState;
}

async function updateNodeContent(
  set: WorkspaceSet,
  nodeId: string,
  content: string,
  options: ContentUpdateOptions = {}
) {
  const diagnosticsEnabled = isEditorInputDiagnosticEnabled();
  const metrics = createUpdateNodeContentMetrics(diagnosticsEnabled);
  const publishLocal = options.publishLocal !== false;
  const localState = collectUpdateNodeContentLocalState({
    ...options,
    buildHeavyPatch: publishLocal,
    content,
    diagnosticsEnabled,
    metrics,
    nodeId,
    ...(options.preserveTitle === undefined ? {} : { preserveTitle: options.preserveTitle }),
    set
  });
  if (!localState.nextNodeForSync) {
    if (diagnosticsEnabled) {
      logUpdateNodeContentDiagnostic({ applied: false, contentLength: content.length, localState, metrics, nodeId });
    }
    options.historySave?.reject();
    return false;
  }
  const nextNodeForSync = localState.nextNodeForSync;
  const version = markNodeContentEdited(nodeId);
  const runtimePatchStartedAt = diagnosticsEnabled ? readEditorInputDiagnosticTime() : 0;
  const applied = true;
  scheduleNodeContentRuntimePersist({
    historySave: options.historySave,
    baseContent: options.baseContent,
    ...(options.frontmatter === undefined ? {} : { frontmatter: options.frontmatter }),
    ...(options.keptText ? { keptText: options.keptText } : {}),
    contentLength: content.length,
    diagnosticsEnabled,
    localState,
    metrics,
    nextNodeForSync,
    set,
    version
  });
  metrics.runtimePatchMs = diagnosticsEnabled ? readEditorInputDiagnosticTime() - runtimePatchStartedAt : 0;
  metrics.runtimeAwaitContinuationGapMs = diagnosticsEnabled
    ? metrics.runtimePatchMs - metrics.runtimeApplyTotalMs
    : 0;
  metrics.rendererRuntimeGapMs = diagnosticsEnabled
    ? metrics.runtimePatchMs - metrics.runtimeMutationMs - metrics.runtimeSetMs - metrics.runtimeCacheSyncMs
    : 0;
  if (diagnosticsEnabled) {
    logUpdateNodeContentDiagnostic({ applied, contentLength: content.length, localState, metrics, nodeId });
  }
  return applied;
}

export function createUpdateNodeContentAction(set: WorkspaceSet): WorkspaceState['updateNodeContent'] {
  return (nodeId, content, options) => updateNodeContent(set, nodeId, content, options);
}
