import { useMemo, useReducer, useRef, useState } from 'react';

import type {
  NativeAssistantFailureCategory,
  NativeAssistantProviderId,
  NativeAssistantThreadIndexRecord,
  NativeAssistantThreadOpeningLocation
} from '../../../lib/platform/nativeAssistantContract';
import type { NativeAssistantImageDraft } from '../../../lib/platform/nativeAssistantImageContract';
import type { EditorAdapterConnection } from '../../features/editor/adapters/editorAdapterConnection';
import type { Node } from '../../features/nodes/model/nodeTypes';

import { useAssistantMaterialLinks } from './useAssistantMaterialLinks';
import { useAssistantTurnEventSubscription, type AssistantActiveTurn } from './useAssistantTurnEventSubscription';
import { useAssistantWriteApproval } from './useAssistantWriteApproval';
import { useFolioleAideModelControls } from './useFolioleAideModelControls';
import { useWorkspaceRightSidebarAssistantThreadMessages } from './useWorkspaceRightSidebarAssistantThreadMessages';
import { useWorkspaceRightSidebarAssistantThreads } from './useWorkspaceRightSidebarAssistantThreads';
import type { WorkspaceLayoutDocumentProps } from './workspaceLayoutPropGroups';
import { resetPendingAssistantConversation } from './workspaceRightSidebarAssistantConversationReset';
import {
  appendAssistantImageFiles,
  restoreAssistantImageDrafts,
  type AssistantImageDraftError
} from './workspaceRightSidebarAssistantImages';
import type { AssistantMessage } from './workspaceRightSidebarAssistantMessageModel';
import {
  messageCacheReducer,
  PENDING_THREAD_KEY,
  resolveAssistantLocation
} from './workspaceRightSidebarAssistantPanelModel';
import {
  createAssistantProviderControls,
  findSelectedAssistantRecord,
  getSelectedAssistantThreadNotice,
  isAssistantProviderReady
} from './workspaceRightSidebarAssistantProvider';
import { createAssistantSubmitHandler } from './workspaceRightSidebarAssistantSubmitHandler';

type AssistantPanelControllerArgs = {
  activeNodeId: string | null;
  trashedNodeIds?: readonly string[] | undefined;
  aideReady: boolean;
  byokConfigured: boolean;
  byokModel: string;
  codexReady: boolean;
  editorAdapterRef?: WorkspaceLayoutDocumentProps['editorAdapterRef'] | undefined;
  selectionAdapterRef?: EditorAdapterConnection | undefined;
  failedText: string;
  outcomeUncertainText: string;
  nodesById: Record<string, Node>;
  onCapabilityFailure: (provider: NativeAssistantProviderId, category: NativeAssistantFailureCategory) => void;
  onSelectProvider: (provider: NativeAssistantProviderId) => Promise<void>;
  onSelectNode: (nodeId: string) => void;
  topicUnavailableText: string;
  selectedProvider: NativeAssistantProviderId;
};

export function useWorkspaceRightSidebarAssistantPanelController(args: AssistantPanelControllerArgs) {
  const location = useMemo(
    () => resolveAssistantLocation(args.activeNodeId, args.nodesById),
    [args.activeNodeId, args.nodesById]
  );
  const threads = useWorkspaceRightSidebarAssistantThreads(args.aideReady);
  const materialLinks = useAssistantMaterialLinks(threads.upsertRecord);
  const [messageText, setMessageText] = useState('');
  const imageState = useAssistantImageDraftState(setMessageText);
  const [messagesByThread, dispatchCache] = useReducer(messageCacheReducer, {});
  const [sending, setSending] = useState(false);
  const [pendingLocation, setPendingLocation] = useState<NativeAssistantThreadOpeningLocation | null>(null);
  const modelControls = useFolioleAideModelControls(args.aideReady && args.codexReady);
  const activeTurnRef = useRef<AssistantActiveTurn | null>(null);
  const activeMessages = messagesByThread[threads.selectedThreadId ?? PENDING_THREAD_KEY] ?? [];
  const selectedRecord = findSelectedAssistantRecord(threads.records, threads.selectedThreadId);
  const threadMessageStatus = useWorkspaceRightSidebarAssistantThreadMessages({
    dispatchCache,
    messagesByThread,
    ...(selectedRecord ? { provider: selectedRecord.provider } : {}),
    selectedThreadId: threads.selectedThreadId
  });

  useAssistantTurnEventSubscription({
    activeTurnRef,
    dispatchCache,
    failedText: args.failedText,
    outcomeUncertainText: args.outcomeUncertainText,
    onCapabilityFailure: args.onCapabilityFailure,
    onProviderThreadStarted: (id, previousKey) => threads.selectThreadId((current) =>
      (current ?? PENDING_THREAD_KEY) === previousKey ? id : current
    ),
    restoreDraft: imageState.restoreDraft,
    setSending
  });
  const writeApproval = useAssistantWriteApproval(activeTurnRef, sending);

  return { ...createPanelControllerResult({
    activeMessages,
    activeTurnRef,
    args,
    dispatchCache,
    materialLinks,
    pendingLocation,
    setPendingLocation,
    imageState,
    location,
    messageText,
    modelControls,
    selectedRecord,
    sending,
    setMessageText,
    setSending,
    threadMessageStatus,
    threads
  }), writeApproval };
}

