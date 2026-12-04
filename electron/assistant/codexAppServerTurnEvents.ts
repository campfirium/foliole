import type { NativeAssistantTurnEvent } from '../../lib/platform/nativeAssistantContract.js';

import { CODEX_APP_SERVER_PROVIDER } from './codexAppServerProtocol.js';
import { readNestedString, type JsonRpcMessage } from './codexAppServerProtocol.js';
import type { TurnState } from './codexAppServerSessionTypes.js';
import {
  appendAgentMessageDelta,
  applyAgentMessageItem,
  readTurnReply,
  toReplyFields
} from './codexAppServerTurnMessages.js';

export function emitCodexAppServerTurnEvent(
  turn: TurnState,
  event: Pick<NativeAssistantTurnEvent, 'failure' | 'kind' | 'progress' | 'text'> & {
    providerThreadId?: string;
  }
) {
  const providerThreadId = event.providerThreadId ?? turn.threadId;
  turn.onEvent?.({
    clientTurnId: turn.clientTurnId,
    provider: CODEX_APP_SERVER_PROVIDER,
    ...(event.failure ? { failure: event.failure } : {}),
    kind: event.kind,
    ...(providerThreadId ? { providerThreadId } : {}),
    ...(event.progress?.length ? { progress: event.progress } : {}),
    ...(event.text !== undefined ? { text: event.text } : {}),
    ...(turn.turnId ? { turnId: turn.turnId } : {})
  });
}

export function handleTurnStarted(message: JsonRpcMessage, turn: TurnState) {
  const turnId = readNestedString(message.params, ['turn', 'id']);
  if (turnId) turn.turnId = turnId;
  emitCodexAppServerTurnEvent(turn, { kind: 'started' });
}

export function handleTurnDelta(message: JsonRpcMessage, turn: TurnState) {
  appendAgentMessageDelta(turn.segments, message.params);
  emitReplySnapshot(turn);
}

export function handleTurnItem(message: JsonRpcMessage, turn: TurnState) {
  const previous = JSON.stringify(readTurnReply(turn.segments));
  applyAgentMessageItem(turn.segments, message.params);
  if (JSON.stringify(readTurnReply(turn.segments)) !== previous) emitReplySnapshot(turn);
}

function emitReplySnapshot(turn: TurnState) {
  emitCodexAppServerTurnEvent(turn, { kind: 'delta', ...toReplyFields(readTurnReply(turn.segments)) });
}
