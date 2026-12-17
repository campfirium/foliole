import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

import { classifyAttachmentBytes } from '../../../lib/platform/attachmentByteClassification';
import { buildCanonicalAttachmentStorageKey } from '../../../lib/platform/attachmentResource';
import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type { NativeImportLocalImageAttachmentResult } from '../../../lib/platform/nativeStorageContract';
import { REMOTE_IMAGE_MAX_BYTES } from '../../../lib/platform/remoteImageResourceContract';
import { canonicalImageBytes } from '../../../lib/platform/svgSanitizer';

import { getDemoAttachmentStore } from './runtime/demoAttachmentStore';
import { getDemoRuntimeState } from './runtime/demoRuntime';
import { getRuntimeInvoke } from './runtimeInvoke';

const DEMO_MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function isImportResult(value: unknown): value is NativeImportLocalImageAttachmentResult {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return candidate.status === 'imported' || candidate.status === 'error';
}

function encodeBytesToBase64(bytes: Uint8Array) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    const chunk = bytes.subarray(index, index + 0x8000);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function importDemoImageBytes(received: Uint8Array, originalName: string | undefined) {
  if (received.length > DEMO_MAX_IMAGE_BYTES) {
    return null;
  }
  const bytes = canonicalImageBytes(received);
  const mimeType = classifyAttachmentBytes(bytes);
  if (!mimeType.startsWith('image/')) {
    return null;
  }
  const hash = bytesToHex(sha256(bytes));
  const storageKey = buildCanonicalAttachmentStorageKey(hash, mimeType);
  if (!storageKey) {
    return null;
  }
  if (!(await getDemoAttachmentStore().put(storageKey, bytes, mimeType))) {
    return null;
  }
  const result: NativeImportLocalImageAttachmentResult = {
    status: 'imported',
    attachment_id: `demo-${hash}`,
    attachment_record: 'created',
    created_at: new Date().toISOString(),
    hash,
    mime_type: mimeType,
    original_name: originalName || storageKey,
    size_bytes: bytes.length,
    storage_key: storageKey,
    stored_file: 'created'
  };
  return result;
}

export async function importClipboardImageAttachmentBytes(args: {
  bytesBase64: string;
  mimeType: string;
  nodeId: string;
  originalName?: string;
}) {
  if (getDemoRuntimeState().isDemo) {
    const binary = atob(args.bytesBase64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return importDemoImageBytes(bytes, args.originalName);
  }
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }

  const result = await runtimeInvoke(NATIVE_COMMANDS.importClipboardImageAttachment, args);

  return isImportResult(result) ? result : null;
}

export async function importClipboardImageAttachment(nodeId: string, file: File) {
  if (getDemoRuntimeState().isDemo) {
    if (file.size > DEMO_MAX_IMAGE_BYTES) {
      return null;
    }
    return importDemoImageBytes(new Uint8Array(await file.arrayBuffer()), file.name);
  }
  // The desktop host refuses a larger image anyway; refuse it before reading and Base64-encoding the whole file.
  if (file.size > REMOTE_IMAGE_MAX_BYTES) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  return importClipboardImageAttachmentBytes({
    bytesBase64: encodeBytesToBase64(bytes),
    mimeType: file.type,
    nodeId,
    originalName: file.name
  });
}
