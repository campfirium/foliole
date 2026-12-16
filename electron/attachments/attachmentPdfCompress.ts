import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import { app, shell } from 'electron';

import { parseCanonicalAttachmentStorageKey } from '../../lib/platform/attachmentResource.js';
import type {
  NativeApplyNodePdfCompressionResult,
  NativeNodePdfCompressionSource,
  NativeRevertNodePdfCompressionResult,
  PdfCompressOriginalFolder
} from '../../lib/platform/nativePdfCompressContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { persistAttachmentFile } from '../database/importPipelineAttachments.js';
import { loadNodeSourceDetails } from '../database/nodeSourceDetails.js';
import { readPdfIndexState } from '../database/pdfIndexState.js';

import { currentPdfReference, deleteUnreferencedAttachment, swapPdfReference } from './attachmentPdfSwap.js';
import {
  clearPdfCompressOriginalRecord,
  readPdfCompressOriginalRecord,
  recordPdfCompressOriginalIfAbsent
} from './pdfCompressOriginalStore.js';
import { resolveAttachmentFileForSync, resolveAttachmentStoragePath } from './resourceResolver.js';

const PDF_MIME_TYPE = 'application/pdf';
const ORIGINAL_FOLDER_NAMES: Record<PdfCompressOriginalFolder, string> = {
  en: 'Foliole Original Files',
  zh: 'Foliole 原始文件'
};

