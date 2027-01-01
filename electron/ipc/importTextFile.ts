import path from 'node:path';

import { dialog, type BrowserWindow, type OpenDialogOptions } from 'electron';

import type { PersistedImportRecord } from '../../lib/core/import/contract.js';
import { EPUB_SPLIT_DEPTHS } from '../../lib/core/import/epub/epubSplitDepth.js';
import type {
  NativeImportedTextFile,
  NativeKindleClippingsFile,
  NativeTextImportArgs,
  NativeTextImportResult,
  NativeUnsupportedImportFile
} from '../../lib/platform/nativeContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadExternalSearchMirrorImportSource } from '../database/externalSearchMirrorRead.js';
import { recordPreparedImportFailure, runPreparedImport } from '../database/importPipeline.js';
import { logMainProcessOperationFailure } from '../diagnostics/mainProcessDiagnostics.js';
import { isKindleClippingsFile } from '../import/highlightImportSource.js';
import { buildImportNodeMutationPatch, withTextImportNodeMutationPatch } from '../import/importNodeMutationPatch.js';
import { notifyManagedInboxUpdated } from '../import/managedInboxEvents.js';
import { persistSecurityScopedBookmark, shouldRequestSecurityScopedBookmarks } from '../securityScopedBookmarks.js';

import { loadEpubPreview, runEpubImport } from './epubImport.js';
import {
  assertAuthorizedImportFilePath,
  authorizeSelectedImportFilePaths
} from './importPathAuthorization.js';
import { suggestImagePackage, withBatchSkippedImages } from './importSkippedImages.js';
import {
  buildPreparedImportRecord,
  canImportFileKind,
  importTargetParentNodeProps,
  loadPreparedImportRecord,
  resolveImportHighlightPolicy,
  resolveImportNodeTitleStrategy,
  resolveSingleFileImportSource
} from './importSourcePipeline.js';
import { isZipImportPath, runZipImport } from './zipImport.js';

export function toNativeTextImportResult(record: PersistedImportRecord): NativeTextImportResult {
  return {
    ...(record.skippedImages?.length ? { skipped_images: [
      { source_name: record.sourceName, suggest_package: false, images: record.skippedImages }
    ] } : {}),
    content_fingerprint: record.contentFingerprint,
    degraded_reason: record.degradedReason,
    duplicate_semantic: record.duplicateSemantic,
    failure_reason: record.failureReason,
    import_id: record.importId,
    imported_at: record.importedAt,
    node_id: record.nodeId,
    provider: record.provider,
    result_status: record.resultStatus,
    source_fingerprint: record.sourceFingerprint,
    source_kind: record.sourceKind,
    source_locator: record.sourceLocator,
    source_name: record.sourceName
  };
}

const SOURCE_FILE_FILTER = { name: 'Markdown / HTML / Text / EPUB / PDF',
  extensions: ['md', 'markdown', 'html', 'htm', 'txt', 'epub', 'pdf'] };
const IMPORT_FILE_FILTER = { name: 'Markdown / HTML / Text / EPUB / PDF / ZIP',
  extensions: [...SOURCE_FILE_FILTER.extensions, 'zip'] };

const ALL_FILES_FILTER = { name: 'All Files', extensions: ['*'] };

/**
 * Lets the user pick any file, so an unsupported one is answered with the supported formats. macOS would otherwise
 * grey it out without a reason; other systems list the supported files first.
 */
function anyFileFilters() {
  return process.platform === 'darwin' ? [] : [IMPORT_FILE_FILTER, ALL_FILES_FILTER];
}

function getImportFileDialogOptions(filters: (typeof SOURCE_FILE_FILTER)[]) {
  return {
    filters,
    properties: ['openFile', 'multiSelections'],
    ...(shouldRequestSecurityScopedBookmarks() ? { securityScopedBookmarks: true } : {})
  } satisfies OpenDialogOptions;
}

