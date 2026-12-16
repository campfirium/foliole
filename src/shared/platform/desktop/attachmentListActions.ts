import type { NativeApplyAttachmentCompressionResult, NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

export async function listUsedAttachments() {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('attachment_list_runtime_unavailable');
  return await invoke(NATIVE_COMMANDS.listUsedAttachments, undefined) as NativeUsedAttachment[];
}

export async function applyAttachmentPdfCompression(args: { storageKey: string; bytes: Uint8Array; originalFolder: 'en' | 'zh' }) {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('attachment_list_runtime_unavailable');
  return await invoke(NATIVE_COMMANDS.applyAttachmentPdfCompression, {
    bytes: args.bytes, original_folder: args.originalFolder, storage_key: args.storageKey
  }) as NativeApplyAttachmentCompressionResult;
}

export async function applyAttachmentImageCompression(args: { storageKey: string; bytes: Uint8Array; originalFolder: 'en' | 'zh' }) {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('attachment_list_runtime_unavailable');
  return await invoke(NATIVE_COMMANDS.applyAttachmentImageCompression, {
    bytes: args.bytes, original_folder: args.originalFolder, storage_key: args.storageKey
  }) as NativeApplyAttachmentCompressionResult;
}

export async function openAttachmentFile(storageKey: string, inTrash: boolean) {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('attachment_list_runtime_unavailable');
  return await invoke(NATIVE_COMMANDS.openAttachmentFile, { in_trash: inTrash, storage_key: storageKey }) as { status: string };
}