function originalFileName(nodeId: string, fallback: string | null) {
  const source = loadNodeSourceDetails(nodeId)?.importSource?.source_name ?? fallback ?? '';
  const base = path.win32.basename(source.trim()).replace(/[<>:"/\\|?*]/g, '_')
    .replace(/./gu, (char) => (char.charCodeAt(0) < 0x20 ? '_' : char)).trim();
  const name = !base || base === '.' || base === '..' ? 'Document' : base;
  return name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`;
}

function originalsDirectory(folder: PdfCompressOriginalFolder) {
  return path.join(app.getPath('downloads'), ORIGINAL_FOLDER_NAMES[folder]);
}

function isInsideOriginalsDirectory(filePath: string) {
  const resolved = path.resolve(filePath);
  return Object.keys(ORIGINAL_FOLDER_NAMES).some((folder) => {
    const directory = originalsDirectory(folder as PdfCompressOriginalFolder);
    return path.dirname(resolved) === directory;
  });
}

const UNDO_COPY_LIFETIME_MS = 60_000;

/** Recompressing an already compressed topic keeps its undo copy here instead of in Downloads. */
function undoCopyDirectory() {
  return path.join(app.getPath('userData'), 'pdf-compress-undo');
}

function isInsideUndoCopyDirectory(filePath: string) {
  return path.dirname(path.resolve(filePath)) === undoCopyDirectory();
}

/**
 * The file being replaced is itself a compressed copy: Downloads already holds the true original,
 * so this copy only backs the short undo window and is removed after it.
 */
async function saveUndoCopy(storageKey: string, bytes: Buffer) {
  const directory = undoCopyDirectory();
  await fs.mkdir(directory, { recursive: true });
  const entries = await fs.readdir(directory).catch(() => [] as string[]);
  await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry);
    const stat = await fs.stat(entryPath).catch(() => null);
    if (stat && Date.now() - stat.mtimeMs > UNDO_COPY_LIFETIME_MS) await fs.rm(entryPath, { force: true }).catch(() => {});
  }));
  const copyPath = path.join(directory, storageKey);
  await fs.writeFile(copyPath, bytes);
  setTimeout(() => { void fs.rm(copyPath, { force: true }).catch(() => {}); }, UNDO_COPY_LIFETIME_MS).unref?.();
  return copyPath;
}

/** Saves under the original name; a taken name gets " (2)", " (3)" and so on. */
async function saveOriginalCopy(folder: PdfCompressOriginalFolder, fileName: string, bytes: Buffer) {
  const directory = originalsDirectory(folder);
  await fs.mkdir(directory, { recursive: true });
  const extension = path.extname(fileName);
  const stem = fileName.slice(0, fileName.length - extension.length);
  for (let index = 1; index < 1000; index += 1) {
    const candidate = path.join(directory, index === 1 ? fileName : `${stem} (${index})${extension}`);
    try {
      await fs.writeFile(candidate, bytes, { flag: 'wx' });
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
      alreadyCompressed: Boolean(record && record.originalStorageKey !== input.expectedStorageKey),
      name: originalFileName(input.nodeId, reference.original_name),
      originalName: reference.original_name
    };
  });
  if (!source) return { status: 'changed' };
  const resolved = resolveAttachmentFileForSync(input.expectedStorageKey);
  if (resolved.status !== 'ready') return { status: 'missing_file' };
  if (!input.bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) return { status: 'invalid' };

  const originalBytes = await fs.readFile(resolved.filePath);
  const hash = createHash('sha256').update(input.bytes).digest('hex');
  const storageKey = `${hash}.pdf`;
  if (storageKey === input.expectedStorageKey) return { status: 'invalid' };

  const originalPath = source.alreadyCompressed
    ? await saveUndoCopy(input.expectedStorageKey, originalBytes)
    : await saveOriginalCopy(input.originalFolder, source.name, originalBytes);
  persistAttachmentFile(resolveAttachmentStoragePath(hash, undefined, PDF_MIME_TYPE), input.bytes);
  const swapped = await runWithDatabaseConnectionOwner(
    () => swapPdfReference(input.nodeId, input.expectedStorageKey, storageKey, source.originalName)
  );
  if (!swapped) {
    await fs.rm(originalPath, { force: true });
    return { status: 'changed' };
  }
  if (!source.alreadyCompressed) await runWithDatabaseConnectionOwner(() => {
    recordPdfCompressOriginalIfAbsent(openDatabaseConnection().dbPath, input.nodeId, {
      originalName: source.name,
      originalPath,
      originalStorageKey: input.expectedStorageKey
    });
  });
  await deleteUnreferencedAttachment(input.expectedStorageKey);
  return {
    compressed_size_bytes: input.bytes.length,
    original_copy_saved: !source.alreadyCompressed,
    original_path: originalPath,
    original_size_bytes: originalBytes.length,
    previous_storage_key: input.expectedStorageKey,
    status: 'applied',
    storage_key: storageKey
  };
}

/** Undo puts the original back; the copy in Downloads goes too, since the topic holds the original again. */
export async function revertNodePdfCompression(input: {
  compressedStorageKey: string;
  nodeId: string;
  originalPath: string | null;
  originalStorageKey: string;
}): Promise<NativeRevertNodePdfCompressionResult> {
  const original = parseCanonicalAttachmentStorageKey(input.originalStorageKey);
  if (!original || original.mimeType !== PDF_MIME_TYPE) return { status: 'invalid' };
  const copyPath = input.originalPath && (isInsideOriginalsDirectory(input.originalPath) || isInsideUndoCopyDirectory(input.originalPath))
    ? input.originalPath
    : null;
  if (resolveAttachmentFileForSync(input.originalStorageKey).status !== 'ready') {
    if (!copyPath) return { status: 'missing_file' };
    const bytes = await fs.readFile(copyPath).catch(() => null);
    if (!bytes || createHash('sha256').update(bytes).digest('hex') !== original.contentHash) return { status: 'missing_file' };
    persistAttachmentFile(resolveAttachmentStoragePath(original.contentHash, undefined, PDF_MIME_TYPE), bytes);
  }
  const swapped = await runWithDatabaseConnectionOwner(
    () => swapPdfReference(input.nodeId, input.compressedStorageKey, input.originalStorageKey, null)
  );
  if (!swapped) return { status: 'changed' };
  await runWithDatabaseConnectionOwner(() => {
    const { dbPath } = openDatabaseConnection();
    const record = readPdfCompressOriginalRecord(dbPath, input.nodeId);
    if (record?.originalStorageKey === input.originalStorageKey) {
      clearPdfCompressOriginalRecord(dbPath, input.nodeId);
    }
  });
  await deleteUnreferencedAttachment(input.compressedStorageKey);
  if (copyPath) {
    const bytes = await fs.readFile(copyPath).catch(() => null);
    if (bytes && createHash('sha256').update(bytes).digest('hex') === original.contentHash) {
      await fs.rm(copyPath, { force: true }).catch(() => {});
    }
  }
  return { status: 'reverted' };
}

export function revealPdfCompressionOriginal(filePath: string) {
  if (!isInsideOriginalsDirectory(filePath)) return { status: 'invalid' as const };
  shell.showItemInFolder(path.resolve(filePath));
  return { status: 'revealed' as const };
}
