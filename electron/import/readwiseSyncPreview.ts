import { normalizeImportManagerSettings } from '../../lib/core/import/importManagerSettings.js';
import type { NativeReadwiseSyncPreviewResult } from '../../lib/platform/nativeImportContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';

import { loadImportManagerSettings } from './importManagerSettings.js';
import { previewReadwiseApiImport } from './readwiseApiImportRun.js';

export type ReadwiseSyncPreviewResult = NativeReadwiseSyncPreviewResult;

export async function previewReadwiseReaderImport(
  settingsInput?: unknown
): Promise<ReadwiseSyncPreviewResult> {
  const settings = settingsInput
    ? normalizeImportManagerSettings(settingsInput)
    : await runWithDatabaseConnectionOwner(loadImportManagerSettings);
  if (settings.readwiseSourceMode === 'api') return previewReadwiseApiImport(settings);
  return {
    active_count: 0,
    blocked_count: 0,
    entries: [],
    external_count: 0,
    failed_count: 0,
    inbox_count: 0,
    off_count: 0,
    previewed_at: new Date().toISOString(),
    readwise_root_path: settings.readwiseRootPath,
    removed_count: 0,
    total_count: 0,
    trash_count: 0,
    with_highlights_count: 0,
    without_highlights_count: 0,
    write_count: 0
  };
}
