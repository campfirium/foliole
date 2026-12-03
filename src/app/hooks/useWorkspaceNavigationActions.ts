import { useCallback } from 'react';

import { commitActiveNodeRename } from '../../features/nodes/components/nodeRenameCommitCapability';
import type { NodeAnchorLink } from '../../features/nodes/model/nodeTypes';
import { hasWorkspaceRuntimeRepository } from '../../shared/platform/workspaceRuntimeRepository';
import type { WorkspaceBrowseRootIntent } from '../../store/workspaceBrowseRoot';
import type { NodeNavigationResult } from '../../store/workspaceNavigation';
import { isNodeDocumentLoaded } from '../../store/workspaceRendererBoundary';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { isNavigationGenerationCurrent, nextNavigationGeneration } from './navigationRequestGeneration';
import { finishWaitingNavigationStep, needsPreparedBody, runAfterPreparedBody } from './preparedNavigationStep';

export function useNavigationAction(
  action: () => NodeNavigationResult | null,
  flushActiveEditorTransaction: (sourceNodeId?: string | null) => boolean,
  flushPendingEditorDraft: () => void,
  flushPendingEditorDraftImmediately: () => Promise<boolean>,
  prepareForNavigation: (nodeIdOverride?: string | null) => void,
  finalize: (result: NodeNavigationResult | null) => void,
  resolveTargetNodeId: () => string | null,
  markRequested: (nodeId: string) => void,
  ensureNodeReady: (nodeId: string) => Promise<void>
) {
  return useCallback(async () => {
    await finishWaitingNavigationStep();
    const requestToken = nextNavigationGeneration();
    const sourceNodeId = useWorkspaceStore.getState().activeNodeId;
    if (!resolveTargetNodeId()) {
      action();
      return;
    }
    const settleEdits = async () => {
      if (!flushActiveEditorTransaction(sourceNodeId)) {
        flushPendingEditorDraft();
      }
      return await commitActiveNodeRename() && await flushPendingEditorDraftImmediately();
    };
    if (!await settleEdits()) {
      return;
    }
    const targetNodeId = resolveTargetNodeId();
    if (!targetNodeId) {
      action();
      return;
    }
    markRequested(targetNodeId);
    const move = () => {
      prepareForNavigation(sourceNodeId);
      finalize(action());
      void ensureNodeReady(targetNodeId);
    };
    if (!needsPreparedBody(targetNodeId)) {
      move();
      return;
    }
    const isCurrent = () => isNavigationGenerationCurrent(requestToken)
      && useWorkspaceStore.getState().activeNodeId === sourceNodeId;
    await runAfterPreparedBody(targetNodeId, isCurrent, async () => {
      // Typing may have continued in the old topic while the body loaded.
      if (await settleEdits() && isCurrent()) move();
    });
  }, [
    action,
    ensureNodeReady,
    finalize,
    flushActiveEditorTransaction,
    flushPendingEditorDraft,
    flushPendingEditorDraftImmediately,
    markRequested,
    prepareForNavigation,
    resolveTargetNodeId
  ]);
}

export function useSelectNodeAction(
  activeNodeId: string | null,
  action: (nodeId: string, browseRootIntent?: WorkspaceBrowseRootIntent) => NodeNavigationResult | null,
  prepareForNavigation: (nodeIdOverride?: string | null) => void,
  flushActiveEditorTransaction: (sourceNodeId?: string | null) => boolean,
  flushPendingEditorDraft: () => void,
  flushPendingEditorDraftImmediately: () => Promise<boolean>,
  finalize: (result: NodeNavigationResult | null) => void,
  markRequested: (nodeId: string) => void,
  ensureNodeReady: (nodeId: string) => Promise<void>,
  openPreparedNode: (
    nodeId: string,
    focusAnchor?: NodeNavigationResult['focusAnchor'],
    browseRootIntent?: WorkspaceBrowseRootIntent
  ) => Promise<void>
) {
  return useCallback(
    async (
      nodeId: string,
      focusAnchor: NodeAnchorLink | null = null,
      browseRootIntent: WorkspaceBrowseRootIntent = 'current-context'
    ) => {
      nextNavigationGeneration();
      if (focusAnchor && activeNodeId === nodeId) {
        markRequested(nodeId);
        if (!flushActiveEditorTransaction(activeNodeId)) {
          flushPendingEditorDraft();
        }
        finalize({ focusAnchor, nodeId });
        return;
      }
      const targetNode = useWorkspaceStore.getState().nodesById[nodeId];
      if (targetNode && !isNodeDocumentLoaded(targetNode) && hasWorkspaceRuntimeRepository()) {
        await openPreparedNode(nodeId, focusAnchor, browseRootIntent);
        return;
      }

      markRequested(nodeId);
      if (!flushActiveEditorTransaction(activeNodeId)) {
        flushPendingEditorDraft();
      }
      prepareForNavigation();
      const result = action(nodeId, browseRootIntent);
      finalize(result ? { ...result, focusAnchor } : result);
      void flushPendingEditorDraftImmediately();
      void ensureNodeReady(nodeId);
    },
    [
      action,
      activeNodeId,
      ensureNodeReady,
      finalize,
      flushActiveEditorTransaction,
      flushPendingEditorDraft,
      flushPendingEditorDraftImmediately,
      markRequested,
      openPreparedNode,
      prepareForNavigation
    ]
  );
}
