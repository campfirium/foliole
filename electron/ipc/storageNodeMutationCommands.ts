import { describeNodeBacklinkSourceChange, readNodeBacklinkSource, type NodeBacklinkSourceChange } from '../../lib/core/database/nodeBacklinks.js';
import { parseNewImageReferences } from '../../lib/core/sync/localContentEditResources.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { renameCollectionVirtualFolder } from '../agentControl/agentControlVirtualFolderLifecycle.js';
import { readCollectionVirtualFolderRow } from '../agentControl/agentControlVirtualFolders.js';
import { openDatabaseConnection } from '../database/connection.js';
import {
  replaceNodeOrder,
} from '../database/nodeMutations.js';
import { drainDirtyNodeSyncVersions } from '../database/nodeSyncVersionDrain.js';
import { restoreNodesWithParents, softDeleteNodesWithParents } from '../database/nodeTrashTransitions.js';
import {
  upsertVersionedNodeContentWithAnchors,
  upsertVersionedNodeSnapshot,
  createVersionedNodeSnapshot,
} from '../database/nodeVersionedMutations.js';
import { enqueueCoalescedWorkspaceSearchInvalidation } from '../database/searchIndexInvalidationCoalescer.js';
import { splitTopic } from '../database/splitTopicMutation.js';
import { moveNodesWithMirrorInputs } from '../mirror/mirrorNodeMove.js';
import { scheduleMirrorSync } from '../mirror/mirrorSyncScheduler.js';

import {
  parseNodeAnchorLocatorUpdateArray,
  asStringArray,
  asString,
  parseNodeCreationMutationArgs,
  parseNodeSnapshotArgs
} from './commandParsers.js';
import { alignCreatedTextAnchor } from './createNodeAnchorCheck.js';
import {
  parseMoveNodesArgs,
  parseRestoreNodesArgs,
  parseSoftDeleteNodesArgs
} from './nodeCommandArgs.js';
import { handlePermanentDeleteNodeCommand } from './permanentDeleteCommand.js';
import { parseSplitTopicArgs } from './splitTopicCommandArgs.js';
import { readObjectArg } from './storageCommandSupport.js';
import { handleLocalContentEditCommand } from './storageLocalContentEditCommand.js';
import { buildNodeMutationPatchResult, completeCreatedNodeCreation, completeWorkspaceMutation, type OriginWindow } from './storageNodeMutationResult.js';
import { notifyWorkspaceContentChanged } from './workspaceContentChangedEvents.js';

function readNowMs() {
  return performance.now();
}

function readElapsedMs(startedAt: number) {
  return readNowMs() - startedAt;
}

function buildNodeContentWithAnchorsResult(args: {
  affectedAnchors: ReturnType<typeof parseNodeAnchorLocatorUpdateArray>;
  backlinkSourceChange: NodeBacklinkSourceChange | undefined;
  diagnostics: Record<string, number>;
  originWindow: OriginWindow;
  parent: ReturnType<typeof parseNodeSnapshotArgs>;
  totalStartedAt: number;
}) {
  const startedAt = readNowMs();
  const result = buildNodeMutationPatchResult({
    workspaceScope: { kind: 'nodes', nodeIds: [args.parent.nodeId, ...args.affectedAnchors.map(node => node.nodeId)] },
    anchorUpdates: args.affectedAnchors,
    ...(args.backlinkSourceChange && { backlinkSourceChange: args.backlinkSourceChange }),
    nodes: [args.parent],
    originWindow: args.originWindow,
    updatedNodeIds: [args.parent.nodeId, ...args.affectedAnchors.map((node) => node.nodeId)]
  });
  args.diagnostics.buildResultMs = readElapsedMs(startedAt);
  args.diagnostics.totalMs = readElapsedMs(args.totalStartedAt);
  return { ...(result as object), diagnostics: args.diagnostics };
}

function handleCreateNodeCommand(args: Record<string, unknown>, kind: 'folder' | 'topic' | 'item', originWindow: OriginWindow) {
  const parsed = parseNodeCreationMutationArgs(args, kind);
  parsed.node.anchorLink = alignCreatedTextAnchor(openDatabaseConnection().driver, parsed.node.parentNodeId, parsed.node.anchorLink);
  const added = parseNewImageReferences(args.newImageReferences);
  const currentVersionId = added.length
    ? createVersionedNodeSnapshot(parsed.node, { newImageReferences: added })
    : createVersionedNodeSnapshot(parsed.node);
  scheduleMirrorSync([parsed.node.nodeId]);
  return completeCreatedNodeCreation(parsed, originWindow, currentVersionId);
}

