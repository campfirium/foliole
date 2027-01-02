import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

type ExternalFileTrashedListener = (file: { absolutePath: string; folderId: string }) => void;

const listeners = new Set<ExternalFileTrashedListener>();

export function subscribeExternalFileTrashed(listener: ExternalFileTrashedListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Moves a file of a connected folder to the system trash; false when the file stays where it is. */
export async function trashExternalFile(file: { absolutePath: string; folderId: string }) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) return false;
  const result = await runtimeInvoke(NATIVE_COMMANDS.trashExternalFolderFile, { path: file.absolutePath });
  if (result.status !== 'trashed') return false;
  listeners.forEach((listener) => listener(file));
  return true;
}
