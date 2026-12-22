import type { ImportManagerSettings } from '../../../lib/core/import/importManagerSettings';
import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type { NativeReadwiseImportRunResult } from '../../../lib/platform/nativeContract';
import type { NativeReadwiseApiScheduleStatus } from '../../../lib/platform/nativeReadwiseApiImportContract';

import { refreshRuntimeExternalSearchFolders } from './externalSearchRuntimeRepository';
import { getRuntimeInvoke } from './runtimeInvoke';

export async function runReadwiseReaderImportInRuntime(
  settings: ImportManagerSettings
): Promise<NativeReadwiseImportRunResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const result = await runtimeInvoke(NATIVE_COMMANDS.runReadwiseReaderImport, { settings });
  if (result) {
    await refreshRuntimeExternalSearchFolders();
  }
  return result;
}

export async function loadReadwiseApiScheduleStatusInRuntime(): Promise<NativeReadwiseApiScheduleStatus | null> {
  const runtimeInvoke = getRuntimeInvoke();
  return runtimeInvoke ? runtimeInvoke(NATIVE_COMMANDS.loadReadwiseApiScheduleStatus) : null;
}
