import { appLocaleRouteSegment, type RegisteredAppLocale } from '../../../lib/core/localization/appLocaleRegistry';
import type { NativeAssistantThreadIndexRecord } from '../../../lib/platform/nativeAssistantContract';

import type { AssistantMessage } from './workspaceRightSidebarAssistantMessageModel';

export interface DemoAideConversation {
  title: string;
  messages: Array<Pick<AssistantMessage, 'role' | 'text'>>;
}

const sampleLoaders = import.meta.glob<DemoAideConversation[]>('./demoAideSamples/*.json', { import: 'default' });

export function loadDemoAideConversations(locale: RegisteredAppLocale) {
  const load = sampleLoaders[`./demoAideSamples/${appLocaleRouteSegment(locale)}.json`]
    ?? sampleLoaders['./demoAideSamples/en.json'];
  return load!();
}

/** The reply to anything the visitor sends: the sample that says live Aide runs in the desktop app. */
export function demoAideUnavailableReply(conversations: DemoAideConversation[]) {
  return conversations[0]?.messages[3]?.text ?? '';
}

export function toDemoAideMessages(threadId: string, messages: DemoAideConversation['messages']): AssistantMessage[] {
  return messages.map((message, index) => ({ ...message, id: `${threadId}-${index}`, state: 'ready' }));
}

export function toDemoAideRecord(
  threadId: string,
  title: string,
  preview: string
): NativeAssistantThreadIndexRecord {
  return {
    agentToolVersion: 0,
    archivedAt: null,
    continuedFromThreadId: null,
    createdAt: '',
    deletedAt: null,
    lastOpenedAt: '',
    location: { type: 'workspace' },
    preview,
    provider: 'codex-app-server',
    providerThreadId: threadId,
    readError: null,
    readState: 'available',
    status: 'active',
    title,
    updatedAt: ''
  };
}
