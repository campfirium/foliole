import { startTransition, useCallback, type MutableRefObject } from 'react';

import type { EditorContentChangeMeta } from '../../features/editor/adapters/EditorAdapter';
import { deferNodeContentRuntimePersist, resumeNodeContentRuntimePersist } from '../../store/workspaceStoreContentRuntimePersist';

import { applyEditorDraftHistoryReplay, type EditorDraftHistoryReplayArgs } from './editorDraftHistoryReplay';
import { clearDraftTimer, type DraftFlushResult, type PendingDraftCommit } from './useEditorDraftPendingCommit';
import type { EditorInputBase } from './useEditorDraftUserInputEvidence';

interface DraftChangeHandlerArgs extends Omit<EditorDraftHistoryReplayArgs, 'content'> {
  readInputBase: (nodeId: string | null) => EditorInputBase | null;
  committedVersionId?: string | null | undefined;
  flushDraft: (finalizeTitle?: boolean, options?: { syncCommit?: boolean }) => DraftFlushResult;
  getPendingDraftCommit: () => PendingDraftCommit | null;
  hasPendingUserInputEvidence: (nodeId: string | null, content: string) => boolean;
  latestCommittedContentRef: MutableRefObject<string>;
  scheduleFlush: () => void;
  setPendingDraftCommit: (pendingCommit: PendingDraftCommit) => void;
}

export function useDraftChangeHandler(args: DraftChangeHandlerArgs) {
  return useCallback((content: string, meta?: EditorContentChangeMeta) => {
    const sourceNodeId = meta?.nodeId ?? args.nodeId;
    if (meta?.origin === 'history' || meta?.origin === 'structure') {
      // Typing that is still waiting goes first: the moved text is described against the body it produced.
      if (meta.origin === 'structure') args.flushDraft(false, { syncCommit: true });
      applyEditorDraftHistoryReplay({ ...args, content, nodeId: sourceNodeId, ...(meta.historySave ? { historySave: meta.historySave } : {}),
        ...(meta.keptText ? { keptText: meta.keptText } : {}) });
      return;
    }
    if (!sourceNodeId) {
      if (content === '') {
        return;
      }
      args.onCommit(null, content);
      return;
    }
    if (content === '' && sourceNodeId !== args.nodeId) {
      return;
    }
    if (!args.hasPendingUserInputEvidence(sourceNodeId, content)) {
      return;
    }
    const committedContent = sourceNodeId === args.nodeId ? args.latestCommittedContentRef.current : null;
    if (sourceNodeId === args.nodeId) {
      startTransition(() => {
        args.setDraftState({ content, nodeId: sourceNodeId });
      });
    }
    const inputBase = args.readInputBase(sourceNodeId);
    args.clearPendingUserInputEvidence(sourceNodeId);
    deferNodeContentRuntimePersist(sourceNodeId);
    args.setPendingTitleRefresh({ content, nodeId: sourceNodeId });
    if (committedContent !== null && content === committedContent) {
      clearDraftTimer(args.timerRef);
      args.clearPendingDraftCommit();
      resumeNodeContentRuntimePersist(sourceNodeId);
      return;
    }
    args.setPendingDraftCommit(buildPendingDraftCommit(args, sourceNodeId, content, committedContent, meta, inputBase));
    args.scheduleFlush();
  }, [
    args.clearPendingDraftCommit,
    args.committedVersionId,
    args.flushDraft,
    args.getPendingDraftCommit,
    args.clearPendingUserInputEvidence,
    args.hasPendingUserInputEvidence,
    args.latestCommittedContentRef,
    args.nodeId,
    args.onCommit,
    args.readInputBase,
    args.scheduleFlush,
    args.setDraftState,
    args.setPendingDraftCommit,
    args.setPendingTitleRefresh,
    args.timerRef
  ]);
}

function buildPendingDraftCommit(args: DraftChangeHandlerArgs, sourceNodeId: string, content: string,
  committedContent: string | null, meta: EditorContentChangeMeta | undefined, inputBase: EditorInputBase | null): PendingDraftCommit {
  const previous = args.getPendingDraftCommit();
  return {
    baseVersionId: previous?.nodeId === sourceNodeId ? previous.baseVersionId
      : inputBase ? inputBase.versionId : sourceNodeId === args.nodeId ? args.committedVersionId : undefined,
    newImageReferences: meta?.newImageReferences ?? (previous?.nodeId === sourceNodeId ? previous.newImageReferences : undefined),
    committedContent: previous?.nodeId === sourceNodeId ? previous.committedContent : inputBase?.content ?? committedContent,
    content,
    nodeId: sourceNodeId,
    onCommit: args.onCommit
  };
}
