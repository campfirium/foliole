import type {
  NativeAssistantFailureCategory,
  NativeAssistantSendMessageResult
} from '../../lib/platform/nativeAssistantContract.js';

import {
  CODEX_APP_SERVER_PROVIDER,
  mapAppServerEventError,
  sendFailure,
  type JsonRpcRecord
} from './codexAppServerProtocol.js';
import type { TurnState } from './codexAppServerSessionTypes.js';
import { emitCodexAppServerTurnEvent } from './codexAppServerTurnEvents.js';
import { readCompletedTurnReply, toReplyFields } from './codexAppServerTurnMessages.js';

export function refreshTurnIdleTimeout(turn: TurnState, onTimeout: () => void) {
  clearTimeout(turn.timeout);
  turn.timeout = setTimeout(() => {
    // A change waiting for the person is not a stalled reply; the wait has no time limit.
    if (turn.toolSession?.awaitingApproval) refreshTurnIdleTimeout(turn, onTimeout);
    else onTimeout();
  }, turn.timeoutMs);
}

export function readTurnCompletionFailure(
  params: JsonRpcRecord | undefined
): NativeAssistantFailureCategory | null {
  const turn = asRecord(params?.turn);
  if (turn?.status === 'completed') return null;
  if (turn?.status === 'interrupted') return 'interrupted';
  if (turn?.status !== 'failed') return 'protocol_error';
  return mapAppServerEventError(asRecord(turn.error)) ?? 'internal_error';
}

export function resolveTurnCompletion(
  params: JsonRpcRecord | undefined,
  turn: TurnState
): NativeAssistantSendMessageResult {
  const failure = readTurnCompletionFailure(params);
  if (failure) return sendFailure('failed', failure);
  const reply = readCompletedTurnReply(turn.segments);
  if (!reply.text.trim()) return sendFailure('failed', 'protocol_error');
  return {
    message: {
      ...toReplyFields(reply),
      ...(turn.threadId ? { threadId: turn.threadId } : {}),
      ...(turn.turnId ? { turnId: turn.turnId } : {})
    },
    provider: CODEX_APP_SERVER_PROVIDER,
    state: 'ready'
  };
}

export function completeTurn(
  params: JsonRpcRecord | undefined,
  turn: TurnState,
  fail: (category: NativeAssistantFailureCategory, dispose: boolean) => void,
  finish: (result: NativeAssistantSendMessageResult) => void
) {
  const result = resolveTurnCompletion(params, turn);
  if (result.state !== 'ready') {
    const category = result.failure?.category ?? 'protocol_error';
    fail(category, category !== 'interrupted');
    return;
  }
  emitCodexAppServerTurnEvent(turn, { kind: 'completed', ...toReplyFields(readCompletedTurnReply(turn.segments)) });
  finish(result);
}

function asRecord(value: unknown): JsonRpcRecord | undefined {
  return value && typeof value === 'object' ? value as JsonRpcRecord : undefined;
}