function useAssistantImageDraftState(setMessageText: (text: string) => void) {
  const [imageDrafts, setImageDrafts] = useState<NativeAssistantImageDraft[]>([]);
  const [imageError, setImageError] = useState<AssistantImageDraftError | null>(null);
  return {
    addImageFiles: async (files: File[]) => {
      const result = await appendAssistantImageFiles(imageDrafts, files);
      setImageDrafts(result.images);
      setImageError(result.error);
    },
    editMessage: (message: AssistantMessage) => {
      setMessageText(message.text);
      setImageDrafts(message.images ?? []);
      setImageError(null);
    },
    imageDrafts,
    imageError,
    removeImage: (index: number) => {
      setImageDrafts((current) => current.filter((_, itemIndex) => itemIndex !== index));
      setImageError(null);
    },
    reset: () => {
      setImageDrafts([]);
      setImageError(null);
    },
    restoreDraft: (prompt: string, images: NativeAssistantImageDraft[]) => {
      setMessageText(prompt);
      setImageDrafts((current) => restoreAssistantImageDrafts(images, current));
    }
  };
}

type ControllerResultInput = {
  materialLinks: ReturnType<typeof useAssistantMaterialLinks>;
  activeMessages: AssistantMessage[];
  activeTurnRef: { current: AssistantActiveTurn | null };
  args: AssistantPanelControllerArgs;
  pendingLocation: NativeAssistantThreadOpeningLocation | null;
  setPendingLocation: (location: NativeAssistantThreadOpeningLocation | null) => void;
  dispatchCache: (action: Parameters<typeof messageCacheReducer>[1]) => void;
  imageState: ReturnType<typeof useAssistantImageDraftState>;
  location: ReturnType<typeof resolveAssistantLocation>;
  messageText: string;
  modelControls: ReturnType<typeof useFolioleAideModelControls>;
  selectedRecord: NativeAssistantThreadIndexRecord | null;
  sending: boolean;
  setMessageText: (value: string) => void;
  setSending: (value: boolean) => void;
  threadMessageStatus: ReturnType<typeof useWorkspaceRightSidebarAssistantThreadMessages>;
  threads: ReturnType<typeof useWorkspaceRightSidebarAssistantThreads>;
};

function createPanelControllerResult(input: ControllerResultInput) {
  const { args, imageState, threads } = input;
  return {
    activeMessages: input.activeMessages,
    addImageFiles: imageState.addImageFiles,
    editMessage: imageState.editMessage,
    handleNewThread: () => {
      imageState.reset();
      input.materialLinks.reset();
      input.setPendingLocation(null);
      resetPendingAssistantConversation(input.dispatchCache, input.setMessageText, threads.selectThreadId);
    },
    handleRemoveRecord: (record: NativeAssistantThreadIndexRecord) =>
      removeRecord(record, threads.removeRecord, input.dispatchCache),
    handleSelectRecord: (record: NativeAssistantThreadIndexRecord) => {
      input.materialLinks.reset();
      input.setPendingLocation(null);
      threads.selectThreadId(record.providerThreadId);
    },
    addMaterial: (nodeId: string) => input.materialLinks.add(nodeId, input.selectedRecord),
    removeMaterial: (nodeId: string) => input.materialLinks.remove(nodeId, input.selectedRecord),
    linkedMaterialIds: input.selectedRecord?.linkedMaterialIds ?? (input.selectedRecord ? [] : input.materialLinks.draftIds),
    materialLinkBusy: input.materialLinks.saving,
    materialLinkFailed: input.materialLinks.failed,
    materialLocation: input.selectedRecord?.location ?? input.pendingLocation ?? input.location,
    onOpenMaterial: args.onSelectNode,
    handleSubmit: createControllerSubmitHandler(input),
    imageDrafts: imageState.imageDrafts,
    imageError: imageState.imageError,
    loading: threads.loading,
    messageText: input.messageText,
    modelControls: input.modelControls,
    providerControls: createAssistantProviderControls(args, input.selectedRecord),
    records: threads.records,
    reloadThreads: threads.reload,
    removeImage: imageState.removeImage,
    removingThreadId: threads.removingThreadId,
    selectedRecord: input.selectedRecord,
    selectedThreadId: threads.selectedThreadId,
    selectedThreadNotice: getSelectedAssistantThreadNotice(
      input.selectedRecord,
      args.nodesById,
      args.topicUnavailableText
    ),
    sending: input.sending,
    setMessageText: input.setMessageText,
    threadError: threads.error,
    threadMessageStatus: input.threadMessageStatus
  };
}

function createControllerSubmitHandler(input: ControllerResultInput) {
  const { args, imageState } = input;
  const provider = input.selectedRecord?.provider ?? args.selectedProvider;
  return createAssistantSubmitHandler({
    ...args,
    aideReady: args.aideReady && (
      input.selectedRecord !== null || isAssistantProviderReady(provider, args)
    )
  }, {
    activeTurnRef: input.activeTurnRef,
    dispatchCache: input.dispatchCache,
    imageDrafts: imageState.imageDrafts,
    location: input.location,
    pendingLocation: input.pendingLocation,
    linkedMaterialIds: input.materialLinks.draftIds,
    materialLinkBusy: input.materialLinks.saving,
    setPendingLocation: input.setPendingLocation,
    messageText: input.messageText,
    ...(input.modelControls.selection ? { modelSelection: input.modelControls.selection } : {}),
    provider,
    refreshModelCatalog: input.modelControls.refresh,
    selectedRecord: input.selectedRecord,
    sending: input.sending,
    clearImageDrafts: imageState.reset,
    restoreDraft: imageState.restoreDraft,
    setMessageText: input.setMessageText,
    setSending: input.setSending,
    threads: input.threads
  });
}


async function removeRecord(
  record: NativeAssistantThreadIndexRecord,
  remove: (record: NativeAssistantThreadIndexRecord) => Promise<boolean>,
  dispatchCache: (action: Parameters<typeof messageCacheReducer>[1]) => void
) {
  if (await remove(record)) dispatchCache({ key: record.providerThreadId, type: 'delete' });
}
