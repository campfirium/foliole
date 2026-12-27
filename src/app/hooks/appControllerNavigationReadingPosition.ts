import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

import { getPdfAnchorLocators, type Node } from '../../features/nodes/model/nodeTypes';
import { resolveTextAnchorLinkInContent } from '../../features/nodes/model/textAnchorResolution';
import { definedProps } from '../../shared/lib/definedProps';
import { logRuntimeWarning } from '../../shared/platform/runtimeLogging';
import { hasWorkspaceRuntimeRepository, loadReadingResumeFromRuntime } from '../../shared/platform/workspaceRuntimeRepository';
import type { NodeNavigationResult } from '../../store/workspaceNavigation';
import { isNodeDocumentLoaded } from '../../store/workspaceRendererBoundary';
import { useWorkspaceStore, type NodeViewState } from '../../store/workspaceStore';

import { buildAnchorViewState } from './anchorViewState';
import { flushVisibleReadingJump } from './appControllerSaveActiveNodeView';
import type { useWorkspaceSelectors } from './appControllerState';
import { currentNavigationGeneration, isNavigationGenerationCurrent } from './navigationRequestGeneration';
import { requestReadingPositionApply } from './readingPositionRequests';
import type { useAppRuntime } from './useAppRuntime';

function hasRestorableNodeViewState(viewState: NodeViewState | undefined) {
  return Boolean(viewState?.readingOffset !== undefined || viewState?.selection || (typeof viewState?.scrollTop === 'number' && viewState.scrollTop > 0));
}

// A position in a body that is now empty has nowhere to go, and a restore waiting for text would hold back reading
// progress and then move the caret on the first typed character.
function isEmptyDocument(nodeId: string) {
  const node = useWorkspaceStore.getState().nodesById[nodeId];
  return Boolean(node && node.content.length === 0 && isNodeDocumentLoaded(node));
}

function toCollapsedSelection(viewState: NodeViewState) {
  return viewState.selection
    ? {
        from: viewState.selection.from,
        to: viewState.selection.from
      }
    : null;
}

function resolveViewRestore(viewState: NodeViewState, targetViewportMode?: 'center') {
  if (!targetViewportMode && viewState.readingOffset !== undefined) {
    const position = viewState.readingOffset;
    return { selection: { from: position, to: position }, targetViewportMode: 'reading-position' as const };
  }
  return {
    scrollTop: viewState.scrollTop,
    selection: toCollapsedSelection(viewState),
    ...definedProps({ targetViewportMode })
  };
}

type DeferredAnchorNavigation = {
  generation: number;
  libraryScope: ReturnType<typeof useWorkspaceStore.getState>['libraryScope'];
  result: NodeNavigationResult;
};

function useRevealLoadedAnchor(
  pending: { current: DeferredAnchorNavigation | null },
  apply: (result: NodeNavigationResult | null) => boolean
) {
  const activeNodeId = useWorkspaceStore(state => state.activeNodeId);
  const libraryScope = useWorkspaceStore(state => state.libraryScope);
  const isLoaded = useWorkspaceStore(state => isNodeDocumentLoaded(state.nodesById[state.activeNodeId ?? '']));
  useLayoutEffect(() => {
    const request = pending.current;
    if (!request) return;
    if (request.result.nodeId !== activeNodeId || request.libraryScope !== libraryScope ||
      !isNavigationGenerationCurrent(request.generation)) {
      pending.current = null;
    } else if (isLoaded) {
      apply(request.result);
    }
  }, [activeNodeId, apply, isLoaded, libraryScope, pending]);
}

export function useNavigationReadingPosition(
  runtime: ReturnType<typeof useAppRuntime>,
  nodeViewById: ReturnType<typeof useWorkspaceSelectors>['nodeViewById'],
  setNodeViewState: ReturnType<typeof useWorkspaceSelectors>['setNodeViewState'],
  nodesById: Record<string, Node> = {}
) {
  const pending = useRef<DeferredAnchorNavigation | null>(null);
  const applyNavigationReadingPosition = useCallback(
    (result: NodeNavigationResult | null) => {
      pending.current = null;
      if (!result) {
        return false;
      }
      if (result.focusAnchor && (getPdfAnchorLocators(result.focusAnchor.locator).length > 0)) {
        return false;
      }
      const workspace = useWorkspaceStore.getState();
      const targetNode = workspace.nodesById[result.nodeId] ?? nodesById[result.nodeId];
      if (result.focusAnchor && targetNode && !isNodeDocumentLoaded(targetNode) && hasWorkspaceRuntimeRepository()) {
        pending.current = { result, generation: currentNavigationGeneration(), libraryScope: workspace.libraryScope };
        return true;
      }
      const focusAnchor = result.focusAnchor && targetNode
        ? resolveTextAnchorLinkInContent(result.focusAnchor, targetNode.content)
        : result.focusAnchor;
      // Read the saved view when navigating: callers can still hold this callback from an earlier render, whose
      // snapshot misses the position saved on the last leave and would show that older one first.
      const savedView = workspace.nodeViewById?.[result.nodeId] ?? nodeViewById[result.nodeId];
      if (!focusAnchor && hasWorkspaceRuntimeRepository()) {
        // Restore the locally saved position in the same step as the switch so the first frame is already there;
        // the shared position is still looked up afterwards and only corrects it when it differs.
        if (hasRestorableNodeViewState(savedView) && !isEmptyDocument(result.nodeId)) {
          requestReadingPositionApply({
            nodeId: result.nodeId, reason: 'node-navigation', runtime, ...resolveViewRestore(savedView!)
          });
        }
        return true;
      }
      const nextViewState = focusAnchor
        ? buildAnchorViewState(focusAnchor, savedView, 0, true)
        : savedView ?? {
            scrollTop: 0,
            selection: null
          };
      if (!nextViewState) {
        return false;
      }
      requestReadingPositionApply({
        nodeId: result.nodeId,
        reason: focusAnchor ? 'anchor-navigation' : 'node-navigation',
        runtime,
        ...resolveViewRestore(nextViewState, focusAnchor ? 'center' : undefined)
      });
      return true;
    },
    [nodeViewById, nodesById, runtime, setNodeViewState]
  );

  useRevealLoadedAnchor(pending, applyNavigationReadingPosition);

  return {
    applyNavigationReadingPosition
  };
}

