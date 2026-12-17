import fs from 'node:fs';
import path from 'node:path';

import { attachmentSourceVerification } from '../../lib/core/sync/attachmentSourceVerification.js';
import type { AttachmentFileEntry } from '../../lib/platform/attachmentMaintenanceContract.js';
import { CANONICAL_EXTENSION_BY_MIME, parseCanonicalAttachmentStorageKey } from '../../lib/platform/attachmentResource.js';

import { assertAttachmentFileNotLeased } from './attachmentFileLease.js';

export function attachmentTrashDirectory(assetsDir: string) { return `${assetsDir}.trash`; }

export function inventoryAttachmentDirectory(directory: string): AttachmentFileEntry[] {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory).flatMap((storageKey) => {
    if (!parseCanonicalAttachmentStorageKey(storageKey)) return [];
    const stat = fs.lstatSync(path.join(directory, storageKey));
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('attachment_inventory_unsafe_file');
    return [{ storageKey, sizeBytes: stat.size }];
  });
}

export function moveAttachmentToTrash(assetsDir: string, storageKey: string) {
  moveAttachment(assetsDir, storageKey, true);
}

export function restoreAttachmentFromTrash(assetsDir: string, storageKey: string) {
  moveAttachment(assetsDir, storageKey, false);
}

function moveAttachment(assetsDir: string, storageKey: string, toTrash: boolean) {
  if (!parseCanonicalAttachmentStorageKey(storageKey)) throw new Error('attachment_storage_key_invalid');
  attachmentSourceVerification.invalidate(storageKey);
  const trash = attachmentTrashDirectory(assetsDir);
  const source = path.join(toTrash ? assetsDir : trash, storageKey);
  const destination = path.join(toTrash ? trash : assetsDir, storageKey);
  if (!fs.existsSync(source)) return;
  assertAttachmentFileNotLeased(path.join(assetsDir, storageKey));
  assertRegularFile(source);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  if (fs.existsSync(destination)) {
    assertRegularFile(destination);
    fs.unlinkSync(source);
  } else fs.renameSync(source, destination);
}

export function removeTrashedAttachment(assetsDir: string, storageKey: string) {
  if (!parseCanonicalAttachmentStorageKey(storageKey)) throw new Error('attachment_storage_key_invalid');
  attachmentSourceVerification.invalidate(storageKey);
  const file = path.join(attachmentTrashDirectory(assetsDir), storageKey);
  assertAttachmentFileNotLeased(path.join(assetsDir, storageKey));
  assertRegularFile(file);
  fs.unlinkSync(file);
}

function assertRegularFile(file: string) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('attachment_file_unsafe');
}

/**
 * Availability is recorded per content hash, so a copy of the same bytes under another extension keeps the hash
 * available after this key's file is gone.
 */
export function attachmentFileAvailable(assetsDir: string, storageKey: string) {
  const identity = parseCanonicalAttachmentStorageKey(storageKey);
  if (!identity) throw new Error('attachment_storage_key_invalid');
  for (const root of [assetsDir, attachmentTrashDirectory(assetsDir)]) {
    for (const extension of new Set(Object.values(CANONICAL_EXTENSION_BY_MIME))) {
      const file = path.join(root, `${identity.contentHash}${extension}`);
      if (fs.existsSync(file)) { assertRegularFile(file); return true; }
    }
  }
  return false;
}
