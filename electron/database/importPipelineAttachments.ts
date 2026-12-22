import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL } from '../../lib/core/database/framedSyncResourceAvailability.js';
import { upsertNodeResourceReference } from '../../lib/core/database/nodeResourceReferences.js';
import { isUnmanagedImportImage } from '../../lib/core/import/importImagePolicy.js';
import { hashFile } from '../attachments/canonicalAttachmentPreflightFiles.js';
import { writeFileDurablySync } from '../attachments/durableAttachmentFile.js';
import { MAX_IMAGE_BYTES, prepareCanonicalImageAttachment } from '../attachments/importImageAttachmentBytes.js';
import { resolveAttachmentAssetsDir, resolveAttachmentStoragePath } from '../attachments/resourceResolver.js';

import { openDatabaseConnection } from './connection.js';
import type { LocalImageLocator } from './importImageSourcePaths.js';
import { replaceNodePdfResourceReference } from './nodeResources.js';
import { enqueuePdfAttachmentIndexing, markPdfAttachmentIndexPending } from './pdfIndexing.js';

const IMAGE_ATTACHMENT_ROLE = 'image';
const PDF_ATTACHMENT_ROLE = 'reference';
const PDF_MIME_TYPE = 'application/pdf';

function createContentHash(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function persistAttachmentFile(storagePath: string, bytes: Uint8Array) {
  if (fs.existsSync(storagePath)) {
    if (createContentHash(fs.readFileSync(storagePath)) !== createContentHash(bytes)) {
      throw new Error('canonical attachment path contains different bytes');
    }
    return false;
  }
  fs.mkdirSync(path.dirname(storagePath), { recursive: true });
  writeFileDurablySync(storagePath, bytes);
  return true;
}

function importLocalImageAttachment(nodeId: string, sourcePath: string, label = sourcePath) {
  let createdFile = false;
  let storagePath = '';
  try {
    // A file past the import size limit is read as empty, which is rejected as unsupported, never held whole.
    const sourceBytes = fs.statSync(sourcePath).size > MAX_IMAGE_BYTES ? Buffer.alloc(0) : fs.readFileSync(sourcePath);
    const prepared = prepareCanonicalImageAttachment(sourceBytes);
    if (!prepared) return { message: `Unsupported local image: ${label}`, reason: 'unsupported' as const, status: 'error' as const };
    storagePath = resolveAttachmentStoragePath(prepared.hash, undefined, prepared.mimeType);
    createdFile = persistAttachmentFile(storagePath, prepared.bytes);
    openDatabaseConnection().driver.execute(FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL, [prepared.hash, 1]);
    openDatabaseConnection().driver.transaction(() => {
      const driver = openDatabaseConnection().driver;
      const row = driver.queryOne<{ resource_references: string }>('SELECT resource_references FROM nodes WHERE id = ?', [nodeId]);
      if (!row) throw new Error('image_import_node_unavailable');
      driver.execute('UPDATE nodes SET resource_references = ?, sync_dirty = 1 WHERE id = ?',
        [upsertNodeResourceReference(row.resource_references, { storage_key: prepared.storageKey, original_name: path.basename(label), role: IMAGE_ATTACHMENT_ROLE }), nodeId]);
    });
    return {
      attachmentId: prepared.hash, mimeType: prepared.mimeType, originalName: path.basename(label),
      status: 'imported' as const, storageKey: prepared.storageKey
    };
  } catch {
    if (createdFile && storagePath) fs.rmSync(storagePath, { force: true });
    return { message: `Local image unavailable: ${label}`, reason: 'unreadable' as const, status: 'error' as const };
  }
}

export function importMarkdownImageAttachment(input: {
  destination: string;
  locate: LocalImageLocator;
  nodeId: string;
  syntax: 'markdown' | 'obsidian';
}) {
  if (!isUnmanagedImportImage(input.destination, input.syntax)) return { status: 'skipped' as const };
  const location = input.locate(input.destination, input.syntax);
  if (location.status === 'unresolvable') return { status: 'skipped' as const };
  if (location.status === 'ambiguous') {
    return { message: `Ambiguous local image name: ${location.sourcePath}`, reason: 'ambiguous' as const, status: 'error' as const };
  }
  if (location.status === 'missing') {
    return { message: `Missing local image: ${location.sourcePath}`, reason: 'missing' as const, status: 'error' as const };
  }
  return importLocalImageAttachment(input.nodeId, location.sourcePath, location.label);
}

const PDF_COPY_CHUNK_BYTES = 4 * 1024 * 1024;

/**
 * Copies a PDF into the attachment store a chunk at a time, hashing as it goes, so no size has to fit in memory.
 * The copy lands under its `<sha256>.pdf` key only once complete; an identical existing original is kept.
 */
export function persistPdfSourceFile(sourcePath: string) {
  const assetsDir = resolveAttachmentAssetsDir();
  fs.mkdirSync(assetsDir, { recursive: true });
  const temporary = path.join(assetsDir, `.import-${randomUUID()}.part`);
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(PDF_COPY_CHUNK_BYTES);
  const source = fs.openSync(sourcePath, 'r');
  try {
    const target = fs.openSync(temporary, 'wx');
    try {
      for (let read; (read = fs.readSync(source, buffer, 0, buffer.length, null)) > 0;) {
        const chunk = buffer.subarray(0, read);
        hash.update(chunk);
        fs.writeSync(target, chunk);
      }
      fs.fsyncSync(target);
    } finally { fs.closeSync(target); }
    const contentHash = hash.digest('hex');
    const storagePath = resolveAttachmentStoragePath(contentHash, assetsDir, PDF_MIME_TYPE);
    if (fs.existsSync(storagePath)) {
      if (hashFile(storagePath) !== contentHash) throw new Error('canonical attachment path contains different bytes');
    } else {
      fs.renameSync(temporary, storagePath);
    }
    return contentHash;
  } finally {
    fs.closeSync(source);
    fs.rmSync(temporary, { force: true });
  }
}

/** The same chunked copy for callers outside a synchronous transaction, so a large file never stalls the main process. */
export async function persistPdfSourceFileAsync(sourcePath: string) {
  const assetsDir = resolveAttachmentAssetsDir();
  await fs.promises.mkdir(assetsDir, { recursive: true });
  const temporary = path.join(assetsDir, `.import-${randomUUID()}.part`);
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(PDF_COPY_CHUNK_BYTES);
  const source = await fs.promises.open(sourcePath, 'r');
  try {
    const target = await fs.promises.open(temporary, 'wx');
    try {
      for (let read; (read = (await source.read(buffer, 0, buffer.length, null)).bytesRead) > 0;) {
        const chunk = buffer.subarray(0, read);
        hash.update(chunk);
        await target.write(chunk);
      }
      await target.sync();
    } finally { await target.close(); }
    const contentHash = hash.digest('hex');
    const storagePath = resolveAttachmentStoragePath(contentHash, assetsDir, PDF_MIME_TYPE);
    if (fs.existsSync(storagePath)) {
      if (hashFile(storagePath) !== contentHash) throw new Error('canonical attachment path contains different bytes');
    } else {
      await fs.promises.rename(temporary, storagePath);
    }
    return contentHash;
  } finally {
    await source.close();
    await fs.promises.rm(temporary, { force: true });
  }
}

export function importPdfSourceAttachment(nodeId: string, sourcePath: string) {
  if (!sourcePath.trim() || !fs.existsSync(sourcePath)) return null;
  const hash = persistPdfSourceFile(sourcePath);
  replaceNodePdfResourceReference(nodeId, {
    storage_key: `${hash}.pdf`, original_name: path.basename(sourcePath), role: PDF_ATTACHMENT_ROLE
  });
  markPdfAttachmentIndexPending(hash);
  enqueuePdfAttachmentIndexing(hash);
  return hash;
}
