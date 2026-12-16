import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import { app, shell } from 'electron';

import { enqueuePdfSearchInvalidationForAttachmentIds } from '../../lib/core/database/searchIndexInvalidations.js';
import { parseCanonicalAttachmentStorageKey } from '../../lib/platform/attachmentResource.js';
import type {
  NativeApplyNodePdfCompressionResult,
  NativeNodePdfCompressionSource,
  NativeRevertNodePdfCompressionResult,
  PdfCompressOriginalFolder
} from '../../lib/platform/nativePdfCompressContract.js';
import { runWithDatabaseConnectionOwner, openDatabaseConnection } from '../database/connection.js';
import { persistAttachmentFile } from '../database/importPipelineAttachments.js';
import { loadNodeResourceReferences, replaceNodePdfResourceReference } from '../database/nodeResources.js';
import { loadNodeSourceDetails } from '../database/nodeSourceDetails.js';
import { enqueuePdfAttachmentIndexing, markPdfAttachmentIndexPending } from '../database/pdfIndexing.js';
import { readPdfIndexState, updatePdfIndexStatus } from '../database/pdfIndexState.js';

import { resolveAttachmentFileForSync, resolveAttachmentStoragePath } from './resourceResolver.js';

const PDF_MIME_TYPE = 'application/pdf';
const ORIGINAL_FOLDER_NAMES: Record<PdfCompressOriginalFolder, string> = {
  en: 'Foliole Original Files',
  zh: 'Foliole 原始文件'
};

function currentPdfReference(nodeId: string) {
  return loadNodeResourceReferences(nodeId).find(
    (reference) => reference.role === 'reference' && reference.storage_key.endsWith('.pdf')
  ) ?? null;
}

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
    return {
      has_indexed_text: readPdfIndexState(attachmentId)?.status === 'ready' ? hasPdfText(attachmentId) : null,
      highlight_count: highlightCount(nodeId),
      name: originalFileName(nodeId, reference.original_name),
      size_bytes: resolved.sizeBytes,
      status: 'ready',
      storage_key: reference.storage_key
    } as const;
  });
}

/** The compressed file keeps every page and page size, so the old page text is still right for it. */
function carryPageText(fromId: string, toId: string) {
  const { driver } = openDatabaseConnection();
  if (readPdfIndexState(fromId)?.status !== 'ready') {
    markPdfAttachmentIndexPending(toId);
    enqueuePdfAttachmentIndexing(toId);
    return;
  }
  driver.transaction(() => {
    driver.execute('DELETE FROM pdf_page_text WHERE attachment_id = ?', [toId]);
    driver.execute(`INSERT INTO pdf_page_text (attachment_id, page, text, page_width, page_height)
      SELECT ?, page, text, page_width, page_height FROM pdf_page_text WHERE attachment_id = ?`, [toId, fromId]);
    enqueuePdfSearchInvalidationForAttachmentIds(driver, [toId]);
  });
  updatePdfIndexStatus({ attachmentId: toId, error: null, indexedAt: new Date().toISOString(), status: 'ready' });
}

function swapPdfReference(nodeId: string, fromKey: string, toKey: string, originalName: string | null) {
  const reference = currentPdfReference(nodeId);
  if (reference?.storage_key !== fromKey) return false;
  replaceNodePdfResourceReference(nodeId, {
    original_name: originalName ?? reference.original_name,
    role: 'reference',
    storage_key: toKey
  });
  carryPageText(fromKey.slice(0, 64), toKey.slice(0, 64));
  return true;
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
    return { name: originalFileName(input.nodeId, reference.original_name), originalName: reference.original_name };
  });
  if (!source) return { status: 'changed' };
  const resolved = resolveAttachmentFileForSync(input.expectedStorageKey);
  if (resolved.status !== 'ready') return { status: 'missing_file' };
  if (!input.bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) return { status: 'invalid' };

  const originalBytes = await fs.readFile(resolved.filePath);
  const hash = createHash('sha256').update(input.bytes).digest('hex');
  const storageKey = `${hash}.pdf`;
  if (storageKey === input.expectedStorageKey) return { status: 'invalid' };

  const originalPath = await saveOriginalCopy(input.originalFolder, source.name, originalBytes);
  persistAttachmentFile(resolveAttachmentStoragePath(hash, undefined, PDF_MIME_TYPE), input.bytes);
  const swapped = await runWithDatabaseConnectionOwner(
    () => swapPdfReference(input.nodeId, input.expectedStorageKey, storageKey, source.originalName)
  );
  if (!swapped) {
    await fs.rm(originalPath, { force: true });
    return { status: 'changed' };
  }
  return {
    compressed_size_bytes: input.bytes.length,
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
  const copyPath = input.originalPath && isInsideOriginalsDirectory(input.originalPath) ? input.originalPath : null;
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
