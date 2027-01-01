import type { FormEvent } from 'react';

import type {
  NativeAssistantFailureCategory,
  NativeAssistantModelSelection,
  NativeAssistantProviderId,
  NativeAssistantSendMessageResult,
  NativeAssistantThreadIndexRecord,
} from '../../../lib/platform/nativeAssistantContract';
import type { NativeAssistantImageDraft } from '../../../lib/platform/nativeAssistantImageContract';
import type { EditorAdapterConnection } from '../../features/editor/adapters/editorAdapterConnection';
import type { Node } from '../../features/nodes/model/nodeTypes';

import {
  readReferencedSection,
  rememberAideSection,
  renameAideSectionTurn,
  showSectionTooLong
} from './structure-view/structureAideSection';
import type { AssistantActiveTurn } from './useAssistantTurnEventSubscription';
import type { useWorkspaceRightSidebarAssistantThreads } from './useWorkspaceRightSidebarAssistantThreads';
import type { WorkspaceLayoutDocumentProps } from './workspaceLayoutPropGroups';
import {
  createFailedMessageAction,
  createPendingMessageAction,
  createReadyMessageAction,
  createUserMessageAction,
  messageCacheReducer,
  PENDING_THREAD_KEY,
  resolveAssistantLocation
} from './workspaceRightSidebarAssistantPanelModel';
import { sendAssistantTurn } from './workspaceRightSidebarAssistantSend';

type AssistantSubmitPanelArgs = {
  activeNodeId: string | null;
  trashedNodeIds?: readonly string[] | undefined;
  aideReady: boolean;
  editorAdapterRef?: WorkspaceLayoutDocumentProps['editorAdapterRef'] | undefined;
  selectionAdapterRef?: EditorAdapterConnection | undefined;
  failedText: string;
  outcomeUncertainText: string;
  nodesById: Record<string, Node>;
  onCapabilityFailure: (provider: NativeAssistantProviderId, category: NativeAssistantFailureCategory) => void;
};

type AssistantSubmitState = {
  activeTurnRef: { current: AssistantActiveTurn | null };
  dispatchCache: (action: Parameters<typeof messageCacheReducer>[1]) => void;
  imageDrafts: NativeAssistantImageDraft[];
  location: ReturnType<typeof resolveAssistantLocation>;
  linkedMaterialIds: string[];
  materialLinkBusy: boolean;
  pendingLocation: ReturnType<typeof resolveAssistantLocation> | null;
  setPendingLocation: (location: ReturnType<typeof resolveAssistantLocation>) => void;
  messageText: string;
  modelSelection?: NativeAssistantModelSelection;
  provider: NativeAssistantProviderId;
  refreshModelCatalog: () => Promise<void>;
  selectedRecord: NativeAssistantThreadIndexRecord | null;
  sending: boolean;
  setMessageText: (text: string) => void;
  clearImageDrafts: () => void;
  restoreDraft: (prompt: string, images: NativeAssistantImageDraft[]) => void;
  setSending: (sending: boolean) => void;
  threads: ReturnType<typeof useWorkspaceRightSidebarAssistantThreads>;
};

type SubmitHandlerArgs = AssistantSubmitPanelArgs & AssistantSubmitState;

export function createAssistantSubmitHandler(
  panel: AssistantSubmitPanelArgs,
  state: AssistantSubmitState
) {
  return createHandleSubmit({ ...panel, ...state });
}

