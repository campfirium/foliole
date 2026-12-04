// Shared by the scan of a whole folder and the scan of reported paths.
import { loadImportManagerSettings } from '../import/importManagerSettings.js';
import { loadLibraryPathSettingsSync } from '../ipc/libraryPaths.js';

import { runWithDatabaseConnectionOwner } from './connection.js';
import type {
  ExternalFolderChange,
  ExternalFolderScanObserver,
  ExternalFolderScanProgress,
  ExternalFolderScanResult,
  ExternalSearchWorkContext,
  ScannedDocument
} from './externalFolderScan.js';
import { commitExternalDocumentChunks } from './externalSearchCommitChunks.js';
import { loadRefreshableExternalSearchFolders, type loadExternalSearchFolders } from './externalSearchFolders.js';

export type ExternalSearchRefreshOptions = {
  /** Only these paths changed; a folder that was never indexed or is in error is still scanned whole. */
  changes?: ExternalFolderChange[];
  documentChunkSize?: number;
  forceRead?: boolean;
  observer?: ExternalFolderScanObserver;
  scanBatchDocumentLimit?: number;
  taskContext?: ExternalSearchWorkContext;
};
type ExternalSearchFolder = ReturnType<typeof loadExternalSearchFolders>[number];

export function resolveAutoExcludedPaths() {
  const readwiseRootPath = loadImportManagerSettings().readwiseRootPath.trim();
  return [readwiseRootPath, loadLibraryPathSettingsSync().mirror].filter((value) => value.trim().length > 0);
}

function assertExternalSearchFolderConfigured(folder: ExternalSearchFolder) {
  if (!loadRefreshableExternalSearchFolders().some((current) =>
    current.id === folder.id && current.folder_path === folder.folder_path)) {
    throw new Error('source_configuration_changed');
  }
}

export function createFolderCommitter(folder: ExternalSearchFolder, options: ExternalSearchRefreshOptions) {
  const chunkOptions = {
    ...(options.documentChunkSize === undefined ? {} : { documentChunkSize: options.documentChunkSize }),
    ...(options.taskContext === undefined ? {} : { context: options.taskContext })
  };
  return async function commit(changes: {
    deletedRelativePaths?: string[];
    documents?: ScannedDocument[];
    indexedAt: string;
  }) {
    await runWithDatabaseConnectionOwner(() => assertExternalSearchFolderConfigured(folder));
    await commitExternalDocumentChunks({
      assertFolderConfigured: () => assertExternalSearchFolderConfigured(folder),
      ...chunkOptions,
      deletedRelativePaths: changes.deletedRelativePaths ?? [],
      documents: changes.documents ?? [],
      folder,
      indexedAt: changes.indexedAt
    });
  };
}

export function reportExternalScanProgress(options: ExternalSearchRefreshOptions) {
  return (report: ExternalFolderScanProgress) => {
    options.observer?.progress(report);
    const { stage, ...progress } = report;
    options.taskContext?.progress?.({
      ...progress,
      message: stage === 'traverse' ? 'scanned external documents' : 'read changed external documents',
      unit: 'document'
    });
  };
}

export function describeScanFailures({ failures }: ExternalFolderScanResult) {
  const first = failures[0];
  return first ? `${failures.length} file(s) could not be read. ${first.relativePath}: ${first.message}` : null;
}
