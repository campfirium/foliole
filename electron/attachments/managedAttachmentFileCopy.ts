import { createHash } from 'node:crypto';
import { createReadStream, constants } from 'node:fs';
import { copyFile, open, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { classifyAttachmentBytes } from '../../lib/platform/attachmentByteClassification.js';
import { canonicalImageBytes, looksLikeSvg, MAX_SVG_ATTACHMENT_BYTES } from '../../lib/platform/svgSanitizer.js';

import type { StagedManagedAttachment } from './managedAttachmentFileStage.js';
import { publishImmutableAttachment } from './publishImmutableAttachment.js';
import { resolveAttachmentStoragePath } from './resourceResolver.js';
import { buildAttachmentStorageFileName } from './storagePath.js';

export async function hashAttachmentFile(filePath: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

export async function readAttachmentPrefix(filePath: string) {
  const file = await open(filePath, 'r');
  try {
    const prefix = Buffer.alloc(64 * 1024);
    const { bytesRead } = await file.read(prefix, 0, prefix.length, 0);
    return prefix.subarray(0, bytesRead);
  } finally { await file.close(); }
}

export async function prepareCanonicalImageAttachmentFile(filePath: string) {
  const prefix = await readAttachmentPrefix(filePath);
  if (looksLikeSvg(prefix)) {
    // An SVG is stored as its sanitized text, so it is read whole and its hash covers what is written.
    if ((await stat(filePath)).size > MAX_SVG_ATTACHMENT_BYTES) return null;
    const bytes = canonicalImageBytes(await readFile(filePath));
    const svgType = classifyAttachmentBytes(bytes);
    if (svgType !== 'image/svg+xml') return null;
    const hash = createHash('sha256').update(bytes).digest('hex');
    return { bytes, hash, mimeType: svgType, sizeBytes: bytes.byteLength, storageKey: buildAttachmentStorageFileName(hash, svgType) };
  }
  const mimeType = classifyAttachmentBytes(prefix);
  if (!mimeType.startsWith('image/')) return null;
  const hash = await hashAttachmentFile(filePath);
  return { bytes: null as Uint8Array | null, hash, mimeType, sizeBytes: (await stat(filePath)).size, storageKey: buildAttachmentStorageFileName(hash, mimeType) };
}

export async function stageManagedAttachmentFileCopy(input: {
  assetsDir?: string;
  sourcePath: string;
  contentHash: string;
  mimeType: string;
  originalName: string;
  bytes?: Uint8Array;
  now?: string;
}): Promise<StagedManagedAttachment> {
  const storagePath = resolveAttachmentStoragePath(input.contentHash, input.assetsDir, input.mimeType);
  const createdFile = await publishImmutableAttachment(storagePath, input.contentHash,
    temporary => input.bytes
      ? writeFile(temporary, input.bytes, { flag: 'wx' })
      : copyFile(input.sourcePath, temporary, constants.COPYFILE_EXCL));
  return {
    contentHash: input.contentHash, createdAt: input.now ?? new Date().toISOString(), createdFile,
    mimeType: input.mimeType, originalName: path.basename(input.originalName),
    sizeBytes: (await stat(storagePath)).size, storagePath
  };
}