function handleSoftDeleteNodeCommand(args: Record<string, unknown>, originWindow: OriginWindow) {
  const parsed = parseSoftDeleteNodesArgs(args);
  const { annotationHistory, readingNodeIds } = softDeleteNodesWithParents(parsed);
  scheduleMirrorSync([...parsed.nodeIds, ...(parsed.parentUpdates ?? []).map((parent) => parent.nodeId)]);
  notifyTrashReadingChanged(readingNodeIds);
  return completeWorkspaceMutation({ deletedNodeIds: parsed.nodeIds, ...(annotationHistory ? { annotationHistory } : {}) }, originWindow, { kind: 'nodes',
    nodeIds: [...parsed.nodeIds, ...parsed.parentUpdates?.map(parent => parent.nodeId) ?? []], structure: true });
}

/**
 * A move to or from Trash can free or retake a Sequential Reading slot. Every window, including the one that
 * made the change and merges the structural result itself, rereads just the changed reading states.
 */
function notifyTrashReadingChanged(readingNodeIds: readonly string[] | undefined) {
  if (!readingNodeIds?.length) return;
  notifyWorkspaceContentChanged(null, { requestSync: false,
    workspaceScope: { kind: 'nodes', nodeIds: [], readingNodeIds: [...readingNodeIds] } });
}

function handleSplitTopicCommand(args: Record<string, unknown>, originWindow: OriginWindow) {
  const parsed = parseSplitTopicArgs(args);
  const result = splitTopic(parsed);
  if ('status' in result) return result;
  scheduleMirrorSync([parsed.sourceNodeId, ...(result.createdNodeIds ?? []), ...(result.updatedNodeIds ?? [])]);
  return completeWorkspaceMutation(result, originWindow);
}

function parseExpectedNodeTimestamps(value: unknown) {
  if (!Array.isArray(value)) throw new Error('invalid expectedNodeTimestamps');
  return value.map(item => {
    const entry = readObjectArg(item, 'expectedNodeTimestamps');
    return {
      nodeId: asString(entry.nodeId, 'nodeId'),
      updatedAt: asString(entry.updatedAt, 'updatedAt')
    };
  });
}

function handleNodeContentWithAnchorsCommand(args: Record<string, unknown>, originWindow: OriginWindow) {
  const shouldReturnDiagnostics = args.diagnostics === true;
  const totalStartedAt = readNowMs();
  const diagnostics: Record<string, number> = {};
  const parseParentStartedAt = readNowMs();
  const parent = parseNodeSnapshotArgs(readObjectArg(args.parent, 'parent'));
  diagnostics.parseParentMs = readElapsedMs(parseParentStartedAt);
  const parseAnchorsStartedAt = readNowMs();
  const affectedAnchors = parseNodeAnchorLocatorUpdateArray(args.affectedAnchors, 'affectedAnchors');
  diagnostics.parseAnchorsMs = readElapsedMs(parseAnchorsStartedAt);
  const upsertStartedAt = readNowMs();
  const { driver } = openDatabaseConnection();
  const previous = readNodeBacklinkSource(driver, parent.nodeId, affectedAnchors.map(anchor => anchor.nodeId));
  const persistedAnchors = upsertVersionedNodeContentWithAnchors(parent, affectedAnchors, {
    searchInvalidation: { workspaceInvalidation: 'defer' },
    ...(args.expectedNodeTimestamps === undefined ? {} : { expectedNodeTimestamps: parseExpectedNodeTimestamps(args.expectedNodeTimestamps) })
  });
  diagnostics.upsertNodeMs = readElapsedMs(upsertStartedAt);
  const updateAnchorsStartedAt = readNowMs();
  diagnostics.updateAnchorsMs = readElapsedMs(updateAnchorsStartedAt);
  const enqueueSearchStartedAt = readNowMs();
  enqueueCoalescedWorkspaceSearchInvalidation([parent.nodeId]);
  diagnostics.enqueueSearchMs = readElapsedMs(enqueueSearchStartedAt);
  const scheduleMirrorStartedAt = readNowMs();
  scheduleMirrorSync([parent.nodeId, ...persistedAnchors.map((node) => node.nodeId)]);
  diagnostics.scheduleMirrorMs = readElapsedMs(scheduleMirrorStartedAt);
  const backlinkSourceChange = describeNodeBacklinkSourceChange(parent.nodeId, previous, readNodeBacklinkSource(driver, parent.nodeId));
  const result = buildNodeContentWithAnchorsResult({
    affectedAnchors: persistedAnchors,
    backlinkSourceChange,
    diagnostics,
    originWindow,
    parent,
    totalStartedAt
  });
  return shouldReturnDiagnostics ? result : omitNodeMutationDiagnostics(result);
}

function omitNodeMutationDiagnostics(result: object) {
  const rest = { ...result } as { diagnostics?: unknown };
  delete rest.diagnostics;
  return rest;
}

