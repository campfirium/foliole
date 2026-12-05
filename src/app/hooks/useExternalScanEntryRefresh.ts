import { useEffect, useEffectEvent, useRef, type Dispatch, type SetStateAction } from 'react';

import {
  subscribeRuntimeExternalFolderScans,
  type RuntimeExternalFolderScans
} from '../../shared/platform/external/externalFolderScanRepository';
import {
  loadExternalLibraryBrowseEntries,
  type ExternalLibraryBrowseEntry
} from '../../shared/platform/externalLibraryBrowseRepository';

/** The scan stores documents in batches of 50 and reads on only after a batch is stored. */
const FIRST_REFRESH_COUNT = 51;

type EntriesByFolderId = Record<string, ExternalLibraryBrowseEntry[] | undefined>;

/**
 * Lists documents while a scan is still filling a folder. Every reload reads the whole folder, so the
 * next one waits until the scan has processed twice as many files.
 */
export function useExternalScanEntryRefresh(
  entriesByFolderId: EntriesByFolderId,
  setEntriesByFolderId: Dispatch<SetStateAction<EntriesByFolderId>>
) {
  const reloadedAt = useRef(new Map<string, number>());
  const refresh = useEffectEvent((scans: RuntimeExternalFolderScans) => {
    for (const folderId of reloadedAt.current.keys()) {
      if (!scans.has(folderId)) reloadedAt.current.delete(folderId);
    }
    for (const [folderId, scan] of scans) {
      const shown = entriesByFolderId[folderId]?.length;
      if (scan.stage !== 'read' || shown === undefined || shown >= scan.completed) continue;
      if (scan.completed < Math.max(FIRST_REFRESH_COUNT, 2 * (reloadedAt.current.get(folderId) ?? 0))) continue;
      reloadedAt.current.set(folderId, scan.completed);
      void loadExternalLibraryBrowseEntries(folderId)
        .then((result) => {
          if (result === null) return;
          setEntriesByFolderId((current) => addScannedEntries(current, folderId, result));
        })
        .catch((error) => console.error('Failed to list documents during a folder scan', error));
    }
  });

  useEffect(() => subscribeRuntimeExternalFolderScans(refresh), []);
}

/** A late partial list must not replace a fuller one, or stand in for a reload that is still running. */
function addScannedEntries(current: EntriesByFolderId, folderId: string, result: ExternalLibraryBrowseEntry[]) {
  const shown = current[folderId];
  return shown && result.length > shown.length ? { ...current, [folderId]: result } : current;
}
