import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';

import { resolveImportedNodeTitle } from '../../lib/core/import/importedNodeTitle.js';
import { resolveNodeOpeningText } from '../../lib/core/nodes/nodeOpeningPreview.js';
import type { NativeExternalSearchFolder } from '../../lib/platform/nativeStorageContract.js';

import {
  isMissingFileError,
  scanChangedEntries,
  scanFolderEntries,
  throwIfAborted,
  toErrorMessage
} from './externalFolderTraversal.js';

export { scanFolderEntries } from './externalFolderTraversal.js';

export interface ScannedDocumentEntry {
  absolutePath: string;
  extension: 'md' | 'txt';
  fileName: string;
  modifiedAt: string;
  modifiedMs: number;
  relativePath: string;
  sizeBytes: number;
}

export interface ScannedDocument extends ScannedDocumentEntry {
  content: string;
  derived?: ExternalDocumentDerivedFields;
}

export interface ExternalDocumentDerivedFields {
  contentHash: string;
  openingText: string | null;
  title: string;
}

export interface ExternalScanFailure {
  absolutePath: string;
  message: string;
  relativePath: string;
}

export interface ExternalSearchWorkContext {
  progress?: (progress: { completed?: number; message?: string; total?: number; unit?: string }) => void;
  signal?: AbortSignal;
  yieldIfNeeded?: () => Promise<void>;
}

export const EXTERNAL_SCAN_BATCH_DOCUMENT_LIMIT = 50;
export const EXTERNAL_SCAN_BATCH_BYTE_LIMIT = 4 * 1024 * 1024;

/** A path the file system reported as changed, relative to the folder root. */
export interface ExternalFolderChange {
  relativePath: string;
  /** Created, removed or renamed, not only written to. */
  renamed: boolean;
}

/** The stored documents at or under this path are fully accounted for by the scan. */
export interface ExternalFolderScanScope {
  relativePath: string;
}

export interface ExternalFolderScanRequest {
  autoExcludedPaths: string[];
  batchByteLimit?: number;
  batchDocumentLimit?: number;
  /** Looks only at these paths instead of listing the whole folder. */
  changes?: ExternalFolderChange[];
  folder: NativeExternalSearchFolder;
  /** Reads every file again, whatever its size and modification time say. */
  forceRead: boolean;
  known: { absolutePath: string; modifiedMs: number; sizeBytes: number }[];
}

export interface ExternalFolderScanResult {
  /** Every document file found, including the ones that could not be read. */
  entries: { absolutePath: string; relativePath: string }[];
  failures: ExternalScanFailure[];
  /** Set when only reported paths were looked at; nothing outside them may be taken as deleted. */
  scopes?: ExternalFolderScanScope[];
}

export interface ExternalFolderScanProgress {
  completed: number;
  stage: 'read' | 'traverse';
  total?: number;
}

export interface ExternalFolderScanObserver {
  /** The scan found something that differs from what is stored. */
  changed: () => void;
  progress: (progress: ExternalFolderScanProgress) => void;
}

export interface ExternalFolderScanHandlers {
  /** The next batch is read only after this one has been handled. */
  batch: (documents: ScannedDocument[]) => Promise<void>;
  progress: (progress: ExternalFolderScanProgress) => void;
}

export function deriveExternalDocumentFields(relativePath: string, content: string): ExternalDocumentDerivedFields {
  const title = resolveImportedNodeTitle({ content, sourceName: relativePath, titleStrategy: 'heading' });
  return {
    contentHash: createHash('sha256').update(content).digest('hex'),
    openingText: resolveNodeOpeningText(content, title),
    title
  };
}

async function loadScannedDocument(entry: ScannedDocumentEntry): Promise<ScannedDocument> {
  const content = await fs.readFile(entry.absolutePath, 'utf8');
  return { ...entry, content, derived: deriveExternalDocumentFields(entry.relativePath, content) };
}

function selectEntriesToRead(request: ExternalFolderScanRequest, entries: ScannedDocumentEntry[]) {
  if (request.forceRead) return entries;
  const known = new Map(request.known.map((item) => [item.absolutePath, item]));
  return entries.filter((entry) => {
    const existing = known.get(entry.absolutePath);
    return !existing || existing.modifiedMs !== entry.modifiedMs || existing.sizeBytes !== entry.sizeBytes;
  });
}

export async function runExternalFolderScan(
  request: ExternalFolderScanRequest,
  handlers: ExternalFolderScanHandlers,
  signal?: AbortSignal
): Promise<ExternalFolderScanResult> {
  const context: ExternalSearchWorkContext = {
    progress: (event) => handlers.progress({ completed: event.completed ?? 0, stage: 'traverse' }),
    ...(signal ? { signal } : {})
  };
  const traversal = request.changes
    ? await scanChangedEntries(request.folder, request.autoExcludedPaths, request.changes, context)
    : await scanFolderEntries(request.folder, request.autoExcludedPaths, context);
  const { failures } = traversal;
  const pending = selectEntriesToRead(request, traversal.entries);
  const documentLimit = request.batchDocumentLimit ?? EXTERNAL_SCAN_BATCH_DOCUMENT_LIMIT;
  const byteLimit = request.batchByteLimit ?? EXTERNAL_SCAN_BATCH_BYTE_LIMIT;
  let batch: ScannedDocument[] = [];
  let batchBytes = 0;
  const flush = async () => {
    if (batch.length === 0) return;
    const documents = batch;
    batch = [];
    batchBytes = 0;
    await handlers.batch(documents);
    throwIfAborted(signal);
  };
  for (const [index, entry] of pending.entries()) {
    throwIfAborted(signal);
    try {
      batch.push(await loadScannedDocument(entry));
      batchBytes += entry.sizeBytes;
    } catch (error) {
      if (!isMissingFileError(error)) {
        failures.push({ absolutePath: entry.absolutePath, message: toErrorMessage(error), relativePath: entry.relativePath });
      }
    }
    handlers.progress({ completed: index + 1, stage: 'read', total: pending.length });
    if (batch.length >= documentLimit || batchBytes >= byteLimit) await flush();
  }
  await flush();
  const listed = [...traversal.entries, ...failures];
  return {
    entries: [...new Map(listed.map((item) => [item.absolutePath, {
      absolutePath: item.absolutePath, relativePath: item.relativePath
    }])).values()],
    failures,
    ...('scopes' in traversal ? { scopes: traversal.scopes as ExternalFolderScanScope[] } : {})
  };
}
