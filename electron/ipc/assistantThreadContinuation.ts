import {
  CURRENT_ASSISTANT_AGENT_TOOL_VERSION,
  CURRENT_ASSISTANT_SKILL_TOOL_VERSION,
  type NativeAssistantAgentControlContext,
  type NativeAssistantProviderId
} from '../../lib/platform/nativeAssistantContract.js';
import { composeAideAttachedUserText } from '../assistant/aideAttachedContextTurn.js';
import { readAssistantImageContent } from '../assistant/assistantImageStorage.js';
import { composeAssistantModelText } from '../assistant/assistantMessageModelText.js';
import type { AssistantContinuationMessage } from '../assistant/codexAppServerThreadHistory.js';
import { getAssistantThreadIndex } from '../database/assistantThreadIndex.js';
import { listAssistantThreadMessages } from '../database/assistantThreadMessages.js';

import { findUnsavedAssistantThread } from './assistantUnsavedThreads.js';

export type PreparedAssistantThreadContinuation = {
  agentToolVersion: number;
  continuationMessages?: AssistantContinuationMessage[];
  continuedFromThreadId?: string;
  persistedContinuationMessages?: ReturnType<typeof listAssistantThreadMessages>;
  provider: NativeAssistantProviderId;
  providerThreadId?: string;
  skillToolVersion: number;
};

export async function prepareAssistantThreadContinuation(
  provider: NativeAssistantProviderId,
  providerThreadId: string | undefined,
  agentControl: NativeAssistantAgentControlContext,
  hasSkills = false
): Promise<PreparedAssistantThreadContinuation> {
  const attachable = {
    agentToolVersion: resolveAttachedToolVersion(agentControl),
    skillToolVersion: CURRENT_ASSISTANT_SKILL_TOOL_VERSION
  };
  if (!providerThreadId) return { ...attachable, provider };
  const unsaved = findUnsavedAssistantThread(provider, providerThreadId);
  if (unsaved) {
    // Nothing is saved to carry into a replacement thread, so the same one is resumed as it was created.
    return { agentToolVersion: unsaved.agentToolVersion, provider, providerThreadId, skillToolVersion: unsaved.skillToolVersion };
  }
  const record = getAssistantThreadIndex(provider, providerThreadId);
  if (provider === 'openai-compatible') return {
    ...attachable,
    persistedContinuationMessages: listAssistantThreadMessages(provider, providerThreadId),
    provider,
    providerThreadId
  };
  const resumed = {
    agentToolVersion: record.agentToolVersion,
    provider,
    providerThreadId,
    skillToolVersion: record.skillToolVersion ?? 0
  };
  const needsMaterialTools = requiresToolUpgrade(record.agentToolVersion, agentControl);
  // A thread keeps the actions it was created with, so gaining some means continuing in a new thread.
  const needsSkillTools = hasSkills && resumed.skillToolVersion < CURRENT_ASSISTANT_SKILL_TOOL_VERSION;
  if (!needsMaterialTools && !needsSkillTools) return resumed;
  const persistedContinuationMessages = listAssistantThreadMessages(provider, providerThreadId);
  if (!persistedContinuationMessages.length) {
    if (!needsMaterialTools) return resumed;
    throw new Error('assistant_thread_history_unavailable');
  }
  const continuationMessages = await hydrateContinuationImages(persistedContinuationMessages);
  return {
    ...attachable,
    continuationMessages,
    continuedFromThreadId: providerThreadId,
    persistedContinuationMessages,
    provider
  };
}

async function hydrateContinuationImages(
  messages: ReturnType<typeof listAssistantThreadMessages>
): Promise<AssistantContinuationMessage[]> {
  return Promise.all(messages.map(async (raw) => {
    const message = {
      ...raw,
      text: composeAideAttachedUserText(composeAssistantModelText(raw), raw.attachedContext?.text)
    };
    if (!message.images?.length) return { role: message.role, text: message.text };
    const images = await Promise.all(message.images.map(async (image) => {
      const content = await readAssistantImageContent(image.id);
      if (content.status !== 'ready') throw new Error('assistant_thread_image_unavailable');
      return { ...image, contentBase64: content.contentBase64 };
    }));
    return { images, role: message.role, text: message.text };
  }));
}

function resolveAttachedToolVersion(agentControl: NativeAssistantAgentControlContext) {
  return agentControl.state === 'running' && agentControl.capabilities.length > 0
    ? CURRENT_ASSISTANT_AGENT_TOOL_VERSION
    : 0;
}

function requiresToolUpgrade(
  version: number,
  agentControl: NativeAssistantAgentControlContext
) {
  return version < CURRENT_ASSISTANT_AGENT_TOOL_VERSION
    && agentControl.state === 'running'
    && agentControl.capabilities.length > 0;
}
