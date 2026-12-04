import type { NativeAssistantThreadMessageRecord } from '../../lib/platform/nativeAssistantContract.js';

// History keeps narration apart from the reply; the model gets back everything it wrote, in order.
export function composeAssistantModelText(
  message: Pick<NativeAssistantThreadMessageRecord, 'progress' | 'text'>
) {
  return [...(message.progress ?? []), message.text].filter((part) => part.trim()).join('\n\n');
}