async function selectImportFilePaths(window?: BrowserWindow | null, filters = [IMPORT_FILE_FILTER]) {
  const selection = window
    ? await dialog.showOpenDialog(window, getImportFileDialogOptions(filters))
    : await dialog.showOpenDialog(getImportFileDialogOptions(filters));

  if (selection.canceled || selection.filePaths.length === 0) {
    return null;
  }
  selection.filePaths.forEach((filePath, index) => persistSecurityScopedBookmark(filePath, selection.bookmarks?.[index]));
  await authorizeSelectedImportFilePaths(selection.filePaths);
  return selection.filePaths;
}

export async function selectImportFilePath(window?: BrowserWindow | null) {
  const filePaths = await selectImportFilePaths(window, [SOURCE_FILE_FILTER]);
  return filePaths?.[0] ?? null;
}

export async function runImportForFilePath(filePath: string, args?: NativeTextImportArgs) {
  const source = resolveSingleFileImportSource(filePath);
  const importedAt = new Date().toISOString();
  const highlightPolicy = resolveImportHighlightPolicy(args);
  const titleStrategy = resolveImportNodeTitleStrategy(args);

  try {
    if (source.kind === 'epub') {
      return toNativeTextImportResult(
        await runEpubImport(source, importedAt, {
          ...(args?.epub_split_depth !== undefined && EPUB_SPLIT_DEPTHS.includes(args.epub_split_depth)
            ? { splitDepth: args.epub_split_depth } : {}),
          ...(args?.sequential_reading_mode === 'free' || args?.sequential_reading_mode === 'sequential'
            ? { sequentialReadingMode: args.sequential_reading_mode }
            : {})
        })
      );
    }
    const prepared = await loadPreparedImportRecord(source, {
      highlightPolicy,
      importedAt,
      sourceTrackingMode: 'untracked',
      ...importTargetParentNodeProps(args),
      titleStrategy
    });
    return toNativeTextImportResult(await runWithDatabaseConnectionOwner(() => runPreparedImport(prepared)));
  } catch (error) {
    const failureReason = error instanceof Error ? error.message : 'Unknown import failure';
    logMainProcessOperationFailure('import_file', { source_kind: source.kind }, error, 'Import failed');
    return toNativeTextImportResult(
      await runWithDatabaseConnectionOwner(() => recordPreparedImportFailure(
        buildPreparedImportRecord(source, {
          content: '',
          highlightPolicy,
          importedAt,
          sourceTrackingMode: 'untracked',
          ...importTargetParentNodeProps(args),
          titleStrategy
        }),
        failureReason
      ))
    );
  }
}

/** A package yields one result per Markdown file, or a single failure for the whole package. */
async function runImportResultsForFilePath(filePath: string, args?: NativeTextImportArgs) {
  if (!isZipImportPath(filePath)) return [suggestImagePackage(await runImportForFilePath(filePath, args))];
  const options = {
    highlightPolicy: resolveImportHighlightPolicy(args),
    sourceTrackingMode: 'untracked' as const,
    ...importTargetParentNodeProps(args),
    titleStrategy: resolveImportNodeTitleStrategy(args)
  };
  try {
    return (await runZipImport(filePath, options)).map(toNativeTextImportResult);
  } catch (error) {
    const failureReason = error instanceof Error ? error.message : 'Unknown import failure';
    logMainProcessOperationFailure('import_file', { source_kind: 'markdown' }, error, 'Import failed');
    return [toNativeTextImportResult(
      await runWithDatabaseConnectionOwner(() => recordPreparedImportFailure(
        buildPreparedImportRecord(
          { filePath, kind: 'markdown', sourceName: path.basename(filePath) },
          { ...options, content: '', importedAt: new Date().toISOString() }
        ),
        failureReason
      ))
    )];
  }
}

