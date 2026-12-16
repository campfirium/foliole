import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import type {
  NativeApplyNodePdfCompressionResult,
  NativeNodePdfCompressionSource,
  NativeReplaceNodePdfResult,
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

export async function applyNodePdfCompression(input: {
  bytes: Uint8Array;
  expectedStorageKey: string;
  nodeId: string;
  originalFolder: PdfCompressOriginalFolder;
}) {
  return await requireInvoke()(NATIVE_COMMANDS.applyNodePdfCompression, {
    bytes: input.bytes,
    expected_storage_key: input.expectedStorageKey,
    node_id: input.nodeId,
    original_folder: input.originalFolder
  }) as NativeApplyNodePdfCompressionResult;
}

export async function revealPdfOriginalCopy(filePath: string) {
  return await requireInvoke()(NATIVE_COMMANDS.revealPdfOriginalCopy, { path: filePath }) as { status: 'revealed' | 'invalid' };
}

/** Downloads subfolder named in the interface language, so users find it under the name they read. */
export function pdfOriginalFolderFor(locale: string): PdfCompressOriginalFolder {
  return locale.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export async function replaceNodePdf(nodeId: string, originalFolder: PdfCompressOriginalFolder) {
  return await requireInvoke()(NATIVE_COMMANDS.replaceNodePdf, {
    node_id: nodeId,
    original_folder: originalFolder
  }) as NativeReplaceNodePdfResult;
}
