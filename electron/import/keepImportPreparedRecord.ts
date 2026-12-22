import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadPreparedImportRecord, type DirectoryImportSourceDescriptor } from '../ipc/importSourcePipeline.js';

import {
  loadPreparedGenericSplitImportRecord,
  resolveGenericSplitSourceSignature
} from './genericSplitPreparedImport.js';
import { loadImportManagerSettings } from './importManagerSettings.js';
import type { KeepImportRuleConfig } from './keepImportService.js';

export async function loadPreparedKeepImportRecord(
  config: KeepImportRuleConfig,
  source: DirectoryImportSourceDescriptor,
  importedAt: string
) {
  if (config.highlightMode === 'split' && config.highlightDirectoryPath?.trim()) {
    return loadPreparedGenericSplitImportRecord(source, {
      highlightDirectoryPath: config.highlightDirectoryPath.trim(),
      highlightPolicy: config.highlightPolicy,
      importedAt,
      titleStrategy: (await runWithDatabaseConnectionOwner(loadImportManagerSettings)).titleStrategy
    });
  }

  return loadPreparedImportRecord(source, {
    highlightPolicy: config.highlightPolicy,
    importedAt,
    sourceTrackingMode: 'tracked',
    titleStrategy: (await runWithDatabaseConnectionOwner(loadImportManagerSettings)).titleStrategy
  });
}

export async function resolveKeepImportSourceSignature(config: KeepImportRuleConfig, source: DirectoryImportSourceDescriptor) {
  if (config.highlightMode === 'split' && config.highlightDirectoryPath?.trim()) {
    return resolveGenericSplitSourceSignature(source, {
      highlightDirectoryPath: config.highlightDirectoryPath.trim()
    });
  }

  return {
    highlight: null,
    primary: {
      mtimeMs: source.mtimeMs,
      sizeBytes: source.sizeBytes
    }
  };
}