// The local position was already applied on switch; only a different shared position moves it again.
function correctLocalSwitchRestore(
  runtime: ReturnType<typeof useAppRuntime>,
  nodeId: string,
  sharedOffset: number | null | undefined,
  localOffset: number | undefined
) {
  if (sharedOffset == null || sharedOffset === localOffset) return;
  requestReadingPositionApply({
    nodeId, reason: 'active-node-restore', runtime,
    ...resolveViewRestore({ scrollTop: 0, selection: null, readingOffset: sharedOffset })
  });
}

export function useActiveNodeReadingPositionRestore(
  runtime: ReturnType<typeof useAppRuntime>,
  activeNodeId: string | null,
  nodeViewById: ReturnType<typeof useWorkspaceSelectors>['nodeViewById'],
  isWorkspaceHydrated: boolean
) {
  const latestViews = useRef(nodeViewById);
  latestViews.current = nodeViewById;
  const latestRuntime = useRef(runtime);
  latestRuntime.current = runtime;

  useEffect(() => {
    const refs = latestRuntime.current;
    if (refs.readingResumeContextRef) refs.readingResumeContextRef.current = null;
    if (refs.readingResumeMovedNodeIdRef && refs.readingResumeMovedNodeIdRef.current !== activeNodeId) {
      refs.readingResumeMovedNodeIdRef.current = null;
    }
    if (!isWorkspaceHydrated || !activeNodeId) return;

    function restore(viewState: NodeViewState | undefined, nodeId: string) {
      const currentCommand = refs.readingPositionRestoreCommandRef.current;
      if (currentCommand.nodeId === nodeId && currentCommand.command) return;
      if (!viewState || !hasRestorableNodeViewState(viewState) || isEmptyDocument(nodeId)) return;
      requestReadingPositionApply({
        nodeId, reason: 'active-node-restore', runtime: refs, ...resolveViewRestore(viewState)
      });
    }

    if (!hasWorkspaceRuntimeRepository()) {
      restore(latestViews.current[activeNodeId], activeNodeId);
      return;
    }

    let current = true;
    const explicitRestore = refs.readingPositionRestoreCommandRef.current;
    const hasExplicitRestore = explicitRestore.nodeId === activeNodeId && Boolean(explicitRestore.command);
    const localSwitchRestore = hasExplicitRestore && explicitRestore.command?.reason === 'node-navigation';
    const requestSequence = refs.readingPositionRestoreCommandSeqRef.current;
    // A reader who already scrolled while the lookup was pending keeps their place.
    const canRestore = () => current && (!hasExplicitRestore || localSwitchRestore) &&
      refs.readingResumeMovedNodeIdRef?.current !== activeNodeId &&
      requestSequence === refs.readingPositionRestoreCommandSeqRef.current;
    void loadReadingResumeFromRuntime(activeNodeId).then(result => {
      if (!current) return;
      if (refs.readingResumeContextRef) refs.readingResumeContextRef.current = result ?? null;
      // Saving a visible jump consumes the movement flag. Decide before saving whether the reader took over.
      const shouldRestore = canRestore();
      if (!refs.readingPositionSyncRef.current.state) flushVisibleReadingJump(refs, activeNodeId);
      if (!shouldRestore) return;
      const local = latestViews.current[activeNodeId];
      if (localSwitchRestore) {
        correctLocalSwitchRestore(refs, activeNodeId, result?.offset, local?.readingOffset);
        return;
      }
      restore(result?.offset != null ? { scrollTop: 0, selection: null, readingOffset: result.offset } : local, activeNodeId);
    }).catch(error => {
      if (!current) return;
      logRuntimeWarning('reading position lookup failed', {
        area: 'persistence', action: 'load_reading_resume', error
      });
      if (canRestore() && !localSwitchRestore) restore(latestViews.current[activeNodeId], activeNodeId);
    });
    return () => { current = false; };
  }, [activeNodeId, isWorkspaceHydrated]);
}
