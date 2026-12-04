import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

import { resolveImportedNodeTitle } from '../../lib/core/import/importedNodeTitle.js';
import { resolveNodeOpeningText } from '../../lib/core/nodes/nodeOpeningPreview.js';
import type { NativeExternalSearchFolder } from '../../lib/platform/nativeStorageContract.js';

import {
  createExternalSearchScanRuntime,
  shouldSkipExternalSearchDirectory,
  yieldExternalSearchScanWork,
  type ExternalSearchScanRuntime
} from './externalSearchPathExclusions.js';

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

export interface ExternalFolderScanRequest {
  autoExcludedPaths: string[];
  batchByteLimit?: number;
  batchDocumentLimit?: number;
  folder: NativeExternalSearchFolder;
  /** Reads every file again, whatever its size and modification time say. */
  forceRead: boolean;
  known: { absolutePath: string; modifiedMs: number; sizeBytes: number }[];
}

export interface ExternalFolderScanResult {
  /** Every document file found, including the ones that could not be read. */
  entries: { absolutePath: string; relativePath: string }[];
  failures: ExternalScanFailure[];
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

const DEFAULT_EXCLUDED_NAMES = new Set(['.git', '.obsidian', '.trash', 'node_modules']);

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('AbortError', 'AbortError');
  }
}

const isMissingFileError = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT';
const toErrorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

interface TraversalState {
  context: ExternalSearchWorkContext | undefined;
  failures: ExternalScanFailure[];
  folder: NativeExternalSearchFolder;
  items: ScannedDocumentEntry[];
  rootPath: string;
  runtime: ExternalSearchScanRuntime;
}

async function readEntry(state: TraversalState, absolutePath: string, fileName: string) {
  const extension = path.extname(fileName).toLowerCase();
  if (extension !== '.md' && extension !== '.txt') return;
  const relativePath = path.relative(state.rootPath, absolutePath).replace(/\\/g, '/');
  try {
    const stat = await fs.stat(absolutePath);
    state.items.push({
      absolutePath,
      extension: extension === '.md' ? 'md' : 'txt',
      fileName,
      modifiedAt: new Date(stat.mtimeMs).toISOString(),
      modifiedMs: Math.round(stat.mtimeMs),
      relativePath,
      sizeBytes: stat.size
    });
  } catch (error) {
    // A file removed while the folder is being listed is simply not there any more.
    if (!isMissingFileError(error)) state.failures.push({ absolutePath, message: toErrorMessage(error), relativePath });
    return;
  }
  state.context?.progress?.({ completed: state.items.length, message: 'scanned external documents', unit: 'document' });
  await (state.context?.yieldIfNeeded?.() ?? yieldExternalSearchScanWork(state.runtime));
}

// A directory that cannot be listed fails the whole scan, so nothing under it is mistaken for deleted.
async function traverseDirectory(state: TraversalState, currentPath: string) {
  throwIfAborted(state.context?.signal);
  if (shouldSkipExternalSearchDirectory({
    autoExcludedPaths: state.runtime.autoExcludedPaths,
    currentPath,
    defaultExcludedNames: DEFAULT_EXCLUDED_NAMES,
    folder: state.folder,
    relativeDirectoryPath: path.relative(state.rootPath, currentPath)
  })) return;
  const entries = await fs.readdir(currentPath, { withFileTypes: true });
  for (const entry of entries) {
    throwIfAborted(state.context?.signal);
    const absolutePath = path.join(currentPath, entry.name);
    if (entry.isDirectory()) {
      await traverseDirectory(state, absolutePath);
      await (state.context?.yieldIfNeeded?.() ?? yieldExternalSearchScanWork(state.runtime));
    } else if (entry.isFile()) {
      await readEntry(state, absolutePath, entry.name);
    }
  }
}

export async function scanFolderEntries(
  folder: NativeExternalSearchFolder,
  autoExcludedPaths: string[] = [],
  context?: ExternalSearchWorkContext
) {
  const state: TraversalState = {
    context,
    failures: [],
    folder,
    items: [],
    rootPath: folder.folder_path,
    runtime: createExternalSearchScanRuntime(autoExcludedPaths)
  };
  await traverseDirectory(state, folder.folder_path);
  return { entries: state.items, failures: state.failures };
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
  const traversal = await scanFolderEntries(request.folder, request.autoExcludedPaths, {
    progress: (event) => handlers.progress({ completed: event.completed ?? 0, stage: 'traverse' }),
    ...(signal ? { signal } : {})
  });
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
    failures
  };
}
