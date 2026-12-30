import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';

import { joinAideTurnContext } from '../../lib/core/assistant/aideSectionContext.js';
import type {
  NativeAssistantFailureCategory,
  NativeAssistantSendMessageResult,
  NativeAssistantThreadMessageRecord,
  NativeAssistantTurnEvent,
  NativeAssistantWorkspaceContext
} from '../../lib/platform/nativeAssistantContract.js';

import { composeAideAttachedUserText } from './aideAttachedContextTurn.js';
import { appendAideCustomInstructions } from './aideCustomInstructions.js';
import { formatOpenAiCompatibleAideSystemPrompt } from './aideProductContext.js';
import { formatFollowUpSkills, loadFollowUpSkills } from './aideSkillFollowUp.js';
import type { StoredAssistantImage } from './assistantImageStorage.js';
import { composeAssistantModelText } from './assistantMessageModelText.js';
import { loadFolioleAideByokRuntimeConfig } from './folioleAideByokSettings.js';
import { selectRecentOpenAiCompatibleHistory } from './openAiCompatibleHistory.js';
import { runOpenAiCompatibleToolLoop, type OpenAiCompatibleReply } from './openAiCompatibleToolLoop.js';
import { createChatCompletionsAideTools } from './openAiCompatibleTools.js';

interface OpenAiCompatibleSendInput {
  attachedContext?: string;
  clientTurnId: string;
  customInstructions?: string;
  history: NativeAssistantThreadMessageRecord[];
  images: StoredAssistantImage[];
  message: string;
  onEvent?: (event: NativeAssistantTurnEvent) => void;
  providerThreadId?: string;
  toolSession?: import('./aideToolSession.js').AideToolSession;
  workspaceContext?: NativeAssistantWorkspaceContext;
}

export class OpenAiCompatibleAdapter {
  private activeController: AbortController | null = null;

  async sendMessage(input: OpenAiCompatibleSendInput): Promise<NativeAssistantSendMessageResult> {
    if (this.activeController) return failure('busy');
    const message = input.message.trim();
    if (!message) return failure('protocol_error');
    const threadId = input.providerThreadId ?? randomUUID();
    const controller = new AbortController();
    this.activeController = controller;
    try {
      const config = loadFolioleAideByokRuntimeConfig();
      // A new conversation gets its identity only with a saved reply, so a failed turn can simply be retried.
      input.onEvent?.(event(input.clientTurnId, 'started', input.providerThreadId));
      const context = input.workspaceContext ?? { schemaVersion: 1, scope: 'workspace' as const };
      const allowedCapabilities = context.agentControl?.capabilities ?? [];
      const reply = await runOpenAiCompatibleToolLoop({
        ...config,
        allowedCapabilities,
        controller,
        ...(input.toolSession ? { toolSession: input.toolSession } : {}),
        messages: await createMessages(input, context),
        onReply: (partial) => input.onEvent?.({
          ...event(input.clientTurnId, 'delta', threadId),
          ...toReplyFields(partial)
        }),
        tools: createChatCompletionsAideTools(
          allowedCapabilities,
          input.toolSession?.disabledTools,
          Boolean(input.toolSession?.skills)
        )
      });
      input.onEvent?.({ ...event(input.clientTurnId, 'completed', threadId), ...toReplyFields(reply) });
      return {
        message: { ...toReplyFields(reply), threadId, turnId: input.clientTurnId },
        provider: 'openai-compatible',
        state: 'ready'
      };
    } catch (error) {
      const category = errorCategory(error);
      input.onEvent?.({
        ...event(input.clientTurnId, 'failed', threadId),
        failure: { category }
      });
      return failure(category);
    } finally {
      if (this.activeController === controller) this.activeController = null;
    }
  }

  dispose() {
    this.abortActive();
    this.activeController = null;
  }

  abortActive() {
    this.activeController?.abort();
  }
}

async function createMessages(input: {
  attachedContext?: string;
  customInstructions?: string;
  history: NativeAssistantThreadMessageRecord[];
  images: StoredAssistantImage[];
  message: string;
  toolSession?: import('./aideToolSession.js').AideToolSession;
  workspaceContext?: NativeAssistantWorkspaceContext;
}, context: NativeAssistantWorkspaceContext) {
  const currentContent = [
    { text: composeAideAttachedUserText(input.message, joinAideTurnContext(input.attachedContext, context.section)), type: 'text' },
    ...await Promise.all(input.images.map(async (image) => ({
      image_url: { url: `data:${image.mimeType};base64,${(await fs.readFile(image.filePath)).toString('base64')}` },
      type: 'image_url'
    })))
  ];
  const followUpSkills = await loadFollowUpSkills(input.history, input.toolSession?.skills);
  // A skill replayed into this reply counts as used by it, so its label stays under the reply.
  if (input.toolSession && followUpSkills.length) {
    input.toolSession.skillsUsed = followUpSkills.map((skill) => skill.name);
  }
  return [
    {
      content: appendAideCustomInstructions(
        `${formatOpenAiCompatibleAideSystemPrompt(context, input.toolSession?.permissions, input.toolSession?.skills)}${formatFollowUpSkills(followUpSkills)}`,
        input.customInstructions
      ),
      role: 'system'
    },
    ...selectRecentOpenAiCompatibleHistory(input.history.map((message) => ({
      ...message,
      text: message.role === 'user'
        ? composeAideAttachedUserText(message.text, message.attachedContext?.text)
        : composeAssistantModelText(message)
    })))
      .map(({ role, text }) => ({ content: text, role })),
    { content: currentContent, role: 'user' }
  ];
}

function errorCategory(error: unknown): NativeAssistantFailureCategory {
  if (error && typeof error === 'object' && 'category' in error) {
    return (error as { category: NativeAssistantFailureCategory }).category;
  }
  if (error instanceof Error && (
    error.message === 'byok_not_configured' || error.message === 'secure_storage_unavailable'
  )) return 'not_configured';
  if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') {
    return 'interrupted';
  }
  return error instanceof TypeError ? 'protocol_error' : 'internal_error';
}

function failure(category: NativeAssistantFailureCategory): NativeAssistantSendMessageResult {
  return { failure: { category }, provider: 'openai-compatible', state: 'failed' };
}

function toReplyFields(reply: OpenAiCompatibleReply) {
  return { ...(reply.progress.length ? { progress: reply.progress } : {}), text: reply.text };
}

function event(
  clientTurnId: string,
  kind: NativeAssistantTurnEvent['kind'],
  providerThreadId: string | undefined
): NativeAssistantTurnEvent {
  return { clientTurnId, kind, provider: 'openai-compatible', ...(providerThreadId ? { providerThreadId } : {}) };
}
