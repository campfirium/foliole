import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL } from '../../lib/core/database/framedSyncResourceAvailability.js';
import { upsertNodeResourceReference } from '../../lib/core/database/nodeResourceReferences.js';
import { isUnmanagedImportImage } from '../../lib/core/import/importImagePolicy.js';
import { prepareCanonicalImageAttachment } from '../attachments/importImageAttachmentBytes.js';
import { resolveAttachmentStoragePath } from '../attachments/resourceResolver.js';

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
  fs.writeFileSync(storagePath, bytes, { flag: 'wx' });
  return true;
}

function importLocalImageAttachment(nodeId: string, sourcePath: string, label = sourcePath) {
  let createdFile = false;
  let storagePath = '';
  try {
    const sourceBytes = fs.readFileSync(sourcePath);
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

export function importPdfSourceAttachment(nodeId: string, sourcePath: string) {
  if (!sourcePath.trim() || !fs.existsSync(sourcePath)) return null;
  const sourceBytes = fs.readFileSync(sourcePath);
  const hash = createContentHash(sourceBytes);
  persistAttachmentFile(
    resolveAttachmentStoragePath(hash, undefined, PDF_MIME_TYPE),
    sourceBytes
  );
  replaceNodePdfResourceReference(nodeId, {
    storage_key: `${hash}.pdf`, original_name: path.basename(sourcePath), role: PDF_ATTACHMENT_ROLE
  });
  markPdfAttachmentIndexPending(hash);
  enqueuePdfAttachmentIndexing(hash);
  return hash;
}
