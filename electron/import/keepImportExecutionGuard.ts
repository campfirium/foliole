import { resolveExecutableWatchedBinding } from '../database/watchedFolderBindings.js';

export function assertKeepImportSourceCanRun(input: { directoryPath: string; ruleId: string }) {
  if (!resolveExecutableWatchedBinding(input.ruleId, input.directoryPath).executable) {
    throw new Error('source_not_owned_by_current_host');
  }
}
