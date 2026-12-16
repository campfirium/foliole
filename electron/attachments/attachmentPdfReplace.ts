import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import { app, dialog, type BrowserWindow } from 'electron';

import type { NativeReplaceNodePdfResult, PdfCompressOriginalFolder } from '../../lib/platform/nativePdfCompressContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { persistAttachmentFile } from '../database/importPipelineAttachments.js';

import { originalFileName, originalsDirectory, saveOriginalCopy } from './attachmentPdfCompress.js';
import { currentPdfReference, deleteUnreferencedAttachment, swapPdfReference } from './attachmentPdfSwap.js';
import { clearPdfCompressOriginalRecord, readPdfCompressOriginalRecord } from './pdfCompressOriginalStore.js';
import { resolveAttachmentFileForSync, resolveAttachmentStoragePath } from './resourceResolver.js';

const PDF_MIME_TYPE = 'application/pdf';

async function pickerStartFolder(recordPath: string | null, folder: PdfCompressOriginalFolder) {
  const candidates = [recordPath ? path.dirname(recordPath) : null, originalsDirectory(folder)];
  for (const candidate of candidates) {
    if (candidate && (await fs.stat(candidate).catch(() => null))?.isDirectory()) return candidate;
  }
  return app.getPath('downloads');
}

/**
 * Replaces a PDF topic's file with one the user picks, such as the original saved in Downloads after
 * compressing. Highlights keep their page positions. A file never saved to Downloads is copied there
 * first, so replacing never loses the only copy.
 */
export async function replaceNodePdf(
  nodeId: string,
  originalFolder: PdfCompressOriginalFolder,
  window: BrowserWindow | null = null
): Promise<NativeReplaceNodePdfResult> {
  const state = await runWithDatabaseConnectionOwner(() => ({
    current: currentPdfReference(nodeId),
    record: readPdfCompressOriginalRecord(openDatabaseConnection().dbPath, nodeId)
  }));
  if (!state.current) return { status: 'not_found' };
  const options = {
    defaultPath: await pickerStartFolder(state.record?.originalPath ?? null, originalFolder),
    filters: [{ extensions: ['pdf'], name: 'PDF' }],
    properties: ['openFile' as const]
  };
  const picked = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
  if (picked.canceled || !picked.filePaths[0]) return { status: 'cancelled' };
  const bytes = await fs.readFile(picked.filePaths[0]).catch(() => null);
  if (!bytes || !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) return { status: 'invalid' };

  const hash = createHash('sha256').update(bytes).digest('hex');
  const storageKey = `${hash}.pdf`;
  const fromKey = state.current.storage_key;
  if (storageKey !== fromKey) {
    const resolved = resolveAttachmentFileForSync(fromKey);
    if (!state.record && resolved.status === 'ready') {
      const name = await runWithDatabaseConnectionOwner(() => originalFileName(nodeId, state.current!.original_name));
      await saveOriginalCopy(originalFolder, name, await fs.readFile(resolved.filePath));
    }
    persistAttachmentFile(resolveAttachmentStoragePath(hash, undefined, PDF_MIME_TYPE), bytes);
    const swapped = await runWithDatabaseConnectionOwner(
      () => swapPdfReference(nodeId, fromKey, storageKey, path.basename(picked.filePaths[0]!), 'reindex')
    );
    if (!swapped) return { status: 'changed' };
    await deleteUnreferencedAttachment(fromKey);
  }
  await runWithDatabaseConnectionOwner(() => clearPdfCompressOriginalRecord(openDatabaseConnection().dbPath, nodeId));
  return { status: 'replaced' };
}
