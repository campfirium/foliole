import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import type {
  NativeApplyNodePdfCompressionResult,
  NativeNodePdfCompressionSource,
  NativeRestoreNodePdfOriginalResult,
  NativeRevertNodePdfCompressionResult,
  PdfCompressOriginalFolder
} from '../../../../lib/platform/nativePdfCompressContract';
import { getRuntimeInvoke } from '../runtimeInvoke';

function requireInvoke() {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('pdf_compress_runtime_unavailable');
  return invoke;
}

export async function loadNodePdfCompressionSource(nodeId: string) {
  return await requireInvoke()(NATIVE_COMMANDS.loadNodePdfCompressionSource, { node_id: nodeId }) as NativeNodePdfCompressionSource;
}

function toBase64(bytes: Uint8Array) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

export async function applyNodePdfCompression(input: {
  bytes: Uint8Array;
  expectedStorageKey: string;
  nodeId: string;
  originalFolder: PdfCompressOriginalFolder;
}) {
  return await requireInvoke()(NATIVE_COMMANDS.applyNodePdfCompression, {
    bytes_base64: toBase64(input.bytes),
    expected_storage_key: input.expectedStorageKey,
    node_id: input.nodeId,
    original_folder: input.originalFolder
  }) as NativeApplyNodePdfCompressionResult;
}

export async function revertNodePdfCompression(input: {
  compressedStorageKey: string;
  nodeId: string;
  originalPath: string | null;
  originalStorageKey: string;
}) {
  return await requireInvoke()(NATIVE_COMMANDS.revertNodePdfCompression, {
    compressed_storage_key: input.compressedStorageKey,
    node_id: input.nodeId,
    original_path: input.originalPath,
    original_storage_key: input.originalStorageKey
  }) as NativeRevertNodePdfCompressionResult;
}

export async function revealPdfCompressionOriginal(path: string) {
  return await requireInvoke()(NATIVE_COMMANDS.revealPdfCompressionOriginal, { path }) as { status: 'revealed' | 'invalid' };
}

export async function restoreNodePdfOriginal(nodeId: string) {
  return await requireInvoke()(NATIVE_COMMANDS.restoreNodePdfOriginal, {
    node_id: nodeId
  }) as NativeRestoreNodePdfOriginalResult;
}
