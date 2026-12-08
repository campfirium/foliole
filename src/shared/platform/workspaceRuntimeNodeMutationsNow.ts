import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type { NativeSplitTopicMutationArgs, NativeSplitTopicOptions, NativeSplitTopicPreview, NativeSplitTopicSourceChanged } from '../../../lib/platform/nativeNodeMutationContract';

import { getRuntimeInvoke } from './runtimeInvoke';
import { logRuntimeError } from './runtimeLogging';
import { resolvePendingNodeSync, stagePendingNodeSync } from './workspacePendingNodeSync';
import {
  isCreateNodeMutationPatchResult,
  isNodeMutationPatchResult
} from './workspaceRuntimeMutationResults';
import { createWorkspaceRuntimeNodeSnapshot } from './workspaceRuntimeNodeRepository';
import type {
  WorkspaceNodeMutationPatchResult,
  WorkspaceRuntimeNode
} from './workspaceRuntimeTypes';

export type RuntimeNodeContentMutationDiagnostics = {
  invokeMs?: number;
  resultCheckMs?: number;
  snapshotMs?: number;
};

function readNowMs() {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

function resolveCreateWorkspaceNodeCommand(kind: WorkspaceRuntimeNode['kind']) {
  if (kind === 'folder') return NATIVE_COMMANDS.createFolder;
  if (kind === 'topic') return NATIVE_COMMANDS.createTopic;
  if (kind === 'item') return NATIVE_COMMANDS.createItem;
  return null;
}

function toNodeAnchorLocatorUpdatePayload(node: WorkspaceRuntimeNode) {
  if (!node.anchorLink) {
    throw new Error(`missing anchor link for ${node.id}`);
  }
  return {
    nodeId: node.id,
    anchorLink: node.anchorLink,
    imageRegions: node.imageRegions ?? null,
    updatedAt: node.updatedAt
  };
}

export async function saveCreatedWorkspaceNodeMutationSnapshot(args: {
  newImageReferences?: readonly import('../../../lib/core/sync/localContentEditResources').ContentImageReference[];
  activeNodeId?: string | null;
  node: WorkspaceRuntimeNode;
}): Promise<WorkspaceNodeMutationPatchResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  const command = resolveCreateWorkspaceNodeCommand(args.node.kind);
  const payload = createWorkspaceRuntimeNodeSnapshot(args.node);
  if (!runtimeInvoke || !command) {
    stagePendingNodeSync(payload, { optimistic: true });
    return null;
  }
  stagePendingNodeSync(payload, { optimistic: true });
  try {
    const result = await runtimeInvoke(command, {
      ...payload,
      ...(args.newImageReferences?.length ? { newImageReferences: args.newImageReferences } : {}),
      activeNodeId: args.activeNodeId ?? null
    });
    if (!isCreateNodeMutationPatchResult(result)) {
      return null;
    }
    resolvePendingNodeSync(payload.nodeId, payload.updatedAt);
    return result;
  } catch (error) {
    logRuntimeError('runtime sync failed', {
      area: 'native',
      action: 'sync_create_node_mutation',
      command,
      fallback: 'none',
      error
    });
    return null;
  }
}

export async function savePdfImageExcerptNodeMutation(args: {
  activeNodeId: string;
  attachmentId: string;
  bytesBase64: string;
  node: WorkspaceRuntimeNode;
}): Promise<WorkspaceNodeMutationPatchResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) return null;
  const payload = createWorkspaceRuntimeNodeSnapshot(args.node);
  stagePendingNodeSync(payload, { optimistic: true });
  try {
    const result = await runtimeInvoke(NATIVE_COMMANDS.createPdfImageExcerpt, {
      ...payload,
      activeNodeId: args.activeNodeId,
      attachmentId: args.attachmentId,
      bytesBase64: args.bytesBase64,
      originalName: typeof (payload.anchorLink?.locator as { page?: number } | undefined)?.page === 'number'
        ? `pdf-image-excerpt-page-${(payload.anchorLink?.locator as { page: number }).page}.png`
        : 'image-excerpt.png'
    });
    if (!isCreateNodeMutationPatchResult(result)) return null;
    resolvePendingNodeSync(payload.nodeId, payload.updatedAt);
    return result;
  } catch (error) {
    logRuntimeError('runtime sync failed', {
      area: 'native', action: 'create_pdf_image_excerpt', command: NATIVE_COMMANDS.createPdfImageExcerpt,
      fallback: 'none', error
    });
    return null;
  }
}

