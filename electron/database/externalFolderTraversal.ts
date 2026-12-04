import { promises as fs, type Dirent } from 'node:fs';
import path from 'node:path';

import type { NativeExternalSearchFolder } from '../../lib/platform/nativeStorageContract.js';

import type {
  ExternalFolderChange,
  ExternalFolderScanScope,
  ExternalScanFailure,
  ExternalSearchWorkContext,
  ScannedDocumentEntry
} from './externalFolderScan.js';
import {
  createExternalSearchScanRuntime,
  shouldSkipExternalSearchDirectory,
  yieldExternalSearchScanWork,
  type ExternalSearchScanRuntime
} from './externalSearchPathExclusions.js';

export const DEFAULT_EXCLUDED_NAMES = new Set(['.git', '.obsidian', '.trash', 'node_modules']);

export function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('AbortError', 'AbortError');
  }
}

export const isMissingFileError = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT';
export const toErrorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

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

function isSkippedDirectory(state: TraversalState, currentPath: string) {
  return shouldSkipExternalSearchDirectory({
    autoExcludedPaths: state.runtime.autoExcludedPaths,
    currentPath,
    defaultExcludedNames: DEFAULT_EXCLUDED_NAMES,
    folder: state.folder,
    relativeDirectoryPath: path.relative(state.rootPath, currentPath)
  });
}

// A directory that cannot be listed fails the whole scan, so nothing under it is mistaken for deleted.
async function traverseDirectory(state: TraversalState, currentPath: string) {
  throwIfAborted(state.context?.signal);
  if (isSkippedDirectory(state, currentPath)) return;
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

function createTraversal(
  folder: NativeExternalSearchFolder,
  autoExcludedPaths: string[],
  context: ExternalSearchWorkContext | undefined
): TraversalState {
  return {
    context,
    failures: [],
    folder,
    items: [],
    rootPath: folder.folder_path,
    runtime: createExternalSearchScanRuntime(autoExcludedPaths)
  };
}

export async function scanFolderEntries(
  folder: NativeExternalSearchFolder,
  autoExcludedPaths: string[] = [],
  context?: ExternalSearchWorkContext
) {
  const state = createTraversal(folder, autoExcludedPaths, context);
  await traverseDirectory(state, folder.folder_path);
  return { entries: state.items, failures: state.failures };
}

type Listings = Map<string, Dirent[] | null>;

async function listCached(listings: Listings, directory: string) {
  let entries = listings.get(directory);
  if (entries === undefined) {
    entries = await fs.readdir(directory, { withFileTypes: true }).catch((error) => {
      if (isMissingFileError(error)) return null;
      throw error;
    });
    listings.set(directory, entries);
  }
  return entries;
}

// Names are matched against directory listings, not opened directly: on a case-insensitive disk the old
// spelling of a renamed file still opens.
async function visitChange(
  state: TraversalState,
  listings: Listings,
  change: ExternalFolderChange
): Promise<ExternalFolderScanScope | null> {
  const segments = change.relativePath.split('/').filter(Boolean);
  let current = state.rootPath;
  for (const [index, segment] of segments.entries()) {
    if (isSkippedDirectory(state, current)) return null;
    const scope = { relativePath: segments.slice(0, index + 1).join('/') };
    const entry = (await listCached(listings, current))?.find((item) => item.name === segment);
    current = path.join(current, segment);
    const isLast = index === segments.length - 1;
    if (!entry || (!entry.isDirectory() && !(isLast && entry.isFile()))) return scope;
    if (!isLast) continue;
    if (entry.isFile()) {
      await readEntry(state, current, segment);
      return scope;
    }
    // A directory that was only written to reports its changed children by themselves.
    if (!change.renamed || isSkippedDirectory(state, current)) return null;
    await traverseDirectory(state, current);
    return scope;
  }
  return null;
}

/** Looks only at the reported paths. Each returned scope was fully listed, including what is gone from it. */
export async function scanChangedEntries(
  folder: NativeExternalSearchFolder,
  autoExcludedPaths: string[],
  changes: ExternalFolderChange[],
  context?: ExternalSearchWorkContext
) {
  const state = createTraversal(folder, autoExcludedPaths, context);
  const listings: Listings = new Map();
  const scopes: ExternalFolderScanScope[] = [];
  for (const change of changes) {
    throwIfAborted(context?.signal);
    const scope = await visitChange(state, listings, change);
    if (scope) scopes.push(scope);
  }
  // A folder that went away while being checked, such as an unplugged disk, must not read as emptied.
  await fs.readdir(state.rootPath);
  const entries = [...new Map(state.items.map((item) => [item.relativePath, item])).values()];
  return { entries, failures: state.failures, scopes };
}
