import type {
  NativeAssistantMessageResult,
  NativeAssistantProviderId,
  NativeAssistantThreadMessageRecord,
  NativeAssistantThreadOpeningLocation
} from '../../lib/platform/nativeAssistantContract.js';
import type { NativeAssistantImageAttachment } from '../../lib/platform/nativeAssistantImageContract.js';
import { openAssistantHistoryConnection } from '../database/assistantHistoryConnection.js';
import {
  readAssistantThreadIndexRecord,
  upsertAssistantThreadIndex
} from '../database/assistantThreadIndex.js';
import { linkAssistantThreadMaterials } from '../database/assistantThreadMaterials.js';
import {
  appendAssistantThreadMessages
} from '../database/assistantThreadMessages.js';

export function recordAssistantThreadSuccess(input: {
  agentToolVersion: number;
  attachedContext?: { materialId: string; text: string } | undefined;
  clientTurnId: string;
  continuationMessages?: NativeAssistantThreadMessageRecord[];
  continuedFromThreadId?: string;
  location: NativeAssistantThreadOpeningLocation;
  message: string;
  linkedMaterialIds?: string[] | undefined;
  provider: NativeAssistantProviderId;
  images?: NativeAssistantImageAttachment[];
  result: NativeAssistantMessageResult;
  skillToolVersion?: number;
}) {
  return openAssistantHistoryConnection().driver.transaction(() => {
    const turnId = input.result.turnId ?? input.clientTurnId;
    appendContinuationPrompt(input, turnId);
    const threadIndex = upsertAssistantThreadIndex({
      agentToolVersion: input.agentToolVersion,
      ...(input.continuedFromThreadId ? { continuedFromThreadId: input.continuedFromThreadId } : {}),
      location: input.location,
      message: input.message,
      provider: input.provider,
      providerThreadId: input.result.threadId ?? '',
      skillToolVersion: input.skillToolVersion ?? 0
    });
    appendAssistantThreadMessages([
      ...(input.continuationMessages ?? []).map((message) => copyContinuationMessage(message, input.result.threadId ?? '')),
      {
        ...(input.attachedContext ? { attachedContext: input.attachedContext } : {}),
        id: `${turnId}:user`,
        provider: input.provider,
        providerThreadId: input.result.threadId ?? '',
        role: 'user',
        text: input.message,
        ...(input.images?.length ? { images: input.images } : {})
      },
      {
        id: `${turnId}:assistant`,
        provider: input.provider,
        providerThreadId: input.result.threadId ?? '',
        role: 'assistant',
        text: input.result.text ?? '',
        progress: input.result.progress,
        skillsUsed: input.result.skillsUsed
      }
    ]);
    const inherited = input.continuedFromThreadId
      ? readAssistantThreadIndexRecord(input.provider, input.continuedFromThreadId).linkedMaterialIds ?? []
      : [];
    const materialIds = [...inherited, ...(input.linkedMaterialIds ?? [])];
    return materialIds.length
      ? linkAssistantThreadMaterials(input.provider, threadIndex.providerThreadId, materialIds)
      : threadIndex;
  });
}

function copyContinuationMessage(message: NativeAssistantThreadMessageRecord, providerThreadId: string) {
  return {
    createdAt: message.createdAt,
    id: message.id,
    provider: message.provider,
    providerThreadId,
    role: message.role,
    text: message.text,
    progress: message.progress,
    skillsUsed: message.skillsUsed,
    ...(message.attachedContext ? { attachedContext: message.attachedContext } : {}),
    ...(message.images?.length ? { images: message.images } : {})
  };
}

function appendContinuationPrompt(
  input: Parameters<typeof recordAssistantThreadSuccess>[0],
  turnId: string
) {
  if (!input.continuedFromThreadId) return;
  appendAssistantThreadMessages([{
    createdAt: createContinuationPromptTime(input.continuationMessages),
    id: `${turnId}:user`,
    provider: input.provider,
    providerThreadId: input.continuedFromThreadId,
    role: 'user',
    text: input.message,
    ...(input.images?.length ? { images: input.images } : {})
  }]);
}

function createContinuationPromptTime(messages?: NativeAssistantThreadMessageRecord[]) {
  const latest = Math.max(
    0,
    ...(messages ?? []).map((message) => Date.parse(message.createdAt)).filter(Number.isFinite)
  );
  return new Date(Math.max(Date.now(), latest + 1)).toISOString();
}
