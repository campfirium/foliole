import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';

import type { NativeApplyAttachmentPdfCompressionResult } from '../../lib/platform/nativeAttachmentListContract.js';
import type { PdfCompressOriginalFolder } from '../../lib/platform/nativePdfCompressContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { persistAttachmentFile } from '../database/importPipelineAttachments.js';

import { originalFileName, saveOriginalCopy } from './attachmentPdfCompress.js';
import { currentPdfReference, deleteUnreferencedAttachment, swapPdfReference } from './attachmentPdfSwap.js';
import { isNodeBeingEdited } from './imageAddressMigrationNode.js';
import { readPdfCompressOriginalRecords, recordPdfCompressOriginalIfAbsent } from './pdfCompressOriginalStore.js';
import { resolveAttachmentFileForSync, resolveAttachmentStoragePath } from './resourceResolver.js';

/** Every topic, Trash included, whose PDF is this file: all of them move, so the old file can go at once. */
function pdfOwners(storageKey: string) {
  return openDatabaseConnection().driver.queryAll<{ id: string; deleted_at: string | null }>(
    'SELECT id, deleted_at FROM nodes WHERE instr(resource_references, ?) > 0 ORDER BY deleted_at IS NOT NULL, id', [storageKey]
  ).filter((node) => currentPdfReference(node.id)?.storage_key === storageKey);
}

function readSource(storageKey: string) {
  const owners = pdfOwners(storageKey);
  const live = owners.find((node) => node.deleted_at === null);
  if (!live) return null;
  const { driver } = openDatabaseConnection();
  if (owners.some((node) => isNodeBeingEdited(driver, node.id))) return 'editing' as const;
  const records = readPdfCompressOriginalRecords(openDatabaseConnection().dbPath);
  const earlier = owners.map((node) => records[node.id]).find((record) => record && record.originalStorageKey !== storageKey);
  return { earlierOriginalPath: earlier?.originalPath ?? null, name: originalFileName(live.id, currentPdfReference(live.id)!.original_name) };
}

/**
 * Replaces one PDF file for every topic that uses it. The original is saved to Downloads first; nothing changes
 * unless that save succeeds, and a topic that changed meanwhile stops the whole file.
 */
export async function applyAttachmentPdfCompression(input: {
  bytes: Buffer;
  originalFolder: PdfCompressOriginalFolder;
  storageKey: string;
}): Promise<NativeApplyAttachmentPdfCompressionResult> {
  const source = await runWithDatabaseConnectionOwner(() => readSource(input.storageKey));
  if (!source) return { status: 'changed' };
  if (source === 'editing') return { status: 'editing' };
  const resolved = resolveAttachmentFileForSync(input.storageKey);
  if (resolved.status !== 'ready') return { status: 'missing_file' };
  if (!input.bytes.subarray(0, 5).equals(Buffer.from('%PDF-')) || input.bytes.byteLength >= resolved.sizeBytes) {
    return { status: 'invalid' };
  }
  const hash = createHash('sha256').update(input.bytes).digest('hex');
  const storageKey = `${hash}.pdf`;

  const savedPath = source.earlierOriginalPath
    ? null
    : await saveOriginalCopy(input.originalFolder, source.name, await fs.readFile(resolved.filePath));
  persistAttachmentFile(resolveAttachmentStoragePath(hash, undefined, 'application/pdf'), input.bytes);
  const moved = await runWithDatabaseConnectionOwner(() => {
    const owners = pdfOwners(input.storageKey);
    if (!owners.some((node) => node.deleted_at === null)) return null;
    for (const owner of owners) swapPdfReference(owner.id, input.storageKey, storageKey, null);
    if (savedPath) {
      for (const owner of owners) {
        recordPdfCompressOriginalIfAbsent(openDatabaseConnection().dbPath, owner.id,
          { originalName: source.name, originalPath: savedPath, originalStorageKey: input.storageKey });
      }
    }
    return owners;
  });
  if (!moved) {
    if (savedPath) await fs.rm(savedPath, { force: true });
    await deleteUnreferencedAttachment(storageKey);
    return { status: 'changed' };
  }
  await deleteUnreferencedAttachment(input.storageKey);
  return { original_path: savedPath ?? source.earlierOriginalPath!, status: 'applied', storage_key: storageKey };
}
