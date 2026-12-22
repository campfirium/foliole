import type { ImportHighlightPolicy } from '../../lib/core/import/contract.js';
import type { ImportSourceAction } from '../../lib/core/import/importSourceActions.js';
import type { NativeKeepImportPreviewResult } from '../../lib/platform/nativeKeepImportContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { discoverDirectoryImportSources, type DirectoryImportSourceDescriptor } from '../ipc/importSourcePipeline.js';

import { reconcileKeepImportCatalog } from './keepImportCatalogReconcile.js';
import { assertKeepImportSourceCanRun } from './keepImportExecutionGuard.js';
import { buildKeepImportPreviewResult } from './keepImportPreviewResult.js';
import type { KeepImportProgressSink } from './keepImportProgress.js';
import { throwIfKeepImportAborted, yieldKeepImportRunner } from './keepImportProgress.js';
import type { KeepImportRunEntry } from './keepImportRunEntry.js';
import { requestKeepImportRun } from './keepImportRunnerOwner.js';
import { runSingleKeepImportSource } from './keepImportRunSource.js';
import { classifySource } from './keepImportSourceClassifier.js';

export interface KeepImportRuleConfig {
  actionMode?: ImportSourceAction;
  directoryPath: string;
  highlightDirectoryPath?: string;
  highlightMode?: 'merged' | 'split';
  highlightPolicy: ImportHighlightPolicy;
  onProgress?: KeepImportProgressSink;
  ruleId: string;
  signal?: AbortSignal;
  sourceType?: 'generic';
}

export async function previewKeepImportRule(config: KeepImportRuleConfig): Promise<NativeKeepImportPreviewResult> {
  const previewedAt = new Date().toISOString();
  const sources = await discoverDirectoryImportSources(config.directoryPath);
  const entries = await Promise.all(sources.map((source) => classifySource(config, source)));
  return buildKeepImportPreviewResult(config.directoryPath, previewedAt, entries);
}

export async function requestKeepImportRuleRun(config: KeepImportRuleConfig) {
  return requestKeepImportRun(config, () => runKeepImportRuleNow(config));
}

export async function runKeepImportRule(config: KeepImportRuleConfig) {
  return requestKeepImportRuleRun(config);
}

async function runKeepImportRuleNow(config: KeepImportRuleConfig) {
  await runWithDatabaseConnectionOwner(() => assertConfiguredSourceCanRun(config));
  throwIfKeepImportAborted(config.signal);
  const sources = await discoverDirectoryImportSources(config.directoryPath);
  throwIfKeepImportAborted(config.signal);
  await runWithDatabaseConnectionOwner(() => assertConfiguredSourceCanRun(config));
  await reconcileKeepImportCatalog(config, sources);
  const runEntries: KeepImportRunEntry[] = [];
  for (const [index, source] of sources.entries()) {
    runEntries.push(await runDiscoveredKeepImportSource(config, source, index, sources.length));
  }
  return runEntries;
}

async function runDiscoveredKeepImportSource(
  config: KeepImportRuleConfig,
  source: DirectoryImportSourceDescriptor,
  index: number,
  sourceTotalCount: number
) {
  await runWithDatabaseConnectionOwner(() => assertConfiguredSourceCanRun(config));
  await yieldKeepImportRunner(config.signal);
  config.onProgress?.({
    currentSourcePath: source.sourceName,
    phase: 'scanning',
    sourceProcessedCount: index,
    sourceTotalCount
  });
  const entry = await runSingleKeepImportSource(config, source, {
    onProgress: (event) => {
      config.onProgress?.({ ...event, sourceProcessedCount: index, sourceTotalCount });
    }
  });
  config.onProgress?.({
    currentSourcePath: source.sourceName,
    phase: 'source_completed',
    sourceProcessedCount: index + 1,
    sourceTotalCount
  });
  await yieldKeepImportRunner(config.signal);
  return entry;
}

function assertConfiguredSourceCanRun(config: KeepImportRuleConfig) {
  if (config.sourceType) {
    assertKeepImportSourceCanRun({
      directoryPath: config.directoryPath,
      ruleId: config.ruleId
    });
  }
}
