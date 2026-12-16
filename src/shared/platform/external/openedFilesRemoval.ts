import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';

import { getRuntimeInvoke } from '../runtimeInvoke';

declare global {
  interface Window {
    __folioleFlushLocalFileBeforeClose?: () => Promise<boolean>;
  }
}

type OpenedFilesRemovedListener = (paths: readonly string[] | null) => void;

const listeners = new Set<OpenedFilesRemovedListener>();

export function subscribeOpenedFilesRemoved(listener: OpenedFilesRemovedListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Takes files off the opened list and out of search (`null` clears the list). The files stay on disk. */
export async function removeOpenedFiles(paths: readonly string[] | null) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) return false;
  // Unsaved edits are written first; if they cannot be, the file stays listed.
  if (window.__folioleFlushLocalFileBeforeClose && !(await window.__folioleFlushLocalFileBeforeClose())) return false;
  await runtimeInvoke(NATIVE_COMMANDS.removeLocalFiles, { paths: paths ? [...paths] : null });
  listeners.forEach((listener) => listener(paths));
  return true;
}
