import { normalizeImportManagerSettings } from '../../lib/core/import/importManagerSettings.js';
import type { NativeReadwiseImportRunResult } from '../../lib/platform/nativeImportContract.js';
import { currentLibraryScope } from '../database/attachmentResourceDescription.js';

import { loadImportManagerSettings } from './importManagerSettings.js';
import { cancelReadwiseApiImport, runReadwiseApiImport } from './readwiseApiImportRun.js';
import type { ReadwiseImportProgressWindow } from './readwiseReaderRunAccumulator.js';

export async function runReadwiseReaderImport(input?: {
  settings?: unknown;
  window?: ReadwiseImportProgressWindow | null;
}): Promise<NativeReadwiseImportRunResult> {
  const settings = input?.settings
    ? normalizeImportManagerSettings(input.settings)
    : loadImportManagerSettings();
  if (settings.readwiseSourceMode === 'api') return runReadwiseApiImport({ ...input, settings });
  return {
    completed_at: new Date().toISOString(),
    entry_count: 0,
    failed_count: 0,
    imported_count: 0,
    library_scope: currentLibraryScope(),
    skipped_count: 0,
    source_count: 0,
    status: 'completed',
    workspace_scope: { kind: 'nodes', nodeIds: [] }
  };
}

export function cancelReadwiseReaderImport() {
  return cancelReadwiseApiImport();
}
