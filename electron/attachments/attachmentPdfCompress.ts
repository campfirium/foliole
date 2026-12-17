import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { app, shell } from 'electron';

import type {
  NativeApplyNodePdfCompressionResult,
  NativeNodePdfCompressionSource,
  PdfCompressOriginalFolder
} from '../../lib/platform/nativePdfCompressContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { persistAttachmentFile } from '../database/importPipelineAttachments.js';
import { loadNodeSourceDetails } from '../database/nodeSourceDetails.js';
import { readPdfIndexState } from '../database/pdfIndexState.js';

import { currentPdfReference, deleteUnreferencedAttachment, swapPdfReference } from './attachmentPdfSwap.js';
import {
  readPdfCompressOriginalRecord,
  recordPdfCompressOriginalIfAbsent
} from './pdfCompressOriginalStore.js';
import { resolveAttachmentFileForSync, resolveAttachmentStoragePath } from './resourceResolver.js';

const PDF_MIME_TYPE = 'application/pdf';
const ORIGINAL_FOLDER_NAMES: Record<PdfCompressOriginalFolder, string> = {
  en: 'Foliole Original Files',
  zh: 'Foliole 原始文件'
};

export function originalFileName(nodeId: string, fallback: string | null) {
  const source = loadNodeSourceDetails(nodeId)?.importSource?.source_name ?? fallback ?? '';
  const base = path.win32.basename(source.trim()).replace(/[<>:"/\\|?*]/g, '_')
    .replace(/./gu, (char) => (char.charCodeAt(0) < 0x20 ? '_' : char)).trim();
  const name = !base || base === '.' || base === '..' ? 'Document' : base;
  return name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`;
}

export function originalsDirectory(folder: PdfCompressOriginalFolder) {
  return path.join(app.getPath('downloads'), ORIGINAL_FOLDER_NAMES[folder]);
}

/** Shows a saved original in Finder; any other path is refused so the renderer cannot reveal arbitrary files. */
export function revealPdfOriginalCopy(filePath: string) {
  const resolved = path.resolve(filePath);
  const inside = (['en', 'zh'] as const).some((folder) => path.dirname(resolved) === originalsDirectory(folder));
  if (!inside) return { status: 'invalid' as const };
  shell.showItemInFolder(resolved);
  return { status: 'revealed' as const };
}

/** Saves under the original name; a taken name gets " (2)", " (3)" and so on. */
export async function saveOriginalCopy(folder: PdfCompressOriginalFolder, fileName: string, sourcePath: string) {
  const directory = originalsDirectory(folder);
  await fs.mkdir(directory, { recursive: true });
  const extension = path.extname(fileName);
  const stem = fileName.slice(0, fileName.length - extension.length);
  for (let index = 1; index < 1000; index += 1) {
    const candidate = path.join(directory, index === 1 ? fileName : `${stem} (${index})${extension}`);
    try {
      await fs.copyFile(sourcePath, candidate, fsConstants.COPYFILE_EXCL);
      return candidate;
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'EEXIST') throw error;
    }
  }
  throw new Error('pdf_compress_original_name_exhausted');
}

function highlightCount(nodeId: string) {
  return openDatabaseConnection().driver.queryOne<{ count: number }>(
    'SELECT COUNT(*) AS count FROM nodes WHERE parent_id = ? AND anchor_link IS NOT NULL AND deleted_at IS NULL',
    [nodeId]
  )?.count ?? 0;
}

function hasPdfText(attachmentId: string) {
  return Boolean(openDatabaseConnection().driver.queryOne(
    "SELECT 1 FROM pdf_page_text WHERE attachment_id = ? AND trim(text) <> '' LIMIT 1", [attachmentId]
  ));
}

export async function loadNodePdfCompressionSource(nodeId: string): Promise<NativeNodePdfCompressionSource> {
  return runWithDatabaseConnectionOwner(() => {
    const reference = currentPdfReference(nodeId);
    if (!reference) return { status: 'not_found' } as const;
    const resolved = resolveAttachmentFileForSync(reference.storage_key);
    if (resolved.status !== 'ready') return { status: 'missing_file' } as const;
    const attachmentId = reference.storage_key.slice(0, 64);
    const { dbPath } = openDatabaseConnection();
    const record = readPdfCompressOriginalRecord(dbPath, nodeId);
    const hasOriginalBackup = Boolean(record && record.originalStorageKey !== reference.storage_key);
    return {
      has_indexed_text: readPdfIndexState(attachmentId)?.status === 'ready' ? hasPdfText(attachmentId) : null,
      has_original_backup: hasOriginalBackup,
      highlight_count: highlightCount(nodeId),
      name: originalFileName(nodeId, reference.original_name),
      size_bytes: resolved.sizeBytes,
      status: 'ready',
      storage_key: reference.storage_key
    } as const;
  });
}

export async function applyNodePdfCompression(input: {
  bytes: Buffer;
  expectedStorageKey: string;
  nodeId: string;
  originalFolder: PdfCompressOriginalFolder;
}): Promise<NativeApplyNodePdfCompressionResult> {
  const source = await runWithDatabaseConnectionOwner(() => {
    const reference = currentPdfReference(input.nodeId);
    if (reference?.storage_key !== input.expectedStorageKey) return null;
    const record = readPdfCompressOriginalRecord(openDatabaseConnection().dbPath, input.nodeId);
    return {
      earlierOriginalPath: record && record.originalStorageKey !== input.expectedStorageKey ? record.originalPath : null,
      name: originalFileName(input.nodeId, reference.original_name),
      originalName: reference.original_name
    };
  });
  if (!source) return { status: 'changed' };
  const resolved = resolveAttachmentFileForSync(input.expectedStorageKey);
  if (resolved.status !== 'ready') return { status: 'missing_file' };
  if (!input.bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) return { status: 'invalid' };

  const hash = createHash('sha256').update(input.bytes).digest('hex');
  const storageKey = `${hash}.pdf`;
  if (storageKey === input.expectedStorageKey) return { status: 'invalid' };

  // A compressed topic (now dropping its images) replaces a compressed copy: Downloads already holds the true original.
  const savedPath = source.earlierOriginalPath
    ? null
    : await saveOriginalCopy(input.originalFolder, source.name, resolved.filePath);
  persistAttachmentFile(resolveAttachmentStoragePath(hash, undefined, PDF_MIME_TYPE), input.bytes);
  const swapped = await runWithDatabaseConnectionOwner(
    () => swapPdfReference(input.nodeId, input.expectedStorageKey, storageKey, source.originalName)
  );
  if (!swapped) {
    if (savedPath) await fs.rm(savedPath, { force: true });
    return { status: 'changed' };
  }
  if (savedPath) await runWithDatabaseConnectionOwner(() => {
    recordPdfCompressOriginalIfAbsent(openDatabaseConnection().dbPath, input.nodeId, {
      originalName: source.name,
      originalPath: savedPath,
      originalStorageKey: input.expectedStorageKey
    });
  });
  await deleteUnreferencedAttachment(input.expectedStorageKey);
  return { original_path: savedPath ?? source.earlierOriginalPath!, status: 'applied', storage_key: storageKey };
}
