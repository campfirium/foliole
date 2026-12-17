import { constants as fsConstants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { dialog, type BrowserWindow } from 'electron';

import type { NativeExportNodePdfResult } from '../../lib/platform/nativeUtilityContract.js';
import { listNodeAttachments } from '../database/attachments.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadNodeSourceDetails } from '../database/nodeSourceDetails.js';

import { readAttachmentLibraryPathSnapshot } from './attachmentLibraryPathSnapshot.js';
import { resolveAttachmentFile } from './resourceResolver.js';

function suggestedPdfName(originalName: string | null) {
  const name = path.win32.basename(originalName?.trim() ?? '').trim();
  if (!name || name === '.' || name === '..') return 'Document.pdf';
  const safeName = name.replace(/[<>:"/\\|?*]/g, '_');
  return safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;
}

async function savePdfFile(destination: string, sourcePath: string) {
  const directory = await fs.mkdtemp(path.join(path.dirname(destination), '.foliole-pdf-export-'));
  const temporaryPath = path.join(directory, 'document.pdf');
  try {
    await fs.copyFile(sourcePath, temporaryPath, fsConstants.COPYFILE_EXCL);
    await fs.rename(temporaryPath, destination);
  } finally {
    await fs.rm(directory, { force: true, recursive: true }).catch(() => {});
  }
}

export async function exportNodePdf(
  nodeId: string,
  window: BrowserWindow | null
): Promise<NativeExportNodePdfResult> {
  const source = await runWithDatabaseConnectionOwner(() => {
    const link = listNodeAttachments(nodeId).find(
      (entry) => entry.role === 'reference' && entry.attachment.mimeType === 'application/pdf'
    );
    const library = readAttachmentLibraryPathSnapshot();
    if (!link || !library) return null;
    return {
      assetsDir: library.assetsDir,
      storageKey: `${link.attachmentId}.pdf`,
      name: loadNodeSourceDetails(nodeId)?.importSource?.source_name ?? link.attachment.originalName
    };
  });
  if (!source) return { path: null, status: 'not_found' };

  const resolved = await resolveAttachmentFile(source.storageKey, source.assetsDir);
  if (resolved.status !== 'ready') return { path: null, status: resolved.status };

  const options = {
    buttonLabel: 'Save PDF',
    defaultPath: suggestedPdfName(source.name),
    filters: [{ extensions: ['pdf'], name: 'PDF files' }],
    title: 'Export PDF'
  };
  const selection = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
  if (selection.canceled || !selection.filePath) return { path: null, status: 'cancelled' };
  if (path.resolve(selection.filePath) === path.resolve(resolved.filePath)) {
    return { path: null, status: 'save_failed' };
  }

  try {
    await savePdfFile(selection.filePath, resolved.filePath);
    return { path: selection.filePath, status: 'saved' };
  } catch {
    return { path: null, status: 'save_failed' };
  }
}