export async function saveWorkspaceNodeContentMutationWithAnchors(args: {
  affectedAnchorNodes: WorkspaceRuntimeNode[];
  diagnostics?: RuntimeNodeContentMutationDiagnostics;
  diagnosticsEnabled?: boolean;
  expectedNodeTimestamps?: Array<{ nodeId: string; updatedAt: string }>;
  nodeOrder: string[];
  parentNode: WorkspaceRuntimeNode;
}): Promise<WorkspaceNodeMutationPatchResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const snapshotStartedAt = args.diagnostics ? readNowMs() : 0;
  const parent = createWorkspaceRuntimeNodeSnapshot(args.parentNode, args.nodeOrder.indexOf(args.parentNode.id));
  if (args.diagnostics) {
    args.diagnostics.snapshotMs = readNowMs() - snapshotStartedAt;
  }
  try {
    const invokeStartedAt = args.diagnostics ? readNowMs() : 0;
    const result = await runtimeInvoke(NATIVE_COMMANDS.updateNodeContentWithAnchors, {
      parent,
      ...(args.expectedNodeTimestamps ? { expectedNodeTimestamps: args.expectedNodeTimestamps } : {}),
      ...(args.parentNode.contentEdit ? { edit: args.parentNode.contentEdit } : {}),
      affectedAnchors: args.affectedAnchorNodes.map(toNodeAnchorLocatorUpdatePayload),
      ...(args.diagnosticsEnabled ? { diagnostics: true } : {})
    });
    if (args.diagnostics) {
      args.diagnostics.invokeMs = readNowMs() - invokeStartedAt;
    }
    const resultCheckStartedAt = args.diagnostics ? readNowMs() : 0;
    const checkedResult = isNodeMutationPatchResult(result) ? result : null;
    if (args.diagnostics) {
      args.diagnostics.resultCheckMs = readNowMs() - resultCheckStartedAt;
    }
    return args.parentNode.contentEdit && !checkedResult?.contentEdit ? null : checkedResult;
  } catch (error) {
    logRuntimeError('runtime sync failed', {
      area: 'native',
      action: 'sync_node_content_with_anchors_mutation',
      command: NATIVE_COMMANDS.updateNodeContentWithAnchors,
      fallback: 'none',
      error
    });
    return null;
  }
}

export type SaveSplitTopicWorkspaceMutationArgs = {
  activeNodeId: string;
  expectedSourceRevision: string;
  generatedNodes: WorkspaceRuntimeNode[];
  nodeOrder: string[];
  sourceNodeId: string;
  sourceParentNodeId: string | null;
} & ({ deletedAt: string; disposition: 'replace'; splitOptions: NativeSplitTopicOptions } | { disposition: 'keep-as-parent' });

export async function loadSplitTopicWorkspacePreview(sourceNodeId: string): Promise<NativeSplitTopicPreview | null> {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('split topic runtime unavailable');
  return invoke(NATIVE_COMMANDS.loadSplitTopicPreview, { sourceNodeId });
}

export async function saveSplitTopicWorkspaceMutation(
  args: SaveSplitTopicWorkspaceMutationArgs
): Promise<WorkspaceNodeMutationPatchResult | NativeSplitTopicSourceChanged | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  try {
    const source = {
      activeNodeId: args.activeNodeId,
      expectedSourceRevision: args.expectedSourceRevision,
      generatedNodes: args.generatedNodes.map((node) =>
        createWorkspaceRuntimeNodeSnapshot(node, args.nodeOrder.indexOf(node.id))
      ),
      nodeOrder: args.nodeOrder,
      sourceNodeId: args.sourceNodeId,
      sourceParentNodeId: args.sourceParentNodeId
    };
    const payload: NativeSplitTopicMutationArgs = args.disposition === 'replace'
      ? { ...source, disposition: 'replace', deletedAt: args.deletedAt, splitOptions: args.splitOptions }
      : { ...source, disposition: 'keep-as-parent' };
    const result = await runtimeInvoke(NATIVE_COMMANDS.splitTopic, payload);
    if (result && 'status' in result && result.status === 'source-changed') return result;
    return isNodeMutationPatchResult(result) ? result : null;
  } catch (error) {
    logRuntimeError('runtime sync failed', {
      area: 'native',
      action: 'split_topic',
      command: NATIVE_COMMANDS.splitTopic,
      fallback: 'none',
      error
    });
    return null;
  }
}
