import { useEffect } from 'react';

import type {
  NativeAssistantFailureCategory,
  NativeAssistantTurnEvent
} from '../../../lib/platform/nativeAssistantContract';
import { subscribeAssistantTurnEvents } from '../../shared/platform/assistantRuntime';

import {
  createFailedMessageAction,
  createStreamingMessageAction,
  messageCacheReducer
} from './workspaceRightSidebarAssistantPanelModel';

export type AssistantActiveTurn = {
  clientTurnId: string;
  prompt: string;
  provider: NativeAssistantTurnEvent['provider'];
  responseProgress?: string[];
  responseText: string;
  threadKey: string;
};

export function useAssistantTurnEventSubscription(args: {
  activeTurnRef: { current: AssistantActiveTurn | null };
  dispatchCache: (action: Parameters<typeof messageCacheReducer>[1]) => void;
  failedText: string;
  outcomeUncertainText: string;
  onCapabilityFailure: (
    provider: NativeAssistantTurnEvent['provider'],
    category: NativeAssistantFailureCategory
  ) => void;
  onProviderThreadStarted: (providerThreadId: string, previousThreadKey: string) => void;
  setMessageText: (text: string) => void;
  setSending: (sending: boolean) => void;
}) {
  useEffect(
    () =>
      subscribeAssistantTurnEvents((event) =>
        applyAssistantTurnEvent({
          activeTurnRef: args.activeTurnRef,
          dispatchCache: args.dispatchCache,
          event,
          failedText: args.failedText,
          outcomeUncertainText: args.outcomeUncertainText,
          onCapabilityFailure: args.onCapabilityFailure,
          onProviderThreadStarted: args.onProviderThreadStarted,
          setMessageText: args.setMessageText,
          setSending: args.setSending
        })
      ),
    [
      args.activeTurnRef,
      args.dispatchCache,
      args.failedText,
      args.outcomeUncertainText,
      args.onCapabilityFailure,
      args.onProviderThreadStarted,
      args.setMessageText,
      args.setSending
    ]
  );
}

export function applyAssistantTurnEvent(args: {
  activeTurnRef: { current: AssistantActiveTurn | null };
  dispatchCache: (action: Parameters<typeof messageCacheReducer>[1]) => void;
  event: NativeAssistantTurnEvent;
  failedText: string;
  outcomeUncertainText: string;
  onCapabilityFailure: (
    provider: NativeAssistantTurnEvent['provider'],
    category: NativeAssistantFailureCategory
  ) => void;
  onProviderThreadStarted: (providerThreadId: string, previousThreadKey: string) => void;
  setMessageText: (text: string) => void;
  setSending: (sending: boolean) => void;
}) {
  const activeTurn = args.activeTurnRef.current;
  if (!activeTurn || args.event.clientTurnId !== activeTurn.clientTurnId
    || args.event.provider !== activeTurn.provider) return;
  if (args.event.kind === 'started' && args.event.providerThreadId
    && activeTurn.threadKey !== args.event.providerThreadId) {
    args.dispatchCache({ fromKey: activeTurn.threadKey, toKey: args.event.providerThreadId, type: 'move' });
    args.onProviderThreadStarted(args.event.providerThreadId, activeTurn.threadKey);
    activeTurn.threadKey = args.event.providerThreadId;
  }
  if (args.event.kind === 'delta') {
    activeTurn.responseText = args.event.text ?? '';
    activeTurn.responseProgress = args.event.progress ?? [];
    args.dispatchCache(createStreamingMessageAction(
      activeTurn.threadKey, activeTurn.clientTurnId, activeTurn.responseText, activeTurn.responseProgress
    ));
  }
  if (args.event.kind === 'failed') {
    const partialText = args.event.text ?? activeTurn.responseText;
    const progress = args.event.progress ?? activeTurn.responseProgress ?? [];
    const uncertain = args.event.failure?.category === 'tool_result_uncertain';
    if (args.event.failure?.category) {
      args.onCapabilityFailure(args.event.provider, args.event.failure.category);
    }
    args.dispatchCache(createFailedMessageAction(
      activeTurn.threadKey,
      activeTurn.clientTurnId,
      uncertain ? args.outcomeUncertainText : args.failedText,
      partialText,
      progress
    ));
    args.activeTurnRef.current = null;
    if (!partialText.trim() && !progress.length && !uncertain) args.setMessageText(activeTurn.prompt);
    args.setSending(false);
  }
}
