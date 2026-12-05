import { useSyncExternalStore } from 'react';

import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import type { NativeExternalFolderScansChange } from '../../../../lib/platform/nativeExternalFolderScanContract';
import { getElectronAPI } from '../electronApi';
import { refreshRuntimeExternalSearchFolders } from '../externalSearchRuntimeRepository';
import { getRuntimeInvoke } from '../runtimeInvoke';

export interface RuntimeExternalFolderScan {
  completed: number;
  stage: 'queued' | 'read' | 'traverse';
  total: number | null;
}

export type RuntimeExternalFolderScans = ReadonlyMap<string, RuntimeExternalFolderScan>;

let scans: RuntimeExternalFolderScans = new Map();
let unsubscribeRuntime: (() => void) | null = null;
const listeners = new Set<() => void>();

function applyChange(change: NativeExternalFolderScansChange) {
  scans = new Map(change.scans.map(({ folder_id, ...scan }) => [folder_id, scan]));
  listeners.forEach((listener) => listener());
  if (change.folders_changed) {
    void refreshRuntimeExternalSearchFolders()
      .catch((error) => console.error('Failed to reload external folders after a scan', error));
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  unsubscribeRuntime ??= getElectronAPI()?.onExternalFolderScansChanged?.(applyChange) ?? null;
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    unsubscribeRuntime?.();
    unsubscribeRuntime = null;
    scans = new Map();
  };
}

function readScans() {
  return scans;
}

/** Reports scan changes without rerendering the caller. */
export function subscribeRuntimeExternalFolderScans(listener: (current: RuntimeExternalFolderScans) => void) {
  return subscribe(() => listener(scans));
}

/** Folder scans worth showing, keyed by folder id. */
export function useRuntimeExternalFolderScans() {
  return useSyncExternalStore(subscribe, readScans, readScans);
}

export async function cancelRuntimeExternalFolderScan(folderId: string) {
  await getRuntimeInvoke()?.(NATIVE_COMMANDS.cancelExternalSearchScan, { folder_id: folderId });
}
