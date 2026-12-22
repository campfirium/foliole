import type { PersistedImportRecord, PreparedImportRecord } from '../../lib/core/import/contract.js';
import { runPreparedImport } from '../database/importPipeline.js';
import {
  recordWatchedImportSourceMapping,
  resolveExecutableWatchedBinding
} from '../database/watchedFolderBindings.js';
import { canRunWatchedFolderConflictSource } from '../database/watchedFolderConflictDecisions.js';
import type { DirectoryImportSourceDescriptor } from '../ipc/importSourcePipeline.js';

import { persistAutomaticDuplicateNoop } from './keepImportDuplicateNoop.js';
import { assertKeepImportSourceCanRun } from './keepImportExecutionGuard.js';
import { processSearchIndexForKeepImportSource } from './keepImportIndexingProgress.js';
import type { KeepImportProgressSink } from './keepImportProgress.js';
import { throwIfKeepImportAborted } from './keepImportProgress.js';
import type { KeepImportRuleConfig } from './keepImportService.js';
import { persistKeepImportState } from './keepImportServiceState.js';
import { applySuccessfulSourceHandling } from './keepImportSourceHandling.js';
import {
  resolveKeepImportResultDetail,
  resolveKeepImportResultStatus
} from './keepImportSourceUpdateState.js';

function publishSourceProgress(
  input: Parameters<typeof runLoadedPreparedImportAttempt>[0],
  phase: 'source_completed' | 'writing',
  importWriteElapsedMs?: number
) {
  input.onProgress?.({
    currentSourcePath: input.source.sourceName,
    ...(importWriteElapsedMs === undefined ? {} : { importWriteElapsedMs }),
    phase,
    sourceProcessedCount: 0,
    sourceTotalCount: 0
  });
}

function runPreparedImportWithIndexProgress(input: Parameters<typeof runLoadedPreparedImportAttempt>[0]) {
  publishSourceProgress(input, 'writing');
  const writeStartedAt = Date.now();
  const record = runPreparedImport(input.prepared, { });
  throwIfKeepImportAborted(input.signal);
  publishSourceProgress(input, 'writing', Date.now() - writeStartedAt);
  return processSearchIndexForKeepImportSource({
    onProgress: input.onProgress,
    record,
    sourceName: input.source.sourceName
  });
}

function recordWatchedMapping(
  input: Parameters<typeof runLoadedPreparedImportAttempt>[0],
  record: PersistedImportRecord
) {
  recordWatchedImportSourceMapping({
    directoryPath: input.config.directoryPath,
    relativePath: input.source.sourceName,
    ruleId: input.config.ruleId,
    sourceFingerprint: record.sourceFingerprint,
    updatedAt: record.importedAt
  });
}

function assertCurrentImportOwner(config: KeepImportRuleConfig, signal?: AbortSignal) {
  throwIfKeepImportAborted(signal);
  if (config.sourceType === 'generic') assertKeepImportSourceCanRun(config);
  const binding = resolveExecutableWatchedBinding(config.ruleId, config.directoryPath);
  if (binding.bindingId && !canRunWatchedFolderConflictSource(binding.bindingId)) {
    throw new Error('watched_folder_conflict_paused');
  }
}

function readAutomaticDuplicate(input: Parameters<typeof runLoadedPreparedImportAttempt>[0]) {
  return input.automaticDuplicateNoop ? persistAutomaticDuplicateNoop({
    config: input.config,
    hasSourceUpdate: input.hasSourceUpdate,
    prepared: input.prepared,
    source: input.source,
    sourceSignature: input.sourceSignature
  }) : null;
}

export async function runLoadedPreparedImportAttempt(input: {
  automaticDuplicateNoop: boolean;
  config: KeepImportRuleConfig;
  hasSourceUpdate: boolean;
  onProgress: KeepImportProgressSink | undefined;
  prepared: PreparedImportRecord;
  signal?: AbortSignal;
  source: DirectoryImportSourceDescriptor;
  sourceSignature: {
    highlight: { mtimeMs: number; sizeBytes: number } | null;
    primary: { mtimeMs: number; sizeBytes: number };
  };
}) {
  assertCurrentImportOwner(input.config, input.signal);
  const duplicateNoop = readAutomaticDuplicate(input);
  if (duplicateNoop) {
    const cleanupDetail = await applySuccessfulSourceHandling(input.config, input.source);
    publishSourceProgress(input, 'source_completed');
    return {
      detail: cleanupDetail ?? 'No content changes detected since the last import.',
      failureReason: null,
      importId: duplicateNoop.importId,
      importStatus: 'duplicate' as const,
      noOp: true
    };
  }
  return finishLoadedImport(input, runPreparedImportWithIndexProgress(input));
}

async function finishLoadedImport(
  input: Parameters<typeof runLoadedPreparedImportAttempt>[0],
  indexedRecord: PersistedImportRecord
) {
  const importStatus = resolveKeepImportResultStatus(indexedRecord);
  persistKeepImportState(input.config, input.source, input.sourceSignature, indexedRecord, importStatus, input.hasSourceUpdate);
  recordWatchedMapping(input, indexedRecord);
  const cleanupDetail = await applySuccessfulSourceHandling(input.config, input.source);
  return {
    detail: cleanupDetail ?? resolveKeepImportResultDetail(indexedRecord, importStatus),
    failureReason: indexedRecord.failureReason,
    importId: indexedRecord.importId,
    importStatus
  };
}