function createHandleSubmit(args: SubmitHandlerArgs) {
  return async (event: FormEvent) => {
    event.preventDefault();
    const prompt = args.messageText.trim();
    if (!args.aideReady || !prompt || args.sending || args.materialLinkBusy) return;
    const node = args.activeNodeId ? args.nodesById[args.activeNodeId] : null;
    const eligible = node && node.kind !== 'folder' && !node.specialKind && !args.trashedNodeIds?.includes(node.id);
    const openingLocation = args.selectedRecord?.location ?? args.pendingLocation
      ?? (eligible ? args.location : { type: 'workspace' as const });
    const section = readReferencedSection(args.editorAdapterRef, [
      ...(openingLocation.type === 'node' ? [openingLocation.nodeId] : []),
      ...(args.selectedRecord ? args.selectedRecord.linkedMaterialIds ?? [] : args.linkedMaterialIds)
    ]);
    if (section?.isTooLong) return showSectionTooLong();
    if (!args.selectedRecord) args.setPendingLocation(openingLocation);
    args.setMessageText('');
    args.clearImageDrafts();
    args.setSending(true);
    const threadKey = args.threads.selectedThreadId ?? PENDING_THREAD_KEY;
    const pendingId = `assistant-${Date.now()}`;
    if (section) rememberAideSection(pendingId, section);
    args.activeTurnRef.current = {
      clientTurnId: pendingId,
      images: args.imageDrafts,
      prompt,
      provider: args.provider,
      responseText: '',
      threadKey
    };
    args.dispatchCache(createUserMessageAction(threadKey, pendingId, prompt, args.imageDrafts));
    args.dispatchCache(createPendingMessageAction(threadKey, pendingId));
    try {
      const result = await sendAssistantTurn(
        {
          ...args,
          openingLocation,
          section: section?.context,
          savedMaterialIds: args.selectedRecord?.linkedMaterialIds,
          linkedMaterialIds: args.selectedRecord ? [] : args.linkedMaterialIds,
          editorAdapterRef: args.editorAdapterRef,
          selectedThreadId: args.threads.selectedThreadId
        },
        pendingId,
        prompt,
        args.imageDrafts
      );
      if (args.activeTurnRef.current?.clientTurnId === pendingId)
        applySendResult({ ...args, pendingId, prompt, result, threadKey });
    } catch {
      if (args.activeTurnRef.current?.clientTurnId === pendingId)
        applySendResult({ ...args, pendingId, prompt, result: null, threadKey });
    } finally {
      if (args.activeTurnRef.current?.clientTurnId === pendingId) {
        args.activeTurnRef.current = null;
        args.setSending(false);
      }
    }
  };
}

function applySendResult(result: SendResultArgs) {
  const threadId = result.result?.message?.threadId;
  if (result.result?.state === 'ready' && threadId) {
    if (threadId !== result.threadKey)
      result.dispatchCache({ fromKey: result.threadKey, toKey: threadId, type: 'move' });
    renameAideSectionTurn(result.pendingId, result.result.message?.turnId);
    markContinuationPrompt(result, threadId);
    result.dispatchCache(createReadyMessageAction(threadId, result.pendingId, result.result));
    if (result.result.threadIndex) result.threads.upsertRecord(result.result.threadIndex);
    result.threads.selectThreadId((current) =>
      current === result.threads.selectedThreadId || current === threadId ? threadId : current
    );
    return;
  }
  const failureCategory = result.result?.failure?.category;
  if (failureCategory === 'protocol_error') void result.refreshModelCatalog();
  if (failureCategory) result.onCapabilityFailure(result.result?.provider ?? result.provider, failureCategory);
  const uncertain = failureCategory === 'tool_result_uncertain';
  result.dispatchCache(createFailedMessageAction(
    result.threadKey,
    result.pendingId,
    uncertain ? result.outcomeUncertainText : result.failedText
  ));
  if (!uncertain) result.restoreDraft(result.prompt, result.imageDrafts);
}

function markContinuationPrompt(result: SendResultArgs, threadId: string) {
  const record = result.result?.threadIndex;
  if (!record?.continuedFromThreadId || threadId === result.threadKey) return;
  result.dispatchCache({
    key: threadId,
    message: {
      createdAt: record.createdAt,
      id: `user-${result.pendingId}`,
      role: 'user',
      state: 'ready',
      text: result.prompt,
      ...(result.imageDrafts.length ? { images: result.imageDrafts } : {})
    },
    messageId: `user-${result.pendingId}`,
    type: 'replace'
  });
}

type SendResultArgs = SubmitHandlerArgs & {
  pendingId: string;
  prompt: string;
  result: NativeAssistantSendMessageResult | null;
  threadKey: string;
};