export function runImportForMirrorDocument(documentId: string, args?: NativeTextImportArgs) {
  return runWithDatabaseConnectionOwner(() => {
    const source = loadExternalSearchMirrorImportSource(documentId);
    if (!source) throw new Error('External document mirror is unavailable.');
    const importedAt = new Date().toISOString();
    const prepared = buildPreparedImportRecord(
      { filePath: `mirror-document:${documentId}`, kind: 'text', sourceName: source.fileName },
      {
        content: source.content, highlightPolicy: resolveImportHighlightPolicy(args), importedAt,
        sourceIdentity: `mirror-document:${documentId}`, sourceLocator: `mirror-document:${documentId}`,
        sourceTrackingMode: 'untracked', ...importTargetParentNodeProps(args),
        titleStrategy: resolveImportNodeTitleStrategy(args)
      }
    );
    const result = withTextImportNodeMutationPatch(toNativeTextImportResult(runPreparedImport(prepared)));
    if (result.import_id) notifyManagedInboxUpdated(result.import_id, result.node_mutation_patch);
    return result;
  });
}

export async function selectImportTextFile(
  window?: BrowserWindow | null
): Promise<(NativeImportedTextFile | NativeKindleClippingsFile | NativeUnsupportedImportFile)[] | null> {
  const filePaths = await selectImportFilePaths(window, anyFileFilters());
  if (!filePaths) {
    return null;
  }
  const files: (NativeImportedTextFile | NativeKindleClippingsFile | NativeUnsupportedImportFile)[] = [];
  for (const filePath of filePaths) {
    if (isZipImportPath(filePath)) {
      files.push({ content: '', file_name: path.basename(filePath), file_path: filePath, kind: 'markdown' });
      continue;
    }
    if (!canImportFileKind(filePath)) {
      files.push({ file_name: path.basename(filePath), unsupported: true });
      continue;
    }
    const source = resolveSingleFileImportSource(filePath);
    if (source.kind === 'text' && await isKindleClippingsFile(filePath)) {
      files.push({ file_name: path.basename(filePath), file_path: filePath, kindle_clippings: true });
      continue;
    }
    const preview = source.kind === 'epub' ? await loadEpubPreview(source) : null;
    files.push({
      content: preview?.content ?? '',
      ...(preview?.outlines ? { epub_outlines: preview.outlines } : {}),
      file_name: path.basename(filePath),
      file_path: filePath,
      kind: source.kind
    });
  }
  return files;
}

export async function runTextFileImport(
  window?: BrowserWindow | null,
  args?: NativeTextImportArgs
): Promise<NativeTextImportResult | null> {
  const requestedPath = typeof args?.file_path === 'string' && args.file_path.trim() ? args.file_path : null;
  const filePaths = requestedPath
    ? [await assertAuthorizedImportFilePath(requestedPath)]
    : await selectImportFilePaths(window);
  if (!filePaths?.length) {
    return null;
  }
  const results: NativeTextImportResult[] = [];
  for (const filePath of filePaths) {
    results.push(...await runImportResultsForFilePath(filePath, args));
  }
  const lastResult = withBatchSkippedImages(results);
  if (requestedPath && results.length === 1) {
    const result = await runWithDatabaseConnectionOwner(() => withTextImportNodeMutationPatch(lastResult));
    if (result?.import_id) {
      notifyManagedInboxUpdated(result.import_id, result.node_mutation_patch);
    }
    return result;
  }
  return runWithDatabaseConnectionOwner(() => {
    if (!lastResult?.import_id) return withTextImportNodeMutationPatch(lastResult);
    const nodeMutationPatch = buildImportNodeMutationPatch(results);
    notifyManagedInboxUpdated(lastResult.import_id, nodeMutationPatch);
    // The last file's own patch is built only when the batch patch is unavailable.
    return nodeMutationPatch ? { ...lastResult, node_mutation_patch: nodeMutationPatch } : withTextImportNodeMutationPatch(lastResult);
  });
}
