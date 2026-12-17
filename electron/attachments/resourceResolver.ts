import { webcrypto } from 'node:crypto';
import fs from 'node:fs';

import { classifyAttachmentBytes } from '../../lib/platform/attachmentByteClassification.js';
import { parseCanonicalAttachmentStorageKey } from '../../lib/platform/attachmentResource.js';
import type { NativeAttachmentResourceResolution } from '../../lib/platform/nativeUtilityContract.js';

import { buildAttachmentAssetUrl } from './attachmentAssetUrl.js';
import { readAttachmentLibraryPathSnapshot } from './attachmentLibraryPathSnapshot.js';
import { restoreAttachmentFromTrash } from './attachmentTrashFiles.js';
import { buildAttachmentStorageFileName, resolveAttachmentStorageKeyPath } from './storagePath.js';

export type ResolvedAttachmentFile =
  | {
      bytes: Buffer;
      filePath: string;
      mimeType: string | null;
      status: 'ready';
    }
  | {
      status: 'missing_file';
      mimeType: string | null;
    }
  | {
      status: 'not_found';
    };

export function resolveAttachmentStoragePath(
  contentHash: string,
  assetsDir = resolveAttachmentAssetsDir(),
  mimeType: string
) {
  return resolveAttachmentStorageKeyPath(assetsDir, buildAttachmentStorageFileName(contentHash, mimeType));
}

/** Resolves a send-only path without loading the attachment into memory. */
export function resolveAttachmentFileForSync(storageKey: string) {
  const snapshot = readAttachmentLibraryPathSnapshot();
  const parsed = parseCanonicalAttachmentStorageKey(storageKey);
  if (!snapshot || !parsed) return { status: 'not_found' as const };
  const filePath = resolveAttachmentStorageKeyPath(snapshot.assetsDir, storageKey);
  try {
    if (!fs.existsSync(filePath)) restoreAttachmentFromTrash(snapshot.assetsDir, storageKey);
    if (!fs.lstatSync(filePath).isFile()) return { status: 'missing_file' as const };
    const descriptor = fs.openSync(filePath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    try {
      const stat = fs.fstatSync(descriptor);
      if (!stat.isFile()) return { status: 'missing_file' as const };
      const prefix = Buffer.alloc(128);
      const count = fs.readSync(descriptor, prefix, 0, prefix.length, 0);
      if (classifyAttachmentBytes(prefix.subarray(0, count)) !== parsed.mimeType) {
        return { status: 'missing_file' as const };
      }
      return { status: 'ready' as const, filePath, mimeType: parsed.mimeType,
        sizeBytes: stat.size };
    } finally { fs.closeSync(descriptor); }
  } catch {
    return { status: 'missing_file' as const };
  }
}

export function resolveAttachmentAssetsDir() {
  const snapshot = readAttachmentLibraryPathSnapshot();
  if (!snapshot) throw new Error('attachment library path snapshot is unavailable');
  return snapshot.assetsDir;
}

export async function resolveAttachmentFile(storageKey: string, assetsDir?: string): Promise<ResolvedAttachmentFile> {
  const snapshot = readAttachmentLibraryPathSnapshot();
  if (!assetsDir && !snapshot) return { status: 'not_found' };
  const resolvedAssetsDir = assetsDir ?? snapshot!.assetsDir;
  const parsed = parseCanonicalAttachmentStorageKey(storageKey);
  if (!parsed) return { status: 'not_found' };
  const canonicalPath = resolveAttachmentStorageKeyPath(resolvedAssetsDir, storageKey);
  let bytes: Buffer<ArrayBuffer>;
  try {
    if (!fs.existsSync(canonicalPath)) restoreAttachmentFromTrash(resolvedAssetsDir, storageKey);
    const linkStat = await fs.promises.lstat(canonicalPath);
    if (linkStat.isSymbolicLink() || !linkStat.isFile()) {
      return { status: 'missing_file', mimeType: parsed.mimeType };
    }
    const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
    const descriptor = await fs.promises.open(canonicalPath, flags);
    try {
      const stat = await descriptor.stat();
      if (!stat.isFile()) return { status: 'missing_file', mimeType: parsed.mimeType };
      bytes = await descriptor.readFile();
      if (Buffer.from(await webcrypto.subtle.digest('SHA-256', bytes)).toString('hex') !== parsed.contentHash ||
          classifyAttachmentBytes(bytes) !== parsed.mimeType) {
        return { status: 'missing_file', mimeType: parsed.mimeType };
      }
    } finally {
      await descriptor.close();
    }
  } catch {
    console.warn('[native] attachment resource file missing', {
      area: 'native',
      action: 'resolve_attachment_resource',
      storage_key: storageKey,
      expected_path: canonicalPath,
      fallback: 'return_missing_file'
    });
    return { status: 'missing_file', mimeType: parsed.mimeType };
  }
  return {
    bytes,
    status: 'ready',
    filePath: canonicalPath,
    mimeType: parsed.mimeType
  };
}

export async function resolveAttachmentResource(storageKey: string, assetsDir?: string): Promise<NativeAttachmentResourceResolution> {
  const resolved = await resolveAttachmentFile(storageKey, assetsDir);
  if (resolved.status === 'not_found') {
    return {
      status: 'not_found',
      resource_url: null
    };
  }
  if (resolved.status === 'missing_file') {
    return {
      status: 'missing_file',
      mime_type: resolved.mimeType,
      resource_url: null
    };
  }
  return {
    status: 'ready',
    mime_type: resolved.mimeType,
    resource_url: buildAttachmentAssetUrl(storageKey)
  };
}
