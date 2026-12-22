import type { ImportManagerSettings } from '../../../lib/core/import/importManagerSettings';
import type { ReadwiseReaderConfig } from '../../../lib/core/import/readwiseReaderSettings';
import { runReadwiseReaderImportInRuntime } from '../../shared/platform/readwiseReaderImportRuntimeRepository';

type SetSettings = (updater: (current: ImportManagerSettings) => ImportManagerSettings) => void;

export function createReadwiseReaderImportActions(
  settings: ImportManagerSettings,
  setSettings: SetSettings
) {
  return {
    runReadwiseReaderImport(readwiseReaderConfig: ReadwiseReaderConfig) {
      const nextSettings = { ...settings, readwiseReaderConfig };
      setSettings(() => nextSettings);
      return runReadwiseReaderImportInRuntime(nextSettings);
    }
  };
}
