import { createHash } from 'node:crypto';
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
      filePath: string;
      mimeType: string | null;
      sizeBytes: number;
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

const VERIFY_CHUNK_BYTES = 4 * 1024 * 1024;
/** Enough to tell every signature apart; only an SVG, which is size-capped, is judged on its whole text. */
const CLASSIFY_PREFIX_BYTES = 64 * 1024;

/** Hashes the open file a chunk at a time and returns its first bytes; the file is never held whole. */
async function hashOpenFile(descriptor: fs.promises.FileHandle, size: number) {
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(Math.min(VERIFY_CHUNK_BYTES, Math.max(size, 1)));
  let prefix = Buffer.alloc(0);
  for (let position = 0; position < size;) {
    const { bytesRead } = await descriptor.read(buffer, 0, buffer.length, position);
    if (bytesRead === 0) throw new Error('attachment file changed while being read');
    const chunk = buffer.subarray(0, bytesRead);
    if (prefix.length < CLASSIFY_PREFIX_BYTES) {
      prefix = Buffer.concat([prefix, chunk.subarray(0, CLASSIFY_PREFIX_BYTES - prefix.length)]);
    }
    hash.update(chunk);
    position += bytesRead;
  }
  return { hash: hash.digest('hex'), prefix };
}

export async function resolveAttachmentFile(storageKey: string, assetsDir?: string): Promise<ResolvedAttachmentFile> {
  const snapshot = readAttachmentLibraryPathSnapshot();
  if (!assetsDir && !snapshot) return { status: 'not_found' };
  const resolvedAssetsDir = assetsDir ?? snapshot!.assetsDir;
  const parsed = parseCanonicalAttachmentStorageKey(storageKey);
  if (!parsed) return { status: 'not_found' };
  const canonicalPath = resolveAttachmentStorageKeyPath(resolvedAssetsDir, storageKey);
  let sizeBytes: number;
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
      sizeBytes = stat.size;
      const { hash, prefix } = await hashOpenFile(descriptor, stat.size);
      // An SVG is judged on its whole text; it is size-capped at import, so reading it again is bounded.
      const judged = parsed.mimeType === 'image/svg+xml' ? await descriptor.readFile() : prefix;
      if (hash !== parsed.contentHash || classifyAttachmentBytes(judged) !== parsed.mimeType) {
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
    status: 'ready',
    filePath: canonicalPath,
    mimeType: parsed.mimeType,
    sizeBytes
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
