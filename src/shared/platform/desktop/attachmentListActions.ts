import type { NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

export async function listUsedAttachments() {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('attachment_list_runtime_unavailable');
  return await invoke(NATIVE_COMMANDS.listUsedAttachments, undefined) as NativeUsedAttachment[];
}
