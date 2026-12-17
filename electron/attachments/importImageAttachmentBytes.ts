import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

import { FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL } from '../../lib/core/database/framedSyncResourceAvailability.js';
import { classifyAttachmentBytes } from '../../lib/platform/attachmentByteClassification.js';
import type { NativeImportLocalImageAttachmentResult } from '../../lib/platform/nativeStorageContract.js';
import { canonicalImageBytes } from '../../lib/platform/svgSanitizer.js';
import { runWithDatabaseConnectionOwner, openDatabaseConnection } from '../database/connection.js';
import { readImageIntrinsicSize } from '../import/imageIntrinsicSize.js';

import { runWithImageAttachmentHashOwner } from './imageAttachmentHashOwner.js';
import { publishImmutableAttachmentBytes } from './publishImmutableAttachment.js';
import { resolveAttachmentStoragePath } from './resourceResolver.js';
import { buildAttachmentStorageFileName } from './storagePath.js';

export const MAX_IMAGE_BYTES = 32 * 1024 * 1024;

/**
 * Reads a local image source, but not past the import size limit: a larger file comes back empty, which
 * `prepareCanonicalImageAttachment` already rejects, so it is refused without ever being held in memory.
 */
export async function readImageSourceBytes(sourcePath: string) {
  const stat = await fs.stat(sourcePath);
  return stat.size > MAX_IMAGE_BYTES ? Buffer.alloc(0) : fs.readFile(sourcePath);
}

const MIME_TYPE_EXTENSION_MAP = new Map([
  ['image/avif', '.avif'],
  ['image/bmp', '.bmp'],
  ['image/gif', '.gif'],
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/svg+xml', '.svg'],
  ['image/webp', '.webp']
]);

export { resolveImageMimeType } from './imageFileMimeType.js';

interface ImportImageAttachmentBytesInput {
  bytes: Uint8Array;
  errorSource: string;
  mimeType: string;
  nodeId?: string;
  originalName: string;
}

function createContentHash(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function prepareCanonicalImageAttachment(sourceBytes: Uint8Array) {
  const bytes = canonicalImageBytes(sourceBytes);
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return null;
  const mimeType = classifyAttachmentBytes(bytes);
  if (!MIME_TYPE_EXTENSION_MAP.has(mimeType)) return null;
  const hash = createContentHash(bytes);
  return {
    bytes,
    hash,
    mimeType,
    sizeBytes: bytes.byteLength,
    storageKey: buildAttachmentStorageFileName(hash, mimeType)
  };
}

function createErrorResult(
  errorCode: 'node_not_found' | 'source_read_failed' | 'storage_write_failed' | 'unsupported_format',
  message: string,
  sourcePath: string
): NativeImportLocalImageAttachmentResult {
  return {
    status: 'error',
    error_code: errorCode,
    message,
    source_path: sourcePath
  };
}

function ensureNodeExists(nodeId: string) {
  const row = openDatabaseConnection().driver.queryOne<{ id: string }>(
    'SELECT id FROM nodes WHERE id = ?',
    [nodeId]
  );
  return Boolean(row);
}

function toImportedResult(input: {
  attachment: { id: string; createdAt: string; originalName: string };
  attachmentRecord: 'created' | 'reused';
  intrinsicSize: { height: number; width: number } | null;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  storedFile: 'created' | 'reused';
}): NativeImportLocalImageAttachmentResult {
  const result = {
    status: 'imported' as const,
    attachment_id: input.attachment.id,
    attachment_record: input.attachmentRecord,
    created_at: input.attachment.createdAt,
    hash: input.attachment.id,
    intrinsic_size: input.intrinsicSize,
    mime_type: input.mimeType,
    original_name: input.attachment.originalName ?? normalizeImageFileName('', input.mimeType),
    size_bytes: input.sizeBytes,
    storage_key: input.storageKey,
    stored_file: input.storedFile
  };
  return result;
}

async function persistAttachmentFile(storagePath: string, bytesHash: string, bytes: Uint8Array) {
  const created = await publishImmutableAttachmentBytes(storagePath, bytesHash, bytes);
  return created ? 'created' as const : 'reused' as const;
}

export function normalizeImageFileName(originalName: string | null | undefined, mimeType: string) {
  const trimmedName = originalName?.trim() ?? '';
  if (trimmedName) {
    return path.basename(trimmedName);
  }
  const extension = MIME_TYPE_EXTENSION_MAP.get(mimeType) ?? '.img';
  return `pasted-image${extension}`;
}


export async function importImageAttachmentBytes(
  input: ImportImageAttachmentBytesInput
): Promise<NativeImportLocalImageAttachmentResult> {
  const prepared = prepareCanonicalImageAttachment(input.bytes);
  if (!prepared) {
    return createErrorResult('unsupported_format', 'Only valid png, jpg, webp, gif, avif, bmp, and svg image bytes are supported.', input.errorSource);
  }
  return runWithImageAttachmentHashOwner(prepared.hash, () => importPreparedImageAttachmentBytes(input, prepared));
}

async function importPreparedImageAttachmentBytes(
  input: ImportImageAttachmentBytesInput,
  prepared: NonNullable<ReturnType<typeof prepareCanonicalImageAttachment>>
): Promise<NativeImportLocalImageAttachmentResult> {
  const normalizedNodeId = input.nodeId?.trim() || null;
  const normalizedOriginalName = normalizeImageFileName(input.originalName, prepared.mimeType);

  const preflightError = await runWithDatabaseConnectionOwner(() => {
    if (normalizedNodeId && !ensureNodeExists(normalizedNodeId)) {
      return createErrorResult('node_not_found', 'The target node does not exist.', input.errorSource);
    }
    return null;
  });
  if (preflightError) return preflightError;
  const storagePath = resolveAttachmentStoragePath(prepared.hash, undefined, prepared.mimeType);

  let storedFile: 'created' | 'reused';
  try {
    storedFile = await persistAttachmentFile(storagePath, prepared.hash, prepared.bytes);
    await runWithDatabaseConnectionOwner(() => openDatabaseConnection().driver.execute(
      FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL, [prepared.hash, 1]));
  } catch {
    return createErrorResult('storage_write_failed', 'The image could not be stored by the app.', input.errorSource);
  }

  const attachment = {
    id: prepared.hash,
    originalName: normalizedOriginalName,
    createdAt: (await fs.stat(storagePath)).birthtime.toISOString()
  };

  return toImportedResult({
    attachment,
    attachmentRecord: storedFile,
    intrinsicSize: readImageIntrinsicSize(prepared.bytes),
    mimeType: prepared.mimeType,
    sizeBytes: prepared.sizeBytes,
    storageKey: prepared.storageKey,
    storedFile
  });
}
