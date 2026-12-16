import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import { parseNodeResourceReferences } from '../../lib/core/database/nodeResourceReferences.js';
import { classifyAttachmentBytes } from '../../lib/platform/attachmentByteClassification.js';
import { buildCanonicalAttachmentStorageKey } from '../../lib/platform/attachmentResource.js';
import type { NativeApplyAttachmentCompressionResult } from '../../lib/platform/nativeAttachmentListContract.js';
import type { PdfCompressOriginalFolder } from '../../lib/platform/nativePdfCompressContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadOrCreateDesktopHostName } from '../database/hostProfile.js';
import { persistAttachmentFile } from '../database/importPipelineAttachments.js';
import { notifyWorkspaceContentChanged } from '../ipc/workspaceContentChangedEvents.js';

import { saveOriginalCopy } from './attachmentPdfCompress.js';
import { deleteUnreferencedAttachment } from './attachmentPdfSwap.js';
import { isNodeBeingEdited, rewriteImageKeyInNode } from './imageAddressMigrationNode.js';
import { resolveAttachmentFileForSync, resolveAttachmentStoragePath } from './resourceResolver.js';

/** Every topic, Trash included, that shows this image file. */
function imageOwners(storageKey: string) {
  return openDatabaseConnection().driver.queryAll<{ id: string; deleted_at: string | null; resource_references: string }>(
    'SELECT id, deleted_at, resource_references FROM nodes WHERE instr(resource_references, ?) > 0 ORDER BY id', [storageKey]
  ).filter((node) => parseNodeResourceReferences(node.resource_references)
    .some((reference) => reference.role === 'image' && reference.storage_key === storageKey));
}

/** Characters a file name cannot hold become underscores. */
function safeName(name: string) {
  return name.replace(/[<>:"/\\|?*]/g, '_').replace(/./gu, (char) => (char.charCodeAt(0) < 0x20 ? '_' : char));
}

/** The name the user knows the image by, for its copy in Downloads; a hash-only name falls back to the topic title. */
function originalImageName(storageKey: string, owners: ReturnType<typeof imageOwners>) {
  const extension = path.extname(storageKey);
  const named = owners.flatMap((node) => parseNodeResourceReferences(node.resource_references))
    .find((reference) => reference.storage_key === storageKey && reference.original_name)?.original_name ?? '';
  const base = safeName(path.win32.basename(named.trim()));
  if (base && !/^[0-9a-f]{64}(\.|$)/i.test(base)) return path.extname(base) ? base : `${base}${extension}`;
  const title = openDatabaseConnection().driver.queryOne<{ title: string | null }>('SELECT title FROM nodes WHERE id = ?', [owners[0]!.id])?.title;
  const stem = safeName(title?.trim() ?? '').slice(0, 80) || 'Image';
  return `${stem}${extension}`;
}

/** A moved image keeps its name; only the extension follows the new format. */
function renameTo(extension: string) {
  return (name: string | null) => {
    if (!name) return name;
    const current = path.extname(name);
    return `${current ? name.slice(0, -current.length) : name}${extension}`;
  };
}

/**
 * Replaces one image file in every topic that shows it, re-anchoring highlights and versioning the change. The
 * original goes to Downloads first; a topic open in an editor leaves the file for later.
 */
export async function applyAttachmentImageCompression(input: {
  bytes: Buffer;
  originalFolder: PdfCompressOriginalFolder;
  storageKey: string;
}): Promise<NativeApplyAttachmentCompressionResult> {
  const source = await runWithDatabaseConnectionOwner(() => {
    const owners = imageOwners(input.storageKey);
    if (!owners.some((node) => node.deleted_at === null)) return null;
    const { driver } = openDatabaseConnection();
    if (owners.some((node) => isNodeBeingEdited(driver, node.id))) return 'editing' as const;
    return { name: originalImageName(input.storageKey, owners) };
  });
  if (!source) return { status: 'changed' };
  if (source === 'editing') return { status: 'editing' };
  const resolved = resolveAttachmentFileForSync(input.storageKey);
  if (resolved.status !== 'ready') return { status: 'missing_file' };
  const kind = classifyAttachmentBytes(input.bytes);
  const hash = createHash('sha256').update(input.bytes).digest('hex');
  const storageKey = kind.startsWith('image/') ? buildCanonicalAttachmentStorageKey(hash, kind) : null;
  if (!storageKey || storageKey === input.storageKey || input.bytes.byteLength >= resolved.sizeBytes) return { status: 'invalid' };

  const savedPath = await saveOriginalCopy(input.originalFolder, source.name, await fs.readFile(resolved.filePath));
  persistAttachmentFile(resolveAttachmentStoragePath(hash, undefined, kind), input.bytes);
  const changedIds = await runWithDatabaseConnectionOwner(() => {
    const { driver } = openDatabaseConnection();
    const owners = imageOwners(input.storageKey);
    if (!owners.some((node) => node.deleted_at === null) || owners.some((node) => isNodeBeingEdited(driver, node.id))) return null;
    const rewrite = { matches: (key: string) => key === input.storageKey, rename: renameTo(path.extname(storageKey)), target: storageKey };
    const hostName = loadOrCreateDesktopHostName();
    const now = new Date().toISOString();
    return driver.transaction(() => owners.flatMap((node) => rewriteImageKeyInNode(driver, node.id, rewrite, hostName, now, { includeDeleted: true }) || []));
  }).catch(() => null);
  if (!changedIds) {
    await fs.rm(savedPath, { force: true });
    await deleteUnreferencedAttachment(storageKey);
    return { status: 'changed' };
  }
  notifyWorkspaceContentChanged(null, { workspaceScope: { kind: 'nodes', nodeIds: changedIds } });
  await deleteUnreferencedAttachment(input.storageKey);
  return { original_path: savedPath, status: 'applied', storage_key: storageKey };
}
