import type {
  NativeAssistantSendMessageResult,
  NativeAssistantModelSelection,
  NativeAssistantTurnEvent,
  NativeAssistantWorkspaceContext
} from '../../lib/platform/nativeAssistantContract.js';

import { resolveDynamicToolCapabilities } from './codexAppServerDynamicTools.js';
import { composeAssistantTurnInput } from './codexAppServerProtocol.js';
import type { TurnState } from './codexAppServerSessionTypes.js';
import type { AssistantContinuationMessage } from './codexAppServerThreadHistory.js';

export interface SendMessageArgs {
  attachedContext?: string;
  clientTurnId: string;
  customInstructions?: string;
  continuationMessages?: AssistantContinuationMessage[];
  imagePaths?: string[];
  message: string;
  modelSelection?: NativeAssistantModelSelection;
  onEvent?: (event: NativeAssistantTurnEvent) => void;
  providerThreadId?: string;
  timeoutMs: number;
  toolSession?: import('./aideToolSession.js').AideToolSession;
  workspaceContext?: NativeAssistantWorkspaceContext;
}

export function createTurnState(
  args: SendMessageArgs,
  threadRequestId: number,
  finish: (result: NativeAssistantSendMessageResult) => void,
  onTimeout: () => void
): TurnState {
  return {
    clientTurnId: args.clientTurnId,
    ...(args.continuationMessages ? { continuationMessages: args.continuationMessages } : {}),
    dynamicToolCapabilities: resolveDynamicToolCapabilities(args.workspaceContext),
    finish,
    imagePaths: args.imagePaths ?? [],
    ...(args.modelSelection ? { modelSelection: args.modelSelection } : {}),
    ...(args.onEvent ? { onEvent: args.onEvent } : {}),
    ...(args.providerThreadId ? { providerThreadId: args.providerThreadId } : {}),
    segments: [],
    threadId: null,
    threadRequestId,
    timeout: setTimeout(onTimeout, args.timeoutMs),
    timeoutMs: args.timeoutMs,
    ...(args.toolSession ? { toolSession: args.toolSession } : {}),
    userMessage: composeAssistantTurnInput(
      args.message, args.workspaceContext, args.attachedContext, args.toolSession?.permissions, args.toolSession?.skills
    )
  };
}
