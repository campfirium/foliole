import type {
  NativeAssistantProviderId,
  NativeAssistantSendMessageResult,
  NativeAssistantThreadOpeningLocation,
  NativeAssistantTurnEvent
} from '../../lib/platform/nativeAssistantContract.js';

import type { PreparedAssistantThreadContinuation } from './assistantThreadContinuation.js';

export interface UnsavedAssistantThread {
  agentToolVersion: number;
  location: NativeAssistantThreadOpeningLocation;
  provider: NativeAssistantProviderId;
  skillToolVersion: number;
}

// A new conversation whose reply failed is not written to history, but the person can still continue it
// while the app runs. The window forgets such a conversation on restart too.
const unsavedThreads = new Map<string, UnsavedAssistantThread>();

export function findUnsavedAssistantThread(provider: NativeAssistantProviderId, providerThreadId: string) {
  const thread = unsavedThreads.get(providerThreadId);
  return thread?.provider === provider ? thread : null;
}

export function clearUnsavedAssistantThreads() {
  unsavedThreads.clear();
}

export function trackAssistantTurnThread(input: {
  continuation: PreparedAssistantThreadContinuation;
  forward?: ((event: NativeAssistantTurnEvent) => void) | undefined;
  openingLocation?: NativeAssistantThreadOpeningLocation | undefined;
}) {
  const { continuation, forward, openingLocation } = input;
  let startedThreadId: string | undefined;
  return {
    onEvent(event: NativeAssistantTurnEvent) {
      if (event.kind === 'started' && event.providerThreadId) startedThreadId = event.providerThreadId;
      // A replacement thread that fails is dropped, so the window stays on the saved conversation.
      if (continuation.continuedFromThreadId && event.providerThreadId) {
        const withoutThread = { ...event };
        delete withoutThread.providerThreadId;
        forward?.(withoutThread);
        return;
      }
      forward?.(event);
    },
    settle<Result extends NativeAssistantSendMessageResult>(result: Result) {
      if (result.state === 'ready') {
        if (result.message?.threadId) unsavedThreads.delete(result.message.threadId);
      } else if (startedThreadId && openingLocation
        && !continuation.providerThreadId && !continuation.continuedFromThreadId) {
        unsavedThreads.set(startedThreadId, {
          agentToolVersion: continuation.agentToolVersion,
          location: openingLocation,
          provider: continuation.provider,
          skillToolVersion: continuation.skillToolVersion
        });
      }
      return result;
    }
  };
}