function handleUpdateNodeContentCommand(command: string, args: Record<string, unknown>, originWindow: OriginWindow) {
  const parsed = parseNodeSnapshotArgs(args);
  const collectionFolder = readCollectionVirtualFolderRow(parsed.nodeId);
  if (command === NATIVE_COMMANDS.updateNodeContent && collectionFolder && collectionFolder.title !== parsed.title) {
    const renamed = renameCollectionVirtualFolder({
      expectedUpdatedAt: collectionFolder.updated_at,
      id: parsed.nodeId,
      title: parsed.title,
      updatedAt: parsed.updatedAt
    });
    enqueueCoalescedWorkspaceSearchInvalidation(renamed.updatedNodeIds);
    return buildNodeMutationPatchResult({
      anchorUpdates: renamed.anchorUpdates,
      collectionRenames: renamed.collectionRenames,
      nodes: renamed.nodes,
      originWindow,
      updatedNodeIds: renamed.updatedNodeIds
    });
  }
  let backlinkSourceChange: NodeBacklinkSourceChange | undefined;
  const currentVersionId = upsertVersionedNodeSnapshot(parsed, {
    searchInvalidation: { workspaceInvalidation: 'defer' },
    onBacklinkSourceChange: change => { backlinkSourceChange = change; }
  });
  enqueueCoalescedWorkspaceSearchInvalidation([parsed.nodeId]);
  scheduleMirrorSync([parsed.nodeId]);
  return buildNodeMutationPatchResult({
    nodes: [{ ...parsed, ...(currentVersionId ? { currentVersionId } : {}) }],
    ...(backlinkSourceChange && { backlinkSourceChange }),
    originWindow, updatedNodeIds: [parsed.nodeId]
  });
}

export function handleNodeMutationCommand(command: string, args: Record<string, unknown>, originWindow: OriginWindow = null) {
  if (command === NATIVE_COMMANDS.createFolder) {
    return handleCreateNodeCommand(args, 'folder', originWindow);
  }
  if (command === NATIVE_COMMANDS.createTopic) {
    return handleCreateNodeCommand(args, 'topic', originWindow);
  }
  if (command === NATIVE_COMMANDS.splitTopic) {
    return handleSplitTopicCommand(args, originWindow);
  }
  if (command === NATIVE_COMMANDS.createItem) {
    return handleCreateNodeCommand(args, 'item', originWindow);
  }
  if (command === NATIVE_COMMANDS.updateNodeContent || command === NATIVE_COMMANDS.updateNodeReveal) {
    return handleUpdateNodeContentCommand(command, args, originWindow);
  }
  if (command === NATIVE_COMMANDS.updateNodeContentWithAnchors) {
    if (args.edit !== undefined) return handleLocalContentEditCommand(args, originWindow);
    return handleNodeContentWithAnchorsCommand(args, originWindow);
  }
  if (command === NATIVE_COMMANDS.flushDirtyNodeSyncVersions) {
    return drainDirtyNodeSyncVersions('foreground');
  }
  if (command === NATIVE_COMMANDS.replaceNodeOrder) {
    replaceNodeOrder(asStringArray(args.nodeIds, 'nodeIds'));
    return completeWorkspaceMutation(null, originWindow);
  }
  if (command === NATIVE_COMMANDS.moveNodes) {
    const { result, articleIds } = moveNodesWithMirrorInputs(parseMoveNodesArgs(args));
    scheduleMirrorSync([], articleIds);
    return completeWorkspaceMutation(result, originWindow, { kind: 'nodes',
      nodeIds: [...result.movedNodeIds, ...result.readings.map(node => node.nodeId),
        ...result.parentOrders.flatMap(order => order.parentNodeId ? [order.parentNodeId] : [])], structure: true });
  }
  if (command === NATIVE_COMMANDS.softDeleteNodes) {
    return handleSoftDeleteNodeCommand(args, originWindow);
  }
  if (command === NATIVE_COMMANDS.restoreNodes) {
    const parsed = parseRestoreNodesArgs(args);
    const { readingNodeIds, ...result } = restoreNodesWithParents(parsed);
    scheduleMirrorSync([...result.restoredNodeIds, ...(parsed.parentUpdates ?? []).map((parent) => parent.nodeId)]);
    notifyTrashReadingChanged(readingNodeIds);
    return completeWorkspaceMutation(result, originWindow, { kind: 'nodes',
      nodeIds: [...parsed.nodeIds, ...parsed.parentUpdates?.map(parent => parent.nodeId) ?? []], structure: true });
  }
  if (command === NATIVE_COMMANDS.deleteNodesPermanently) {
    return handlePermanentDeleteNodeCommand(args, originWindow);
  }
  return undefined;
}
