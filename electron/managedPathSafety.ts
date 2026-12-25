import { loadLibraryPathSettingsSync } from './ipc/libraryPaths.js';
import type { SafetyPathCandidate } from './libraryPathSafety.js';

export function loadManagedPathCandidates(): SafetyPathCandidate[] {
  const libraryPaths = loadLibraryPathSettingsSync();
  return [
    { label: 'Assets', path: libraryPaths.assets_dir },
    { label: 'Data', path: libraryPaths.data_dir },
    { label: 'Inbox', path: libraryPaths.inbox },
    { label: 'Mirror', path: libraryPaths.mirror }
  ];
}
