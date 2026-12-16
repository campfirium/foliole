import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import { app, dialog, type BrowserWindow } from 'electron';

import { parseCanonicalAttachmentStorageKey } from '../../lib/platform/attachmentResource.js';
import type { NativeRestoreNodePdfOriginalResult } from '../../lib/platform/nativePdfCompressContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { persistAttachmentFile } from '../database/importPipelineAttachments.js';

import { currentPdfReference, deleteUnreferencedAttachment, swapPdfReference } from './attachmentPdfSwap.js';
import { clearPdfCompressOriginalRecord, readPdfCompressOriginalRecord } from './pdfCompressOriginalStore.js';
import { resolveAttachmentFileForSync, resolveAttachmentStoragePath } from './resourceResolver.js';

const PDF_MIME_TYPE = 'application/pdf';

async function readVerifiedPdf(filePath: string, expectedHash: string) {
  const bytes = await fs.readFile(filePath).catch(() => null);
  if (!bytes) return { status: 'missing' as const };
  const hash = createHash('sha256').update(bytes).digest('hex');
  return hash === expectedHash ? { bytes, status: 'matched' as const } : { status: 'mismatch' as const };
}

/**
 * Restores a compressed PDF topic back to its pre-compression original. Checks Assets first, then
 * the saved Downloads path, and asks the user to locate the file if it was moved; never deletes the
 * user's copy in Downloads.
 */
export async function restoreNodePdfOriginal(
  nodeId: string,
  window: BrowserWindow | null = null
): Promise<NativeRestoreNodePdfOriginalResult> {
  const state = await runWithDatabaseConnectionOwner(() => {
    const { dbPath } = openDatabaseConnection();
    const current = currentPdfReference(nodeId);
    const record = readPdfCompressOriginalRecord(dbPath, nodeId);
    return { current, dbPath, record };
  });
  if (!state.current || !state.record) return { status: 'not_found' };
  if (state.current.storage_key === state.record.originalStorageKey) {
    clearPdfCompressOriginalRecord(state.dbPath, nodeId);
    return { status: 'restored' };
  }
  const parsed = parseCanonicalAttachmentStorageKey(state.record.originalStorageKey);
  if (!parsed || parsed.mimeType !== PDF_MIME_TYPE) return { status: 'not_found' };

  if (resolveAttachmentFileForSync(state.record.originalStorageKey).status !== 'ready') {
    let loaded = await readVerifiedPdf(state.record.originalPath, parsed.contentHash);
    if (loaded.status !== 'matched') {
      const options = {
        defaultPath: path.dirname(state.record.originalPath) || app.getPath('downloads'),
        filters: [{ extensions: ['pdf'], name: 'PDF' }],
        properties: ['openFile' as const]
      };
      const picked = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
      if (picked.canceled || !picked.filePaths[0]) return { status: 'cancelled' };
      loaded = await readVerifiedPdf(picked.filePaths[0], parsed.contentHash);
      if (loaded.status === 'mismatch') return { status: 'hash_mismatch' };
      if (loaded.status !== 'matched') return { status: 'missing_file' };
    }
    persistAttachmentFile(resolveAttachmentStoragePath(parsed.contentHash, undefined, PDF_MIME_TYPE), loaded.bytes);
  }

  const swapped = await runWithDatabaseConnectionOwner(() =>
    swapPdfReference(nodeId, state.current!.storage_key, state.record!.originalStorageKey, state.record!.originalName)
  );
  if (!swapped) return { status: 'changed' };
  clearPdfCompressOriginalRecord(state.dbPath, nodeId);
  await deleteUnreferencedAttachment(state.current.storage_key);
  return { status: 'restored' };
}
