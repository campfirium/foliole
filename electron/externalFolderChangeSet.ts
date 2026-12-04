import type { ExternalFolderChange } from './database/externalFolderScan.js';

/** Beyond this, listing the whole folder once costs less than checking paths one by one. */
export const EXTERNAL_FOLDER_CHANGE_LIMIT = 500;

/** Combines reported paths; null means the whole folder has to be scanned. */
export function mergeExternalFolderChanges(
  waiting: ExternalFolderChange[],
  added: ExternalFolderChange[] | null | undefined
): ExternalFolderChange[] | null {
  if (!added) return null;
  const merged = new Map<string, boolean>();
  for (const change of [...waiting, ...added]) {
    merged.set(change.relativePath, change.renamed || (merged.get(change.relativePath) ?? false));
  }
  if (merged.size > EXTERNAL_FOLDER_CHANGE_LIMIT) return null;
  return [...merged].map(([relativePath, renamed]) => ({ relativePath, renamed }));
}
