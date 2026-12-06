import type { NativeAssistantThreadMessageRecord } from '../../../lib/platform/nativeAssistantContract';
import type { NativeAssistantImageDraft } from '../../../lib/platform/nativeAssistantImageContract';

export interface AssistantMessage {
  activity?: 'thinking';
  createdAt?: string;
  failureText?: string;
  id: string;
  images?: NativeAssistantImageDraft[];
  progress?: string[];
  role: 'assistant' | 'user';
  skillsUsed?: string[];
  state?: 'failed' | 'pending' | 'ready';
  text: string;
}

export function threadMessagesToAssistantMessages(
  records: NativeAssistantThreadMessageRecord[]
): AssistantMessage[] {
  return records.map((record) => ({
    createdAt: record.createdAt,
    id: record.id,
    ...(record.progress?.length ? { progress: record.progress } : {}),
    role: record.role,
    ...(record.skillsUsed?.length ? { skillsUsed: record.skillsUsed } : {}),
    state: 'ready',
    text: record.text
  }));
}
